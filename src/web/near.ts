/** Tells a box which of its rows are near the screen, as they get there. */

/** How far from the screen a row counts as near: far enough to be there before it is seen. */
const MARGIN = "150% 0px"
/** Rows told at once while the browser is idle. A few, so that a press or a scroll never waits long. */
const IDLE_ROWS = 12

const watched = new WeakSet<HTMLElement>()

export type NearRange = { readonly first: number; readonly last: number }

/** `tell` returns whether anyone still listens. Once every row was told, or nobody does, the watching ends. */
export const watchNear = (box: HTMLElement, tell: (rows: NearRange) => boolean): void => {
	const view = box.ownerDocument.defaultView
	if (view?.IntersectionObserver === undefined || view.MutationObserver === undefined || watched.has(box)) return
	watched.add(box)
	const told = new Set<number>()
	const observed = new Map<Element, number>()
	let idle: number | undefined

	const end = () => {
		near.disconnect()
		changes.disconnect()
		observed.clear()
		watched.delete(box)
	}
	const report = (rows: NearRange) => {
		for (let row = rows.first; row <= rows.last; row++) told.add(row)
		if (tell(rows)) return true
		end()
		return false
	}
	const near = new view.IntersectionObserver(
		(entries) => {
			const rows = entries.flatMap(({ isIntersecting, target }) => {
				const row = observed.get(target)
				return isIntersecting && row !== undefined && !told.has(row) ? [row] : []
			})
			if (rows.length > 0 && !report({ first: Math.min(...rows), last: Math.max(...rows) })) return
			observe()
			fill()
		},
		{ rootMargin: MARGIN },
	)
	/** Watches the rows not told yet. Which row an element is changes as rows are made. */
	const observe = () => {
		const now = new Map<Element, number>()
		Array.from(box.children).forEach((child, row) => {
			if (!told.has(row)) now.set(child, row)
		})
		for (const child of observed.keys()) if (!now.has(child)) near.unobserve(child)
		for (const child of now.keys()) if (!observed.has(child)) near.observe(child)
		observed.clear()
		for (const [child, row] of now) observed.set(child, row)
	}
	const changes = new view.MutationObserver(() => {
		observe()
		fill()
	})

	/** Makes the rest a few at a time, from the top. */
	const fill = () => {
		if (idle !== undefined || observed.size === 0) return
		const next = () => {
			idle = undefined
			if (!box.isConnected) return end()
			const first = Math.min(...observed.values())
			if (!Number.isFinite(first)) return
			const last = Math.min(first + IDLE_ROWS, box.childElementCount) - 1
			if (!report({ first, last })) return
			observe()
			fill()
		}
		// Safari has no `requestIdleCallback`.
		idle = view.requestIdleCallback === undefined ? view.setTimeout(next, 50) : view.requestIdleCallback(next)
	}
	changes.observe(box, { childList: true })
	observe()
}
