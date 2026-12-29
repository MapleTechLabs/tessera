/**
 * A host for the terminal: Tessera's screens as text, with a number to press each control. Run it with
 * `bun docs/examples/terminal.ts`. docs/your-own-host.md explains it.
 */
import { createInterface } from "node:readline/promises"
import { Renderer } from "@effect/ui"
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import type { Batch, Json } from "@mapletechlabs/tessera/native/wire"
import { Context, Effect, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

interface Node {
	readonly id: number
	readonly tag: string
	readonly props: Record<string, Json>
	children: Node[]
	parent?: Node | undefined
	text: string
	events: ReadonlyArray<string>
}

const makeNode = (id: number, tag: string): Node => ({ id, tag, props: {}, children: [], text: "", events: [] })

/** Step 1: keep a copy of the tree by doing what each message says. */
export class Tree {
	root = makeNode(0, "#root")
	seq = 0
	private nodes = new Map([[0, this.root]])
	private rows = new Set<Json>()

	apply(batch: Batch, reply: (message: Json) => void) {
		if (batch.reset) {
			this.root = makeNode(0, "#root")
			this.nodes = new Map([[0, this.root]])
			this.rows.clear()
		}
		this.seq = batch.seq
		for (const op of batch.ops) {
			switch (op[0]) {
				case "create":
					this.nodes.set(op[1], makeNode(op[1], op[2]))
					break
				case "props":
					for (const [name, value] of Object.entries(op[2])) {
						if (value === null) delete this.node(op[1]).props[name]
						else this.node(op[1]).props[name] = value
					}
					break
				case "text":
					this.node(op[1]).text = op[2]
					break
				case "events":
					this.node(op[1]).events = op[2]
					break
				case "insert": {
					const [, parentId, id, before] = op
					const [parent, node] = [this.node(parentId), this.node(id)]
					this.takeOut(node)
					const at = before === null ? parent.children.length : parent.children.indexOf(this.node(before))
					parent.children.splice(at, 0, node)
					node.parent = parent
					break
				}
				case "detach":
					this.takeOut(this.node(op[1]))
					break
				case "remove":
					this.takeOut(this.node(op[1]))
					this.forget(this.node(op[1]))
					break
				case "style":
					// The one thing a terminal takes from a style: whether the children stand next to each other.
					if (/"layout":"(inline-)?row"/.test(JSON.stringify(op[2].e))) this.rows.add(op[1])
					break
				case "command":
					reply(["reply", op[1], false, "unsupported"])
			}
		}
	}

	isRow({ props: { style } }: Node) {
		return this.rows.has(style !== null && typeof style === "object" && "s" in style ? style.s! : style!)
	}

	private node(id: number) {
		return this.nodes.get(id)!
	}

	private takeOut(node: Node) {
		if (node.parent) node.parent.children = node.parent.children.filter((child) => child !== node)
		node.parent = undefined
	}

	private forget(node: Node) {
		this.nodes.delete(node.id)
		for (const child of node.children) this.forget(child)
	}
}

const textOf = (node: Node): string => node.text + node.children.map(textOf).join("")

/** Step 2: draw the tree. This is the part that is different on every platform. */
export const draw = (tree: Tree) => {
	const controls: Node[] = []
	const lines = (node: Node): string[] => {
		switch (node.tag) {
			case "ts:text":
				return [textOf(node)]
			case "ts:pressable": {
				const label = String(node.props.label ?? textOf(node))
				if (node.props.disabled) return [`    ${label}`]
				const mark = node.props.selected === undefined ? "" : node.props.selected ? "[x] " : "[ ] "
				return [`${controls.push(node)}.  ${mark}${label}`]
			}
			default: {
				const children = node.children.map(lines).filter((child) => child.length > 0)
				return tree.isRow(node) && children.every((child) => child.length === 1)
					? children.length > 0 ? [children.flat().join("  ")] : []
					: children.flat()
			}
		}
	}
	return { text: lines(tree.root).join("\n"), controls }
}

/** Step 3: connect both. `press` tells the screen what someone did. */
export const mountTerminal = (print: (text: string) => void) =>
	Effect.gen(function* () {
		const tree = new Tree()
		const receive = (message: Json) => Effect.runFork(native.receive(JSON.stringify(message)))
		const transport = NativeTransport.make((batch) =>
			Effect.sync(() => {
				tree.apply(batch, receive)
				print(draw(tree).text)
			}),
		)
		const services = yield* Layer.build(NativeHost.layer.pipe(Layer.provide(transport)))
		const native = Context.get(services, NativeHost)
		yield* Renderer.mount(Preferences, {}, native.container).pipe(Effect.provide(services))
		return {
			press: (number: number) => {
				const control = draw(tree).controls[number - 1]
				if (control?.events.includes("press")) receive(["fire", control.id, "press", {}, tree.seq])
			},
		}
	})

if (import.meta.main) {
	const input = createInterface({ input: process.stdin })
	const app = Effect.gen(function* () {
		const { press } = yield* mountTerminal((text) => console.log(`\n${text}\n\nType a number to press it.`))
		input.on("line", (line) => press(Number(line)))
		yield* Effect.never
	})
	Effect.runFork(Effect.scoped(app))
	input.on("close", () => process.exit())
}
