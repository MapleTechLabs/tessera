import { getStyleTokenOwners, type Style } from "./style.ts"
import { getThemeData, type AnyTheme, type ThemeData } from "./theme.ts"
import type { TokenSystemData } from "./tokens.ts"
import {
	BASE_RESET_CSS,
	compileDynamicInline,
	compileStyleAtoms,
	emitRootTokensCss,
	emitThemeCss,
	type CompiledAtom,
} from "./webCompiler.ts"

export * from "./webCompiler.ts"

// ---------------------------------------------------------------------------
// Scope-managed runtime stylesheet with 12 ordered buckets per document
// ---------------------------------------------------------------------------

export const WEB_BUCKET_COUNT = 12

export interface WebStyleSheet {
	readonly applyStyle: (node: HTMLElement, style: Style | undefined) => void
	readonly applyTheme: (node: HTMLElement, theme: AnyTheme | undefined) => void
	readonly ensureTokens: (data: TokenSystemData) => void
	readonly dispose: () => void
}

export const createWebStyleSheet = (doc: Document = document): WebStyleSheet => {
	const buckets: HTMLStyleElement[] = []
	for (let i = 0; i < WEB_BUCKET_COUNT; i++) {
		const el = doc.createElement("style")
		el.dataset.tsBucket = String(i)
		doc.head.append(el)
		buckets.push(el)
	}
	buckets[0]!.textContent = BASE_RESET_CSS

	const emittedTokens = new Set<string>()
	const emittedThemes = new Set<string>()
	const emittedAtoms = new Set<string>()
	const bucketAtoms: CompiledAtom[][] = Array.from({ length: WEB_BUCKET_COUNT }, () => [])
	const appliedClasses = new WeakMap<HTMLElement, readonly string[]>()
	const appliedVars = new WeakMap<HTMLElement, readonly string[]>()
	let regularBreakpoint = 768

	const appendToBucket = (index: number, css: string) => {
		if (!css) return
		const el = buckets[index]!
		el.textContent = el.textContent ? `${el.textContent}\n${css}` : css
	}

	const insertAtom = (atom: CompiledAtom) => {
		if (emittedAtoms.has(atom.className)) return
		emittedAtoms.add(atom.className)
		const list = bucketAtoms[atom.bucket]!
		// Fast path: append when specificity is >= last item (common case)
		const last = list[list.length - 1]
		if (!last || atom.specificity > last.specificity || (atom.specificity === last.specificity && atom.className >= last.className)) {
			list.push(atom)
			appendToBucket(atom.bucket, atom.css)
			return
		}
		// Maintain deterministic (specificity, className) order inside the bucket regardless of mount order
		let lo = 0
		let hi = list.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			const cur = list[mid]!
			const cmp = cur.specificity - atom.specificity || cur.className.localeCompare(atom.className)
			if (cmp < 0) lo = mid + 1
			else hi = mid
		}
		list.splice(lo, 0, atom)
		buckets[atom.bucket]!.textContent = list.map((a) => a.css).join("\n")
	}

	const ensureTokens = (data: TokenSystemData) => {
		if (emittedTokens.has(data.id)) return
		emittedTokens.add(data.id)
		regularBreakpoint = data.regularBreakpoint
		appendToBucket(1, emitRootTokensCss(data))
	}

	const ensureTheme = (theme: ThemeData) => {
		ensureTokens(theme.root)
		if (theme.parent) ensureTheme(theme.parent)
		if (emittedThemes.has(theme.id)) return
		emittedThemes.add(theme.id)
		appendToBucket(1, emitThemeCss(theme))
	}

	const applyStyle = (node: HTMLElement, s: Style | undefined) => {
		const prevClasses = appliedClasses.get(node)
		if (prevClasses) {
			for (const c of prevClasses) node.classList.remove(c)
		}
		const prevVars = appliedVars.get(node)
		if (prevVars) {
			for (const v of prevVars) node.style.removeProperty(v)
		}
		if (!s) {
			appliedClasses.delete(node)
			appliedVars.delete(node)
			return
		}
		for (const owner of getStyleTokenOwners(s)) ensureTokens(owner)

		const nextClasses: string[] = []
		const atoms = compileStyleAtoms(s, regularBreakpoint)
		for (const atom of atoms) {
			insertAtom(atom)
			node.classList.add(atom.className)
			nextClasses.push(atom.className)
		}

		if (s.dynamic) {
			const dyn = compileDynamicInline(s.dynamic)
			for (const atom of dyn.atoms) {
				insertAtom(atom)
			}
			for (const c of dyn.classes) {
				node.classList.add(c)
				nextClasses.push(c)
			}
			const nextVars: string[] = []
			for (const [k, v] of Object.entries(dyn.vars)) {
				node.style.setProperty(k, v)
				nextVars.push(k)
			}
			appliedVars.set(node, nextVars)
		} else {
			appliedVars.delete(node)
		}

		appliedClasses.set(node, nextClasses)
	}

	const applyTheme = (node: HTMLElement, theme: AnyTheme | undefined) => {
		if (!theme) {
			delete node.dataset.tsTheme
			delete node.dataset.tsScheme
			return
		}
		const data = getThemeData(theme)
		ensureTheme(data)
		node.dataset.tsTheme = data.id
		if (data.colorScheme === "dark" || data.colorScheme === "light") {
			node.dataset.tsScheme = data.colorScheme
		} else {
			delete node.dataset.tsScheme
		}
	}

	const dispose = () => {
		for (const el of buckets) el.remove()
		buckets.length = 0
		emittedTokens.clear()
		emittedThemes.clear()
		emittedAtoms.clear()
	}

	return { applyStyle, applyTheme, ensureTokens, dispose }
}

