import { Schema } from "effect"

/** A `Renderer.Ref` did not resolve to a mounted node when a command ran. */
export class MissingRefError extends Schema.TaggedError<MissingRefError>()("MissingRefError", {
	ref: Schema.String,
}) {
	override get message() {
		return `ref "${this.ref}" is not mounted`
	}
}

/** The host refused an imperative command (disabled, detached, invalid range, or host rejection). */
export class CommandRefusedError extends Schema.TaggedError<CommandRefusedError>()("CommandRefusedError", {
	command: Schema.String,
	reason: Schema.String,
}) {
	override get message() {
		return `${this.command} refused: ${this.reason}`
	}
}

/** The installed host does not advertise support for this command or capability. */
export class CommandUnsupportedError extends Schema.TaggedError<CommandUnsupportedError>()(
	"CommandUnsupportedError",
	{
		command: Schema.String,
		feature: Schema.optionalKey(Schema.String),
	},
) {
	override get message() {
		return this.feature
			? `${this.command} unsupported (missing feature ${this.feature})`
			: `${this.command} unsupported by host`
	}
}

/** The host did not reply to an imperative command within `CommandTimeout`. */
export class CommandTimedOutError extends Schema.TaggedError<CommandTimedOutError>()("CommandTimedOutError", {
	command: Schema.String,
	timeoutMs: Schema.Finite,
}) {
	override get message() {
		return `${this.command} timed out after ${this.timeoutMs}ms`
	}
}

/** The host replied with a receipt that did not match the requested command contract. */
export class InvalidReceiptError extends Schema.TaggedError<InvalidReceiptError>()("InvalidReceiptError", {
	command: Schema.String,
	reason: Schema.String,
}) {
	override get message() {
		return `${this.command} returned invalid receipt: ${this.reason}`
	}
}

export const HostCommandErrorSchema = Schema.Union([
	MissingRefError,
	CommandRefusedError,
	CommandUnsupportedError,
	CommandTimedOutError,
	InvalidReceiptError,
])

export type HostCommandError =
	| MissingRefError
	| CommandRefusedError
	| CommandUnsupportedError
	| CommandTimedOutError
	| InvalidReceiptError

export class ReservedAnnotationNameError extends Schema.TaggedError<ReservedAnnotationNameError>()(
	"ReservedAnnotationNameError",
	{
		annotation: Schema.String,
	},
) {
	override get message() {
		return `Invalid or reserved annotation name: ${this.annotation}`
	}
}

export class InvalidAnnotationTargetError extends Schema.TaggedError<InvalidAnnotationTargetError>()(
	"InvalidAnnotationTargetError",
	{
		annotation: Schema.String,
		tag: Schema.String,
	},
) {
	override get message() {
		return `${this.annotation} does not apply to ${this.tag}`
	}
}

export class InvalidAnnotationValueError extends Schema.TaggedError<InvalidAnnotationValueError>()(
	"InvalidAnnotationValueError",
	{
		annotation: Schema.String,
		reason: Schema.String,
	},
) {
	override get message() {
		return `Invalid value for annotation ${this.annotation}: ${this.reason}`
	}
}

export class SystemPresentationUnavailableError extends Schema.TaggedError<SystemPresentationUnavailableError>()(
	"SystemPresentationUnavailableError",
	{
		tag: Schema.String,
	},
) {
	override get message() {
		return `System presentation unavailable for ${this.tag}`
	}
}

export type AnnotationError =
	| ReservedAnnotationNameError
	| InvalidAnnotationTargetError
	| InvalidAnnotationValueError
	| SystemPresentationUnavailableError
