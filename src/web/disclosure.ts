/** Keep native summary activation and Tab order. Only opt-in choice panels use arrow navigation. */
export function bindDisclosureKeys(panel: HTMLDetailsElement, summary: HTMLElement) {
	panel.addEventListener("keydown", (event) => {
		const target = event.target
		if (
			!(target instanceof HTMLElement) || event.defaultPrevented || event.isComposing ||
			event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
			target.closest("details") !== panel || !panel.hasAttribute("data-choices")
		) return
		if (event.key === "Escape" && panel.open) {
			event.preventDefault()
			event.stopPropagation()
			panel.open = false
			summary.focus()
			return
		}
		if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
		if (target !== summary && !target.matches("button, a[href]")) return
		const items = [...panel.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], details > summary")]
			.filter((item) => item !== summary && item.parentElement?.closest("details") === panel &&
				!item.closest("[hidden], [inert], [aria-disabled=true]"))
		if (!items.length) return
		event.preventDefault()
		panel.open = true
		const at = items.indexOf(target)
		const next = event.key === "Home" ? 0
			: event.key === "End" ? items.length - 1
			: event.key === "ArrowDown" ? (at + 1) % items.length
			: at <= 0 ? items.length - 1 : at - 1
		items[next]!.focus()
	})
}
