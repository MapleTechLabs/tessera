/** What a caller may say about any component, on top of the component's own props. */
import type { StrictStyleSlot } from "./primitives.ts"
import type { AnyDesignSystem } from "./style/designSystem.ts"
import { StyleContractError } from "./style/errors.ts"
import { composeStyles, isStyle, type StyleInput } from "./style/style.ts"
import type { AnyTheme } from "./style/theme.ts"

interface CallerProps {
	readonly key?: string | undefined
	readonly style?: StyleInput | undefined
	readonly theme?: AnyTheme | false | null | undefined
	readonly group?: string | boolean | null | undefined
}

/** Puts `key`, `style`, `theme` and `group` on the element a component drew: a builder, or an element already built. */
export const withCallerProps = (drawn: any, { key, style, theme, group }: CallerProps): any => {
	if (drawn?._tag === "Element") {
		if (typeof group === "string" && !group.trim()) throw new Error("Group name must not be empty")
		const props = { ...drawn.props }
		if (key !== undefined) props.key = key
		if (style !== undefined) {
			const all = composeStyles(isStyle(props.style) ? props.style : undefined, style)
			props.style = all.entries.length > 0 || all.dynamic ? all : undefined
		}
		if (theme !== undefined) props.theme = theme || undefined
		if (group !== undefined) props.group = group || undefined
		return { ...drawn, ...(key !== undefined ? { key } : {}), props }
	}
	let next = drawn
	if (key !== undefined && typeof next?.key === "function") next = next.key(key)
	if (style !== undefined && typeof next?.style === "function") next = next.style(style)
	if (theme !== undefined && typeof next?.theme === "function") next = next.theme(theme)
	if (group !== undefined && typeof next?.group === "function") next = next.group(group)
	return next
}

const assertStyle = (system: AnyDesignSystem, input: unknown, slot: StrictStyleSlot): void => {
	if (!input) return
	if (Array.isArray(input)) {
		for (const item of input) assertStyle(system, item, slot)
		return
	}
	if (slot === "none") {
		throw new StyleContractError({
			reason: `[${system.name}] component forbids caller style overrides (styleSlot: "none")`,
		})
	}
	system.assertStyle(input, "component.style")
	if (slot === "layout" && !system.isLayoutStyle(input)) {
		throw new StyleContractError({
			reason: `[${system.name}] component accepts layout-only overrides; pass ${system.name}.layout(...) instead of a paint/typography style`,
		})
	}
}

/** Throws where a caller gives a component of `system` a style its slot does not take, or a theme of another system. */
export const assertCallerProps = (
	system: AnyDesignSystem,
	{ style, theme }: { readonly style?: unknown; readonly theme?: unknown },
	slot: StrictStyleSlot,
): void => {
	assertStyle(system, style, slot)
	if (theme) system.assertTheme(theme, "component.theme")
}
