// The web's `scrollTo` and `revealRow` commands (`Tessera.ElementCommands`): a list scrolls its viewport,
// any other node scrolls itself when it scrolls, or else into view (`item.scrollTo`).
import { Effect } from "effect"
import {
	CommandRefusedError,
	type HostCommandError,
	type RowReceipt,
	type RowRequest,
	type ScrollTarget,
} from "../vocabulary/Tessera.ts"

export const rowId = (row: Element, index: number): string =>
	row instanceof HTMLElement && row.dataset.tsKey !== undefined ? row.dataset.tsKey : String(index)

/** What a scrolling primitive does for `scrollTo`; the list registers one per element. */
export interface Scroller {
	readonly toEdge: (edge: "start" | "end") => void
	readonly rows: () => ReadonlyArray<HTMLElement>
	/** The element that scrolls (a page moves it). */
	readonly viewport: () => Element
}

/** How much of the viewport a page moves, so a line of context stays (the browser's own share). */
const PAGE_SHARE = 0.875

const scrollers = new WeakMap<Element, Scroller>()

export const registerScroller = (node: Element, scroller: Scroller) => {
	scrollers.set(node, scroller)
}

const scrolls = (node: Element) => {
	const style = node.ownerDocument.defaultView?.getComputedStyle(node)
	const overflow = style === undefined ? "" : `${style.overflowY} ${style.overflowX}`
	return /auto|scroll/.test(overflow)
}

const reduced = (node: Element) =>
	node.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true

/** Finds the row `key` names (see `rowId`), or undefined. */
const rowFor = (rows: ReadonlyArray<HTMLElement>, key: string) =>
	rows.find((row, index) => rowId(row, index) === key)

export const scrollTo = (node: unknown, target: ScrollTarget): Effect.Effect<void, HostCommandError> =>
	Effect.suspend(() => {
		if (!(node instanceof Element) || !node.isConnected) {
			return Effect.fail(new CommandRefusedError({ command: "scrollTo", reason: "unmounted" }))
		}
		return Effect.sync(() => {
			const scroller = scrollers.get(node)
			if ("page" in target) {
				const viewport = scroller?.viewport() ?? node
				const by = Math.max(0, viewport.clientHeight * PAGE_SHARE)
				viewport.scrollBy?.({
					top: target.page === "up" ? -by : by,
					behavior: reduced(node) ? "auto" : "smooth",
				})
				return
			}
			if (scroller !== undefined) {
				if ("to" in target) return scroller.toEdge(target.to)
				const row = rowFor(scroller.rows(), target.key)
				row?.scrollIntoView({
					block: target.center === true ? "center" : "nearest",
					behavior: reduced(node) ? "auto" : "smooth",
				})
				return
			}
			if ("to" in target && scrolls(node)) {
				node.scrollTo({
					top: target.to === "start" ? 0 : node.scrollHeight,
					left: 0,
					behavior: reduced(node) ? "auto" : "smooth",
				})
				return
			}
			const block = "to" in target ? (target.to === "end" ? "end" : "start") : "nearest"
			node.scrollIntoView({ block, behavior: reduced(node) ? "auto" : "smooth" })
		})
	})

/** Settle the keyed jump against the viewport that owns these rows, failing with typed `CommandRefusedError`. */
export const revealRow = (
	node: unknown,
	target: RowRequest,
): Effect.Effect<RowReceipt, HostCommandError> =>
	Effect.gen(function* () {
		if (!(node instanceof Element) || !node.isConnected) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "unmounted" }))
		}
		const scroller = scrollers.get(node)
		const row = scroller && rowFor(scroller.rows(), target.key)
		if (!scroller || !row) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "missing" }))
		}
		const viewport = scroller.viewport()
		row.scrollIntoView({ block: target.center ? "center" : "nearest", behavior: "instant" })
		yield* Effect.promise(() => Promise.resolve())
		if (!row.isConnected || rowFor(scroller.rows(), target.key) !== row) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "stale" }))
		}
		const r = row.getBoundingClientRect()
		const doc = viewport.ownerDocument
		const top =
			viewport === (doc.scrollingElement ?? doc.documentElement)
				? 0
				: viewport.getBoundingClientRect().top + viewport.clientTop
		const bottom = top + viewport.clientHeight
		if (!r.height || !viewport.clientHeight || r.bottom <= top || r.top >= bottom) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "not visible" }))
		}
		const delta = (r.top + r.bottom - top - bottom) / 2
		const clamped =
			delta < 0
				? viewport.scrollTop <= 1
				: viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1
		if (target.center && Math.abs(delta) > 2 && !clamped) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "misaligned" }))
		}
		return {
			key: target.key,
			delta,
			placement: !target.center ? "nearest" : Math.abs(delta) <= 2 ? "exact" : "clamped",
		} satisfies RowReceipt
	})

/** Tables often own horizontal overflow while their parent or page scrolls vertically. */
export const tableViewport = (node: Element): Element => {
	const doc = node.ownerDocument
	for (let at: Element | null = node; at; at = at.parentElement) {
		const overflow = doc.defaultView?.getComputedStyle(at).overflowY
		if (at.scrollHeight > at.clientHeight && (overflow === "auto" || overflow === "scroll")) return at
	}
	return doc.scrollingElement ?? doc.documentElement
}
