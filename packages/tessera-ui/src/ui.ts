import { View } from "@effect/ui"
import { compose, defineVocabulary } from "@mapletechlabs/tessera"
import { composeStyles, isStyle } from "@mapletechlabs/tessera/style"
import * as components from "./components/index.ts"
import { FluentButton } from "./components/button.ts"
import { coreKeys, type PublicKey } from "./vocabulary/Tessera.ts"
import { tags } from "./vocabulary/spec.ts"

export * from "./vocabulary/Tessera.ts"

// The catalog is exhaustive. Erase the individual prop types only at the Effect UI boundary,
// after the typed builder has already checked the props and listeners.
const catalog = { ...components, Button: FluentButton } satisfies {
	[K in PublicKey as Capitalize<K>]: { readonly key: K }
}
type Element = View.Element<unknown, unknown>
type Render = (
	props: Record<string, unknown>,
	listeners: Record<string, unknown>,
) => View.ElementBuilder<unknown>
const controls = new Map<string, Render>(
	Object.values(catalog).map((control) => [control.key, control as unknown as Render]),
)
function listeners(node: Element) {
	return Object.fromEntries(
		Object.entries(node.handlers).map(([name, value]) => [
			name,
			typeof value === "function" ? value : () => value,
		]),
	)
}

function render(key: string, node: Element): Element {
	const control = controls.get(key)
	if (!control) throw new Error("Missing shared component for " + key)
	const children: View.Node<unknown, unknown>[] = []
	const actions: View.Content<unknown, unknown>[] = []
	const slots: Record<string, View.Node<unknown, unknown>[]> = {}
	for (const child of node.children) {
		if (child._tag === "Element" && child.tag === "ts:slot") {
			const name = String(child.props.name)
			;(slots[name] ??= []).push(...child.children)
		} else if (child._tag === "Element" && child.tag === "ts:action") {
			const action = listeners(child)
			actions.push(
				child.props.entries
					? controls.get("menu")!({ ...child.props, trigger: child.children }, action)
					: compose((h) =>
							h.pressable
								.label(String(child.props.label ?? ""))
								.on("press", action.press)
								.children(child.children.filter((n) => n._tag !== "Text")),
						),
			)
		} else children.push(child)
	}
	const forwardProps: Record<string, unknown> = { ...node.props }
	delete forwardProps.style
	delete forwardProps.theme
	delete forwardProps.group
	const built = control({ ...forwardProps, ...slots, children }, listeners(node))
	const root = View.build(built, [])
	const props = { ...root.props }
	if ("style" in node.props && isStyle(node.props.style)) {
		props.style = isStyle(root.props.style)
			? composeStyles(root.props.style, node.props.style)
			: node.props.style
	}
	for (const name of ["theme", "group", "annotations", "key"]) {
		if (name in node.props) props[name] = node.props[name]
	}
	return {
		...root,
		props,
		attrs: { ...root.attrs, ...node.attrs },
		refKey: node.refKey,
		mount: node.mount,
		owned: node.owned,
		children: actions.length ? [...actions.map((a) => View.toNode(a)), ...root.children] : root.children,
	}
}

export const { tag, textParents, vocabulary, component, composite, subset } = defineVocabulary(tags, render)
export const core = subset(coreKeys)
