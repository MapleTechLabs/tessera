/**
 * The native wire, v3 ("Native host and the wire"): the single source,
 * backed by Effect `Schema` codecs and typed `WireError`.
 */
import { Effect, Result, Schema } from "effect"

export const WIRE_VERSION = 3 as const

export type Json = null | boolean | number | string | ReadonlyArray<Json> | { readonly [key: string]: Json }

/** Imperative requests (`spec.commandNames`); each gets exactly one `reply`. */
export const commandNames = ["focus", "blur", "scrollTo", "measure", "select"] as const
export const CommandNameSchema = Schema.Literals(commandNames)
export type CommandName = typeof CommandNameSchema.Type

export const opNames = ["create", "props", "text", "insert", "remove", "events", "detach", "command", "style"] as const

const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const JsonValue: Schema.Codec<Json, unknown> = Schema.Any as never
const JsonRecord = Schema.Record(Schema.String, JsonValue)

const CreateOp = Schema.Tuple([Schema.Literal("create"), NonNegativeInt, Schema.String])
const PropsOp = Schema.Tuple([Schema.Literal("props"), NonNegativeInt, JsonRecord])
const TextOp = Schema.Tuple([Schema.Literal("text"), NonNegativeInt, Schema.String])
const InsertOp = Schema.Tuple([
	Schema.Literal("insert"),
	NonNegativeInt,
	NonNegativeInt,
	Schema.optional(Schema.NullOr(NonNegativeInt)),
])
const RemoveOp = Schema.Tuple([Schema.Literal("remove"), NonNegativeInt])
const EventsOp = Schema.Tuple([Schema.Literal("events"), NonNegativeInt, Schema.Array(Schema.String)])
const DetachOp = Schema.Tuple([Schema.Literal("detach"), NonNegativeInt])
const CommandOp = Schema.Tuple([
	Schema.Literal("command"),
	NonNegativeInt,
	NonNegativeInt,
	CommandNameSchema,
	Schema.optional(JsonValue),
	Schema.optional(NonNegativeInt),
])
const StyleOp = Schema.Tuple([
	Schema.Literal("style"),
	NonNegativeInt,
	Schema.Struct({ e: Schema.Array(JsonValue) }),
])

export const RawOpSchema = Schema.Union([
	CreateOp,
	PropsOp,
	TextOp,
	InsertOp,
	RemoveOp,
	EventsOp,
	DetachOp,
	CommandOp,
	StyleOp,
])

/**
 * Ids are the host's; 0 is the root container. A text node is `create` with tag `#text`, a kept-alive
 * container `#container`. `props` carries only changed keys and `null` deletes one; a `controlled` prop
 * (`value {text, rev, edit}`) never goes back in revision. `remove` frees the whole subtree; `insert` of
 * an existing or detached id moves it; `detach` takes a subtree out of the tree and keeps it alive.
 *
 * `style` gives a style a number of its own, once and before the first element with it: most elements of a
 * page share theirs. A `style` prop is that number, or `{s, d}` with the values set while rendering in `d`.
 */
export type Op =
	| readonly ["create", id: number, tag: string]
	| readonly ["props", id: number, changed: { readonly [name: string]: Json }]
	| readonly ["text", id: number, text: string]
	| readonly ["insert", parent: number, id: number, before: number | null]
	| readonly ["remove", id: number]
	| readonly ["events", id: number, names: ReadonlyArray<string>]
	| readonly ["detach", id: number]
	/** `patience` is in milliseconds, where the caller waits for another time than `CommandTimeout` says. */
	| readonly ["command", request: number, id: number, name: CommandName, args: Json, patience?: number]
	| readonly ["style", style: number, declared: { readonly e: ReadonlyArray<Json> }]

export const RawBatchSchema = Schema.Struct({
	v: Schema.Literal(WIRE_VERSION),
	seq: NonNegativeInt,
	ops: Schema.Array(RawOpSchema),
	reset: Schema.optionalKey(Schema.Boolean),
})

/**
 * One flush. `seq` is exactly the previous plus one; Swift rejects a gap and an unknown `v`. A `reset`
 * batch, the answer to `resync`, is the whole tree and every style: Swift drops its own and takes it at any
 * `seq`.
 */
export interface Batch {
	readonly v: typeof WIRE_VERSION
	readonly seq: number
	readonly ops: ReadonlyArray<Op>
	readonly reset?: true
}

const FireInbound = Schema.Tuple([
	Schema.Literal("fire"),
	NonNegativeInt,
	Schema.String,
	JsonValue,
	NonNegativeInt,
])
const ReplyInbound = Schema.Tuple([
	Schema.Literal("reply"),
	NonNegativeInt,
	Schema.Boolean,
	Schema.optional(JsonValue),
])
const ResyncInbound = Schema.Tuple([Schema.Literal("resync"), NonNegativeInt])

export const RawInboundSchema = Schema.Union([FireInbound, ReplyInbound, ResyncInbound])

/**
 * Swift to JS: an event on a node (with the last `seq` Swift applied, so JS can tell an event raised
 * on a tree it has since changed), a command's one reply (`ok` false carries an error message), or
 * `resync`: Swift refused a batch (its tree is no longer JS's) and waits for a `reset` batch.
 */
export type Inbound =
	| readonly ["fire", id: number, event: string, payload: Json, seq: number]
	| readonly ["reply", request: number, ok: boolean, result: Json]
	| readonly ["resync", seq: number]

export class WireError extends Schema.TaggedError<WireError>()("WireError", {
	reason: Schema.String,
}) {
	override get message() {
		return this.reason
	}
}

