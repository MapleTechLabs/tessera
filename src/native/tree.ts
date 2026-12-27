/**
 * A reference model of what Swift's `Tree` does with batches: the goldens' `tree` outlines are checked
 * against it here and against `TesseraUI/Tree` in Swift, so both apply ops the same way.
 */
import { Effect, Result } from "effect"
import { type Batch, describe, type Json, type Op, WireError } from "./wire.ts"

interface Node {
	readonly id: number
	readonly tag: string
	props: Record<string, Json>
	text: string
	children: Array<number>
	events: ReadonlyArray<string>
	parent: number | undefined
}

export class Tree {
	private nodes = new Map<number, Node>([[0, this.make(0, "#root")]])
	private styles = new Map<number, { readonly e: ReadonlyArray<Json> }>()
	readonly detached = new Set<number>()
	lastSeq = 0

	private make(id: number, tag: string): Node {
		return { id, tag, props: {}, text: "", children: [], events: [], parent: undefined }
	}

	get count(): number {
		return this.nodes.size
	}

	has(id: number): boolean {
		return this.nodes.has(id)
	}

	applyResult(batch: Batch): Result.Result<void, WireError> {
		// Isolate mutable arrays and prop dictionaries until the entire stream validates.
		if (!Number.isSafeInteger(batch.seq) || batch.seq <= this.lastSeq) {
			return Result.fail(new WireError({ reason: "stale transaction" }))
		}
		if (!batch.reset && batch.seq !== this.lastSeq + 1) {
			return Result.fail(
				new WireError({ reason: `out of order: expected ${this.lastSeq + 1}, got ${batch.seq}` }),
			)
		}
		const requests = new Set<number>()
		const staged = new Tree()
		if (!batch.reset) {
			for (const [id, n] of this.nodes)
				staged.nodes.set(id, { ...n, props: { ...n.props }, children: [...n.children] })
			for (const id of this.detached) staged.detached.add(id)
			staged.styles = new Map(this.styles)
		}
		for (const op of batch.ops) {
			if (batch.reset && op[0] === "remove") {
				return Result.fail(new WireError({ reason: "remove in reset" }))
			}
			if (op[0] === "command") {
				if (requests.has(op[1])) {
					return Result.fail(new WireError({ reason: "duplicate command" }))
				}
				requests.add(op[1])
			}
			const applied = staged.applyOp(op)
			if (Result.isFailure(applied)) return applied
		}
		this.nodes = staged.nodes
		this.styles = staged.styles
		this.detached.clear()
		for (const id of staged.detached) this.detached.add(id)
		this.lastSeq = batch.seq
		return Result.void
	}

	apply(batch: Batch): Effect.Effect<void, WireError> {
		return Effect.fromResult(this.applyResult(batch))
	}

	private lookup(id: number): Result.Result<Node, WireError> {
		const node = this.nodes.get(id)
		return node === undefined
			? Result.fail(new WireError({ reason: `unknown node ${id}` }))
			: Result.succeed(node)
	}

	private unlink(node: Node): void {
		this.detached.delete(node.id)
		if (node.parent === undefined) return
		const parent = this.nodes.get(node.parent)
		if (parent !== undefined) parent.children = parent.children.filter((child) => child !== node.id)
		node.parent = undefined
	}

	private free(node: Node): void {
		for (const child of node.children) {
			const found = this.nodes.get(child)
			if (found !== undefined) this.free(found)
		}
		this.nodes.delete(node.id)
		this.detached.delete(node.id)
	}

	/** A style prop with the style it names in the number's place. One written out whole stays as it is. */
	private styleOf(value: Json): Result.Result<Json, WireError> {
		if (typeof value === "object" && value !== null && "e" in value) return Result.succeed(value)
		const { s, d } = (typeof value === "object" ? value : { s: value }) as { readonly s?: Json; readonly d?: Json }
		const known = this.styles.get(s as number)
		if (known === undefined) return Result.fail(new WireError({ reason: `unknown style ${describe(s ?? null)}` }))
		return Result.succeed(d === undefined ? known : { ...known, d })
	}

