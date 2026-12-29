/**
 * The web's `scrollTo` and `revealRow` commands (`Tessera.ElementCommands`). A row is the element with its key in the
 * one the command names. Anything else scrolls itself when it scrolls, or else into view.
 */
import { Effect } from "effect"
import {
	CommandRefusedError,
	type HostCommandError,
	type RowReceipt,
	type RowRequest,
	type ScrollTarget,
} from "../vocabulary/Tessera.ts"

/** How much of the viewport a page moves, so a line of context stays (the browser's own share). */
const PAGE_SHARE = 0.875

const scrolls = (node: Element) => {
	const style = node.ownerDocument.defaultView?.getComputedStyle(node)
	const overflow = style === undefined ? "" : `${style.overflowY} ${style.overflowX}`
	return /auto|scroll/.test(overflow)
}

const behaviorFor = (node: Element): ScrollBehavior =>
	node.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true ? "auto" : "smooth"

/** The row `key` names: a child of `node`, or else the first one further in, as in the body of a table. */
const rowFor = (node: Element, key: string): HTMLElement | undefined => {
	const isRow = (each: Element): each is HTMLElement => each instanceof HTMLElement && each.dataset.tsKey === key
	return Array.from(node.children).find(isRow) ?? Array.from(node.querySelectorAll("[data-ts-key]")).find(isRow)
}

/** What scrolls `row` up and down: a list, something around it, or the page. */
const viewportOf = (row: Element): Element => {
	const doc = row.ownerDocument
	for (let at = row.parentElement; at; at = at.parentElement) {
		const overflow = doc.defaultView?.getComputedStyle(at).overflowY
		if (at.scrollHeight > at.clientHeight && (overflow === "auto" || overflow === "scroll")) return at
	}
	return doc.scrollingElement ?? doc.documentElement
}

export const scrollTo = (node: unknown, target: ScrollTarget): Effect.Effect<void, HostCommandError> =>
	Effect.suspend(() => {
		const refuse = (reason: string) => Effect.fail(new CommandRefusedError({ command: "scrollTo", reason }))
		if (!(node instanceof Element) || !node.isConnected) return refuse("unmounted")
		const behavior = behaviorFor(node)
		if ("page" in target) {
			const by = Math.max(0, node.clientHeight * PAGE_SHARE)
			node.scrollBy?.({ top: target.page === "up" ? -by : by, behavior })
		} else if ("key" in target) {
			const row = rowFor(node, target.key)
			if (row === undefined) return refuse("missing")
			row.scrollIntoView({ block: target.center === true ? "center" : "nearest", behavior })
		} else if (scrolls(node)) {
			node.scrollTo({ top: target.to === "start" ? 0 : node.scrollHeight, left: 0, behavior })
		} else {
			node.scrollIntoView({ block: target.to, behavior })
		}
		return Effect.void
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
		const row = rowFor(node, target.key)
		if (row === undefined) {
			return yield* Effect.fail(new CommandRefusedError({ command: "revealRow", reason: "missing" }))
		}
		const viewport = viewportOf(row)
		row.scrollIntoView({ block: target.center ? "center" : "nearest", behavior: "instant" })
		yield* Effect.promise(() => Promise.resolve())
		if (!row.isConnected || rowFor(node, target.key) !== row) {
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