// ---------------------------------------------------------------------------
// encoding and decoding
// ---------------------------------------------------------------------------

export const encode = (message: Batch | Inbound): string => JSON.stringify(message)

const decodeRawBatch = Schema.decodeUnknownResult(RawBatchSchema)
const decodeRawInbound = Schema.decodeUnknownResult(RawInboundSchema)
const decodeJsonResult = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown))

const normalizeOp = (op: typeof RawOpSchema.Type): Op => {
	switch (op[0]) {
		case "insert":
			return ["insert", op[1], op[2], op[3] ?? null]
		case "command":
			return op[5] === undefined
				? ["command", op[1], op[2], op[3], (op[4] ?? null) as Json]
				: ["command", op[1], op[2], op[3], (op[4] ?? null) as Json, op[5]]
		default:
			return op as Op
	}
}

const normalizeInbound = (message: typeof RawInboundSchema.Type): Inbound => {
	switch (message[0]) {
		case "fire":
			return ["fire", message[1], message[2], (message[3] ?? {}) as Json, message[4]]
		case "reply":
			return ["reply", message[1], message[2], (message[3] ?? null) as Json]
		case "resync":
			return ["resync", message[1]]
	}
}

/** Validates a parsed batch the way Swift's `WireDecoder` does, returning a `Result`. */
export const decodeBatchResult = (raw: unknown): Result.Result<Batch, WireError> => {
	const decoded = decodeRawBatch(raw)
	if (Result.isFailure(decoded)) {
		return Result.fail(new WireError({ reason: String(decoded.failure) }))
	}
	const { seq, ops, reset } = decoded.success
	const normalized = ops.map(normalizeOp)
	return Result.succeed(
		reset === true
			? { v: WIRE_VERSION, seq, ops: normalized, reset: true }
			: { v: WIRE_VERSION, seq, ops: normalized },
	)
}

/** Validates a parsed batch as an Effect failing with `WireError`. */
export const decodeBatch = (raw: unknown): Effect.Effect<Batch, WireError> =>
	Effect.fromResult(decodeBatchResult(raw))

/** Parses and validates a JSON-encoded wire batch. */
export const decodeBatchJson = (json: string): Effect.Effect<Batch, WireError> =>
	Effect.flatMap(
		Effect.fromResult(decodeJsonResult(json)).pipe(
			Effect.mapError(() => new WireError({ reason: "batch is not JSON" })),
		),
		decodeBatch,
	)

/** Validates a parsed inbound message, returning a `Result`. */
export const decodeInboundResult = (raw: unknown): Result.Result<Inbound, WireError> => {
	const decoded = decodeRawInbound(raw)
	if (Result.isFailure(decoded)) {
		return Result.fail(new WireError({ reason: String(decoded.failure) }))
	}
	return Result.succeed(normalizeInbound(decoded.success))
}

/** Validates a parsed inbound message as an Effect failing with `WireError`. */
export const decodeInbound = (raw: unknown): Effect.Effect<Inbound, WireError> =>
	Effect.fromResult(decodeInboundResult(raw))

/** Parses a JSON string as raw unknown JSON, failing with `WireError`. */
export const parseJson = (json: string): Effect.Effect<Json, WireError> =>
	Effect.fromResult(decodeJsonResult(json)).pipe(
		Effect.map((value) => value as Json),
		Effect.mapError(() => new WireError({ reason: "inbound is not JSON" })),
	)

/** Parses and validates a JSON-encoded inbound message. */
export const decodeInboundJson = (json: string): Effect.Effect<Inbound, WireError> =>
	Effect.flatMap(parseJson(json), decodeInbound)

// ---------------------------------------------------------------------------
// canonical text: what both sides print for the same message (the goldens' `ops` and `inbound`)
// ---------------------------------------------------------------------------

/** A value as `Tree.describe` prints it in Swift: keys sorted, strings quoted as is. */
export const describe = (value: Json): string => {
	if (value === null) return "null"
	if (typeof value === "boolean") return String(value)
	if (typeof value === "number") return String(value)
	if (typeof value === "string") return `"${value}"`
	if (Array.isArray(value)) return `[${value.map(describe).join(",")}]`
	return `{${Object.entries(value)
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([key, item]) => `${key}:${describe(item)}`)
		.join(",")}}`
}

const describeProps = (changed: { readonly [name: string]: Json }) =>
	`{${Object.entries(changed)
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([key, item]) => `${key}=${describe(item)}`)
		.join(",")}}`

export const describeOp = (op: Op): string => {
	switch (op[0]) {
		case "create":
			return `create ${op[1]} ${op[2]}`
		case "props":
			return `props ${op[1]} ${describeProps(op[2])}`
		case "text":
			return `text ${op[1]} "${op[2]}"`
		case "insert":
			return `insert ${op[1]} ${op[2]} ${op[3] ?? "null"}`
		case "remove":
			return `remove ${op[1]}`
		case "events":
			return `events ${op[1]} [${op[2].join(",")}]`
		case "detach":
			return `detach ${op[1]}`
		case "command":
			return `command ${op[1]} ${op[2]} ${op[3]} ${describe(op[4])}`
		case "style":
			return `style ${op[1]} ${describe(op[2])}`
	}
}

export const describeInbound = (message: Inbound): string => {
	switch (message[0]) {
		case "fire":
			return `fire ${message[1]} ${message[2]} ${describe(message[3])} ${message[4]}`
		case "reply":
			return `reply ${message[1]} ${message[2]} ${describe(message[3])}`
		case "resync":
			return `resync ${message[1]}`
	}
}