	private applyOp(op: Op): Result.Result<void, WireError> {
		if ((op[0] === "remove" || op[0] === "detach") && op[1] === 0) {
			return Result.fail(new WireError({ reason: "root" }))
		}
		switch (op[0]) {
			case "create":
				if (this.nodes.has(op[1])) {
					return Result.fail(new WireError({ reason: `duplicate node ${op[1]}` }))
				}
				if (op[1] <= 0) {
					return Result.fail(new WireError({ reason: "invalid id" }))
				}
				this.nodes.set(op[1], this.make(op[1], op[2]))
				return Result.void
			case "props": {
				const node = this.lookup(op[1])
				if (Result.isFailure(node)) return Result.fail(node.failure)
				for (const [key, value] of Object.entries(op[2])) {
					if (value === null) delete node.success.props[key]
					else if (key === "style") {
						const style = this.styleOf(value)
						if (Result.isFailure(style)) return Result.fail(style.failure)
						node.success.props[key] = style.success
					} else node.success.props[key] = value
				}
				return Result.void
			}
			case "text": {
				const node = this.lookup(op[1])
				if (Result.isFailure(node)) return Result.fail(node.failure)
				node.success.text = op[2]
				return Result.void
			}
			case "insert": {
				if (op[2] === 0) return Result.fail(new WireError({ reason: "root" }))
				const parentRes = this.lookup(op[1])
				if (Result.isFailure(parentRes)) return Result.fail(parentRes.failure)
				const childRes = this.lookup(op[2])
				if (Result.isFailure(childRes)) return Result.fail(childRes.failure)
				const parent = parentRes.success
				const child = childRes.success
				for (let at: Node | undefined = parent; at; ) {
					if (at === child) return Result.fail(new WireError({ reason: "cycle" }))
					if (at.parent === undefined) break
					const next = this.lookup(at.parent)
					if (Result.isFailure(next)) return Result.fail(next.failure)
					at = next.success
				}
				if (op[3] != null && (op[3] === child.id || !parent.children.includes(op[3]))) {
					return Result.fail(new WireError({ reason: "invalid sibling" }))
				}
				this.unlink(child)
				this.detached.delete(child.id)
				const at = op[3] === null ? -1 : parent.children.indexOf(op[3])
				parent.children.splice(at < 0 ? parent.children.length : at, 0, child.id)
				child.parent = parent.id
				return Result.void
			}
			case "remove": {
				const node = this.lookup(op[1])
				if (Result.isFailure(node)) return Result.fail(node.failure)
				this.unlink(node.success)
				this.free(node.success)
				return Result.void
			}
			case "events": {
				const node = this.lookup(op[1])
				if (Result.isFailure(node)) return Result.fail(node.failure)
				node.success.events = [...op[2]]
				return Result.void
			}
			case "detach": {
				const node = this.lookup(op[1])
				if (Result.isFailure(node)) return Result.fail(node.failure)
				this.unlink(node.success)
				this.detached.add(node.success.id)
				return Result.void
			}
			case "command": {
				const node = this.lookup(op[2])
				return Result.isFailure(node) ? Result.fail(node.failure) : Result.void
			}
			case "style":
				if (op[1] <= 0 || this.styles.has(op[1])) {
					return Result.fail(new WireError({ reason: `duplicate style ${op[1]}` }))
				}
				this.styles.set(op[1], op[2])
				return Result.void
		}
	}

	/** Every node under `id` but the root, in reading order. */
	shown(id = 0): ReadonlyArray<Omit<Node, "children" | "parent">> {
		const node = this.nodes.get(id)
		if (node === undefined) return []
		const inside = node.children.flatMap((child) => this.shown(child))
		return id === 0 ? inside : [node, ...inside]
	}

	/** The tree under `id`, one node per line, as Swift's `Tree.outline` prints it. */
	outline(id = 0, depth = 0): ReadonlyArray<string> {
		const node = this.nodes.get(id)
		if (node === undefined) return []
		let line = `${"  ".repeat(depth)}${node.tag}#${node.id}`
		const props = Object.entries(node.props).sort(([a], [b]) => (a < b ? -1 : 1))
		if (props.length > 0)
			line += ` {${props.map(([key, value]) => `${key}=${describe(value)}`).join(",")}}`
		if (node.text !== "") line += ` "${node.text}"`
		if (node.events.length > 0) line += ` on[${[...node.events].sort().join(",")}]`
		return [line, ...node.children.flatMap((child) => this.outline(child, depth + 1))]
	}
}
