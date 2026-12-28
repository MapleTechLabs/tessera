/**
 * The text of a field, as a Model keeps it. The field owns the text while someone types and takes the Model's by the
 * revision rule in `native/revisions.ts`.
 */
import { InputChange, InputState } from "../primitives.ts"
import { Function as Fn } from "effect"

/** What the Model keeps: its text, the highest field revision taken in, and its own edit count. */
export const State = InputState
export type State = typeof State.Type

/**
 * `change` and `submit` payloads: the field's text at revision `rev`, over Model edit `edit`. `inserting`
 * says a change put text in (typing, pasting, typing over a selection) rather than deleting it, where the
 * host can tell: an inline completion keeps completing an insertion even when the text got shorter.
 */
export const ChangePayload = InputChange
export type ChangePayload = typeof ChangePayload.Type

export const empty: State = { text: "", rev: 0, edit: 0 }

/** Whether a change or submit was made over the Model's latest edit (else the field will rebase it). */
export const current: {
	(payload: ChangePayload): (state: State) => boolean
	(state: State, payload: ChangePayload): boolean
} = Fn.dual(
	2,
	(state: State, payload: ChangePayload): boolean =>
		payload.edit === state.edit && payload.rev >= state.rev,
)

/** The field's edit taken in; one typed over text the Model has since replaced is dropped. */
export const changed: {
	(payload: ChangePayload): (state: State) => State
	(state: State, payload: ChangePayload): State
} = Fn.dual(
	2,
	(state: State, payload: ChangePayload): State =>
		current(state, payload) ? { text: payload.value, rev: payload.rev, edit: state.edit } : state,
)

/** A Model edit (clear, transform): new text against the revision the Model has seen. */
export const set: {
	(text: string): (state: State) => State
	(state: State, text: string): State
} = Fn.dual(
	2,
	(state: State, text: string): State =>
		text === state.text ? state : { text, rev: state.rev, edit: state.edit + 1 },
)