interface SharedDocumentSheet {
	readonly sheet: WebStyleSheet
	readonly sentinel: HTMLStyleElement
	refs: number
	standalone: boolean
}

const sharedDocumentSheets = new WeakMap<Document, SharedDocumentSheet>()

const ensureSharedDocumentSheet = (doc: Document): SharedDocumentSheet => {
	let entry = sharedDocumentSheets.get(doc)
	if (entry && !entry.sentinel.isConnected) {
		sharedDocumentSheets.delete(doc)
		entry = undefined
	}
	if (!entry) {
		const before = doc.head.children.length
		const sheet = createWebStyleSheet(doc)
		const sentinel = doc.head.children[before] as HTMLStyleElement
		entry = { sheet, sentinel, refs: 0, standalone: false }
		sharedDocumentSheets.set(doc, entry)
	}
	return entry
}

/**
 * Acquire a ref-counted handle to the document's shared 12-bucket `WebStyleSheet`.
 *
 * Used by `WebHost.layer()` so multiple hosts or imperative web extensions on the same
 * `Document` share one single set of 12 `<style data-ts-bucket>` elements instead of
 * mounting duplicate style buckets. Calling `dispose()` on the returned handle releases
 * this acquisition and removes the `<style>` elements once all owners have released (unless
 * imperative callers created a standalone sheet via `getDocumentStyleSheet` prior to host mount).
 */
export const acquireDocumentStyleSheet = (doc: Document = document): WebStyleSheet => {
	const entry = ensureSharedDocumentSheet(doc)
	entry.refs += 1
	let released = false
	return {
		applyStyle: entry.sheet.applyStyle,
		applyTheme: entry.sheet.applyTheme,
		ensureTokens: entry.sheet.ensureTokens,
		dispose: () => {
			if (released) return
			released = true
			entry.refs = Math.max(0, entry.refs - 1)
			if (entry.refs === 0 && !entry.standalone) {
				sharedDocumentSheets.delete(doc)
				entry.sheet.dispose()
			}
		},
	}
}

/**
 * Borrow the document's shared 12-bucket `WebStyleSheet` for imperative DOM extensions
 * (`BrandPanel`, `GifPicker`, `HtmlRender`, etc.) without mounting a second set of
 * `<style data-ts-bucket>` tags. Shares the active `WebHost`'s buckets whenever present.
 */
export const getDocumentStyleSheet = (doc: Document = document): WebStyleSheet => {
	const entry = ensureSharedDocumentSheet(doc)
	if (entry.refs === 0) entry.standalone = true
	return {
		applyStyle: entry.sheet.applyStyle,
		applyTheme: entry.sheet.applyTheme,
		ensureTokens: entry.sheet.ensureTokens,
		dispose: () => {
			entry.standalone = false
			if (entry.refs === 0) {
				sharedDocumentSheets.delete(doc)
				entry.sheet.dispose()
			}
		},
	}
}
