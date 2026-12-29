/**
 * Commands for what a tag's `commands` list names (`spec.ts`): focus, blur, select, revealRow,
 * scrollTo and measure the element a `Renderer.Ref` names, through `Tessera.ElementCommands`.
 *
 * Each command runs after the render commit and returns `Result.Result<Receipt, HostCommandError>`
 * so screens handle both verified receipts and typed failures uniformly.
 */
import { Command, Renderer } from "@effect/ui"
import { Effect, Option, type Result, Schema } from "effect"
import {
	type FocusReceipt,
	ElementCommands,
	type HostCommandError,
	type HostNode,
	MissingRefError,
	type Rect,
	type RowReceipt,
	RowRequest,
	ScrollTarget,
	type SelectionRange,
	type SelectionReceipt,
} from "./Tessera.ts"

declare module "@effect/ui/Command" {
	interface FrameworkServices {
		readonly TesseraHost: ElementCommands
	}
}

export type CommandResult<A> = Result.Result<A, HostCommandError>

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
	f: (host: ElementCommands["Service"], node: HostNode) => Effect.Effect<A, HostCommandError>,
): Effect.Effect<CommandResult<A>, never, Renderer.Refs | ElementCommands> =>
	Effect.result(
		Effect.gen(function* () {
			const refs = yield* Renderer.Refs
			const node = yield* refs.lookup(ref)
			if (Option.isNone(node)) {
				return yield* Effect.fail(new MissingRefError({ ref: String(ref) }))
			}
			const host = yield* ElementCommands
			// SAFETY: `Renderer.Refs` holds the host's own nodes, which its `Tessera.ElementCommands` takes.
			return yield* f(host, node.value as HostNode)
		}),
	)

export const SetFocus: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly focused: boolean },
	CommandResult<FocusReceipt>
> = Command.make(
	"TesseraCommand.setFocus",
	afterCommit({ ref: Renderer.Ref, focused: Schema.Boolean }),
	({ ref, focused }) => withNode(ref, (host, node) => host.setFocus(node, focused)),
)

export const Select: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly start: number; readonly end: number },
	CommandResult<SelectionReceipt>
> = Command.make(
	"TesseraCommand.select",
	afterCommit({ ref: Renderer.Ref, start: Schema.Finite, end: Schema.Finite }),
	({ ref, start, end }) => withNode(ref, (host, node) => host.select(node, { start, end })),
)

export const RevealRow: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly target: RowRequest },
	CommandResult<RowReceipt>
> = Command.make(
	"TesseraCommand.revealRow",
	afterCommit({ ref: Renderer.Ref, target: RowRequest }),
	({ ref, target }) => withNode(ref, (host, node) => host.revealRow(node, target)),
)

export const ScrollTo: Command.Factory<
	{ readonly ref: Renderer.Ref<any>; readonly target: ScrollTarget },
	CommandResult<void>
> = Command.make(
	"TesseraCommand.scrollTo",
	afterCommit({ ref: Renderer.Ref, target: ScrollTarget }),
	({ ref, target }) => withNode(ref, (host, node) => host.scrollTo(node, target)),
)

export const Measure: Command.Factory<
	{ readonly ref: Renderer.Ref<any> },
	CommandResult<Rect>
> = Command.make("TesseraCommand.measure", afterCommit({ ref: Renderer.Ref }), ({ ref }) =>
	withNode(ref, (host, node) => host.measure(node)),
)

/** Sets focus state on `ref`, returning a verified `FocusReceipt` or typed `HostCommandError`. */
export const setFocus = <Msg>(
	ref: Renderer.Ref<any>,
	focused: boolean,
	f: (result: CommandResult<FocusReceipt>) => Msg,
) => Command.map(SetFocus.make({ ref, focused }), f)

/** Focuses the control `ref` names (a field's input), and sends `f`'s message. */
export const focus = <Msg>(ref: Renderer.Ref<any>, f: (result: CommandResult<FocusReceipt>) => Msg) =>
	setFocus(ref, true, f)

/** Blurs the control `ref` names, and sends `f`'s message. */
export const blur = <Msg>(ref: Renderer.Ref<any>, f: (result: CommandResult<FocusReceipt>) => Msg) =>
	setFocus(ref, false, f)

/** Focuses the field `ref` names and selects `start..end` of its text, and sends `f`'s message. */
export const select = <Msg>(
	ref: Renderer.Ref<any>,
	range: SelectionRange,
	f: (result: CommandResult<SelectionReceipt>) => Msg,
) => Command.map(Select.make({ ref, ...range }), f)

/** Scrolls the list `ref` names to a keyed row and verifies placement, and sends `f`'s message. */
export const revealRow = <Msg>(
	ref: Renderer.Ref<any>,
	target: RowRequest,
	f: (result: CommandResult<RowReceipt>) => Msg,
) => Command.map(RevealRow.make({ ref, target }), f)

/** Scrolls the list `ref` names to an edge, a keyed row or a page, and sends `f`'s message. */
export const scrollTo = <Msg>(
	ref: Renderer.Ref<any>,
	target: ScrollTarget,
	f: (result: CommandResult<void>) => Msg,
) => Command.map(ScrollTo.make({ ref, target }), f)

/** Measures the element `ref` names in the viewport, and sends `f`'s message. */
export const measure = <Msg>(ref: Renderer.Ref<any>, f: (result: CommandResult<Rect>) => Msg) =>
	Command.map(Measure.make({ ref }), f)
