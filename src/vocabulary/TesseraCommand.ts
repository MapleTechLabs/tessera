/**
 * Commands for what a tag's `commands` list names (`spec.ts`): focus, blur, select, scroll and measure the
 * element a `Renderer.Ref` names, through the host's `Tessera.Host`. Each runs once the render the issuing
 * `update` caused is committed, as `HtmlCommand`'s do, so a field already holds the value the same update
 * set when its text is selected.
 *
 * ```ts
 * const Query = Renderer.ref("Palette.query")
 * // view: h.searchField.ref(Query)…
 * // update: $.run(TesseraCommand.select(Query, { start: 0, end: url.length }, () => Message.Done()))
 * ```
 */
import { Command, Renderer } from "@effect/ui"
import { Effect, Option, Schema } from "effect"
import {
	Host,
	type HostNode,
	type Rect,
	type ScrollTarget,
	type Outcome,
	type FocusReceipt,
	type SelectionReceipt,
	type RowReceipt,
	type RowRequest,
} from "./Tessera.ts"

declare module "@effect/ui/Command" {
	interface FrameworkServices {
		readonly TesseraHost: Host
	}
}

/** Whether the ref named an element when the command ran. */
export interface Found {
	readonly found: boolean
}

/**
 * Effect UI runs a Command marked so after the render commits (its `HtmlCommand`s are). The mark is a
 * registered symbol, not yet public API: a host's own commands need it as much as the DOM's do.
 */
const onCommit = Symbol.for("@effect/ui/Command/onCommit")
export const afterCommit = <const In extends Command.ArgsInput>(args: In): { readonly args: In } =>
	// SAFETY: the options object `Command.make` reads, with the runtime's on-commit mark beside `args`.
	({ args, [onCommit]: true }) as { readonly args: In }

const withNode = <A>(
	ref: Renderer.Ref<any>,
	f: (host: Host["Service"], node: HostNode) => Effect.Effect<A>,
): Effect.Effect<Option.Option<A>, never, Renderer.Refs | Host> =>
	Effect.flatMap(
		Renderer.Refs.use((refs) => refs.lookup(ref)),
		(node) =>
			Option.isNone(node)
				? Effect.succeed(Option.none())
				: Host.use((host) =>
						// SAFETY: `Renderer.Refs` holds the host's own nodes, which its `Tessera.Host` takes.
						Effect.map(f(host, node.value as HostNode), Option.some),
					),
	)

const found = (
	ref: Renderer.Ref<any>,
	f: (host: Host["Service"], node: HostNode) => Effect.Effect<void>,
): Effect.Effect<Found, never, Renderer.Refs | Host> =>
	Effect.map(withNode(ref, f), (done): Found => ({ found: Option.isSome(done) }))

const ScrollTargetSchema = Schema.Union([
	Schema.Struct({ to: Schema.Literals(["start", "end"]) }),
	Schema.Struct({
		key: Schema.String,
		selectText: Schema.optionalKey(Schema.Boolean),
		center: Schema.optionalKey(Schema.Boolean),
	}),
	Schema.Struct({ page: Schema.Literals(["up", "down"]) }),
])

const checked = <A>(
	ref: Renderer.Ref<any>,
	operation: (host: Host["Service"], node: HostNode) => Effect.Effect<Outcome<A>> | undefined,
) =>
	Effect.map(
		withNode(
			ref,
			(host, node) =>
				operation(host, node) ?? Effect.succeed({ kind: "refused" as const, reason: "unsupported" }),
		),
		(result): Outcome<A> =>
			Option.isSome(result) ? result.value : { kind: "refused", reason: "missing ref" },
	)

export const SetFocusChecked: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly focused: boolean },
	Outcome<FocusReceipt>
> = Command.make(
	"TesseraCommand.setFocusChecked",
	afterCommit({ ref: Renderer.Ref, focused: Schema.Boolean }),
	({ ref, focused }) => checked<FocusReceipt>(ref, (host, node) => host.focusChecked?.(node, focused)),
)
export const SelectChecked: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly start: number; readonly end: number },
	Outcome<SelectionReceipt>
> = Command.make(
	"TesseraCommand.selectChecked",
	afterCommit({ ref: Renderer.Ref, start: Schema.Finite, end: Schema.Finite }),
	({ ref, start, end }) =>
		checked<SelectionReceipt>(ref, (host, node) => host.selectChecked?.(node, { start, end })),
)
export const RevealRow: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly target: RowRequest },
	Outcome<RowReceipt>
> = Command.make(
	"TesseraCommand.revealRow",
	afterCommit({
		ref: Renderer.Ref,
		target: Schema.Struct({
			key: Schema.String,
			center: Schema.optionalKey(Schema.Boolean),
			selectText: Schema.optionalKey(Schema.Boolean),
		}),
	}),
	({ ref, target }) => checked<RowReceipt>(ref, (host, node) => host.scrollToChecked?.(node, target)),
)

export const Focus: Command.Factory<{ readonly ref: Renderer.Ref<any> }, Found> = Command.make(
	"TesseraCommand.focus",
	afterCommit({ ref: Renderer.Ref }),
	({ ref }) => found(ref, (host, node) => host.focus(node)),
)

export const Blur: Command.Factory<{ readonly ref: Renderer.Ref<any> }, Found> = Command.make(
	"TesseraCommand.blur",
	afterCommit({ ref: Renderer.Ref }),
	({ ref }) => found(ref, (host, node) => host.blur(node)),
)

export const Select: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly start: number; readonly end: number },
	Found
> = Command.make(
	"TesseraCommand.select",
	afterCommit({ ref: Renderer.Ref, start: Schema.Finite, end: Schema.Finite }),
	({ ref, start, end }) => found(ref, (host, node) => host.select(node, { start, end })),
)

export const ScrollTo: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly target: ScrollTarget },
	Found
> = Command.make(
	"TesseraCommand.scrollTo",
	afterCommit({ ref: Renderer.Ref, target: ScrollTargetSchema }),
	({ ref, target }) => found(ref, (host, node) => host.scrollTo(node, target)),
)

export const Measure: Command.Factory<
	{ readonly ref: Renderer.Ref<any> },
	Option.Option<Rect>
> = Command.make("TesseraCommand.measure", afterCommit({ ref: Renderer.Ref }), ({ ref }) =>
	withNode(ref, (host, node) => host.measure(node)),
)

/** Focuses the control `ref` names (a field's input), and sends `f`'s message. */
export const focus = <Msg>(ref: Renderer.Ref<any>, f: (result: Found) => Msg) =>
	Command.map(Focus.make({ ref }), f)

export const blur = <Msg>(ref: Renderer.Ref<any>, f: (result: Found) => Msg) =>
	Command.map(Blur.make({ ref }), f)

/** Focuses the field `ref` names and selects `start..end` of its text, and sends `f`'s message. */
export const select = <Msg>(
	ref: Renderer.Ref<any>,
	range: { readonly start: number; readonly end: number },
	f: (result: Found) => Msg,
) => Command.map(Select.make({ ref, ...range }), f)

/** Scrolls the list `ref` names to an edge, a keyed row or a page, and sends `f`'s message. */
export const scrollTo = <Msg>(ref: Renderer.Ref<any>, target: ScrollTarget, f: (result: Found) => Msg) =>
	Command.map(ScrollTo.make({ ref, target }), f)

/** Where the element `ref` names is, in the window, if it is drawn. */
export const measure = <Msg>(ref: Renderer.Ref<any>, f: (rect: Option.Option<Rect>) => Msg) =>
	Command.map(Measure.make({ ref }), f)
