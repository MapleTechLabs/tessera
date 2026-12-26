import { getStyleTokenOwners, type Style, type StyleEntry } from "./style.ts"
import { getThemeData, type AnyTheme, type ThemeData } from "./theme.ts"
import type { TokenSystemData } from "./tokens.ts"
import {
	BASE_RESET_CSS,
	compareAtoms,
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

/**
 * A new rule rewrites the text of one `<style>`, so a bucket continues in a further `<style>` once it holds
 * this many rules. `insertRule` would be cheaper still, but would hide the rules from code that copies the
 * text of the document's `<style>` elements.
 */
const MAX_CHUNK_ATOMS = 16

/** One `<style>` of a bucket, and its rules in `compareAtoms` order. */
interface AtomChunk {
	readonly el: HTMLStyleElement
	readonly atoms: CompiledAtom[]
}

/** On an element while its theme changes. Durations only: a transition that is already running keeps its own. */
const SWITCHING = "data-ts-theme-switching"
const SWITCHING_CSS = `[${SWITCHING}], [${SWITCHING}] *, [${SWITCHING}] ::before, [${SWITCHING}] ::after, [${SWITCHING}]::before, [${SWITCHING}]::after { transition-duration: 0s !important; transition-delay: 0s !important; }`

const NONE: readonly string[] = []
const NO_VARS: Readonly<Record<string, string>> = {}

export interface WebStyleSheet {
	readonly applyStyle: (node: HTMLElement, style: Style | undefined) => void
	readonly applyTheme: (node: HTMLElement, theme: AnyTheme | undefined) => void
	readonly ensureTokens: (data: TokenSystemData) => void
	readonly dispose: () => void
}

export const createWebStyleSheet = (doc: Document = document): WebStyleSheet => {
	/** The elements of each bucket in document order. The first carries `data-ts-bucket`, the others `data-ts-bucket-part`. */
	const buckets: AtomChunk[][] = []
	for (let i = 0; i < WEB_BUCKET_COUNT; i++) {
		const el = doc.createElement("style")
		el.dataset.tsBucket = String(i)
		doc.head.append(el)
		buckets.push([{ el, atoms: [] }])
	}
	buckets[0]![0]!.el.textContent = BASE_RESET_CSS

	const emittedTokens = new Set<string>()
	const emittedThemes = new Set<string>()
	const emittedAtoms = new Set<string>()
	/** Chunks whose text is behind their atoms. Empty again whenever `applyStyle` returns. */
	const staleChunks = new Set<AtomChunk>()
	const appliedClasses = new WeakMap<HTMLElement, readonly string[]>()
	const appliedVars = new WeakMap<HTMLElement, Readonly<Record<string, string>>>()
	let regularBreakpoint = 768
	/** Classes of styles and entries whose atoms are in the sheet, compiled for the current `regularBreakpoint`. */
	let compiledClasses = new WeakMap<Style | StyleEntry, readonly string[]>()

	const appendTokenCss = (css: string) => {
		if (!css) return
		const { el } = buckets[1]![0]!
		el.textContent = el.textContent ? `${el.textContent}\n${css}` : css
	}

	/** Keeps each bucket in `compareAtoms` order across its chunks, whatever the mount order. */
	const insertAtom = (atom: CompiledAtom) => {
		if (emittedAtoms.has(atom.className)) return
		emittedAtoms.add(atom.className)
		const chunks = buckets[atom.bucket]!
		const following = chunks.findIndex(({ atoms }) => atoms.length > 0 && compareAtoms(atom, atoms[atoms.length - 1]!) < 0)
		const at = following === -1 ? chunks.length - 1 : following
		const chunk = chunks[at]!
		let lo = 0
		let hi = chunk.atoms.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			if (compareAtoms(chunk.atoms[mid]!, atom) < 0) lo = mid + 1
			else hi = mid
		}
		chunk.atoms.splice(lo, 0, atom)
		staleChunks.add(chunk)
		if (chunk.atoms.length <= MAX_CHUNK_ATOMS) return
		const el = doc.createElement("style")
		el.dataset.tsBucketPart = String(atom.bucket)
		chunk.el.after(el)
		const rest: AtomChunk = { el, atoms: chunk.atoms.splice(chunk.atoms.length >>> 1) }
		chunks.splice(at + 1, 0, rest)
		staleChunks.add(rest)
	}

	const writeStaleChunks = () => {
		for (const { el, atoms } of staleChunks) el.textContent = atoms.map((a) => a.css).join("\n")
		staleChunks.clear()
	}

	/** Equal styles from different `dynamic(...)` calls still share their entries, so both are remembered. */
	const classesOf = (s: Style): readonly string[] => {
		const known = compiledClasses.get(s)
		if (known) return known
		const out = s.entries.flatMap((entry) => {
			let classes = compiledClasses.get(entry)
			if (!classes) {
				const atoms = compileStyleAtoms({ ...s, entries: [entry] }, regularBreakpoint)
				for (const atom of atoms) insertAtom(atom)
				classes = atoms.map((atom) => atom.className)
				compiledClasses.set(entry, classes)
			}
			return classes
		})
		compiledClasses.set(s, out)
		return out
	}

	const ensureTokens = (data: TokenSystemData) => {
		if (emittedTokens.has(data.id)) return
		emittedTokens.add(data.id)
		if (data.regularBreakpoint !== regularBreakpoint) {
			regularBreakpoint = data.regularBreakpoint
			compiledClasses = new WeakMap()
		}
		appendTokenCss(emitRootTokensCss(data))
	}

	const ensureTheme = (theme: ThemeData) => {
		ensureTokens(theme.root)
		if (theme.parent) ensureTheme(theme.parent)
		if (emittedThemes.has(theme.id)) return
		emittedThemes.add(theme.id)
		appendTokenCss(emitThemeCss(theme))
	}

	const applyStyle = (node: HTMLElement, s: Style | undefined) => {
		let nextClasses = NONE
		let nextVars = NO_VARS
		if (s) {
			for (const owner of getStyleTokenOwners(s)) ensureTokens(owner)
			nextClasses = classesOf(s)
			if (s.dynamic) {
				const dyn = compileDynamicInline(s.dynamic)
				for (const atom of dyn.atoms) insertAtom(atom)
				nextClasses = nextClasses.concat(dyn.classes)
				nextVars = dyn.vars
			}
			writeStaleChunks()
		}

		const prevClasses = appliedClasses.get(node) ?? NONE
		if (prevClasses !== nextClasses) {
			const removed = prevClasses.filter((c) => !nextClasses.includes(c))
			const added = nextClasses.filter((c) => !prevClasses.includes(c))
			if (removed.length > 0) node.classList.remove(...removed)
			if (added.length > 0) node.classList.add(...added)
			appliedClasses.set(node, nextClasses)
		}

		const prevVars = appliedVars.get(node) ?? NO_VARS
		for (const name of Object.keys(prevVars)) if (!(name in nextVars)) node.style.removeProperty(name)
		for (const [name, value] of Object.entries(nextVars)) if (prevVars[name] !== value) node.style.setProperty(name, value)
		appliedVars.set(node, nextVars)
	}

	/**
	 * Runs `change` so that what it changes under `node` shows at once. Otherwise every control starts one
	 * fade per colour, on screen or not, which takes seconds with thousands of them.
	 */
	const withoutFades = (node: HTMLElement, change: () => void) => {
		if (!emittedTokens.has(SWITCHING)) {
			emittedTokens.add(SWITCHING)
			appendTokenCss(SWITCHING_CSS)
		}
		// Reading a size makes the browser apply what is pending. The first read lets the other changes of this
		// render, such as a switch's thumb, start their transitions; the second applies only the theme.
		void node.offsetHeight
		node.setAttribute(SWITCHING, "")
		change()
		void node.offsetHeight
		node.removeAttribute(SWITCHING)
	}

	const applyTheme = (node: HTMLElement, theme: AnyTheme | undefined) => {
		const data = theme && getThemeData(theme)
		// A new element gets its theme before it is on the page, so there is nothing to fade from.
		if (node.isConnected && node.dataset.tsTheme !== data?.id) withoutFades(node, () => setTheme(node, data))
		else setTheme(node, data)
	}

	const setTheme = (node: HTMLElement, data: ThemeData | undefined) => {
		if (!data) {
			delete node.dataset.tsTheme
			delete node.dataset.tsScheme
			return
		}
		ensureTheme(data)
		node.dataset.tsTheme = data.id
		if (data.colorScheme === "dark" || data.colorScheme === "light") {
			node.dataset.tsScheme = data.colorScheme
		} else {
			delete node.dataset.tsScheme
		}
	}

	const dispose = () => {
		for (const chunks of buckets) for (const { el } of chunks) el.remove()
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
