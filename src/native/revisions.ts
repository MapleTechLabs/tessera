/**
 * Controlled drafts on web and native. Sources/Tessera/Editing.swift mirrors this algorithm.
 *
 * Two counters: `rev` counts the field's own edits, `edit` counts the Model's edits (clear, transform).
 * - Field edit: `rev = n + 1`, `history[rev] = text`, send `change {value, rev, edit: e}` where `e` is
 *   the last Model edit the field applied. `submit` sends the same without incrementing.
 * - Model (`TextField.changed`): takes a change only if its `edit` equals the Model's own; an older one
 *   was typed over text the Model has since replaced, and the field answers that edit with a rebase.
 *   A Model edit (`TextField.set`) keeps `rev` and increments `edit`. It renders `value {text, rev, edit}`.
 * - Field, receiving `value {text, rev: r, edit: m}`:
 *   1. `m < e`, or `m == e` and `r < n`: stale (the Model has not caught up). Ignore it.
 *   2. `m == e` and `r >= n`: the Model has every local edit. Apply it (an echo is a no-op), `n = r`.
 *   3. `m > e` (a Model edit) and `r >= n`: apply it, `n = r`, `e = m`. The Model has it already.
 *   4. `m > e` and `r < n` (the user typed on): `e = m`, `n = n + 1`, send a change. If the local edits
 *      since `r` only appended (`history[n]` starts with `history[r]`), show `text + those characters`;
 *      otherwise the local text wins and is sent as is. No keystroke is dropped either way.
 * - History below the last received `r` is pruned: the Model's `rev` never goes back.
 */

export interface Incoming {
	readonly text: string
	readonly rev: number
	readonly edit: number
}

export interface Change {
	readonly value: string
	readonly rev: number
	readonly edit: number
	/** A local edit that put text in rather than deleting it, where the host can tell. */
	readonly inserting?: boolean
}

export interface Field {
	readonly text: string
	readonly rev: number
	/** The last Model edit this field applied. */
	readonly edit: number
	/** Local revisions the Model may still answer: `history[rev]` is the text at that revision. */
	readonly history: ReadonlyMap<number, string>
}

export const initial: Field = { text: "", rev: 0, edit: 0, history: new Map([[0, ""]]) }

type Step = { readonly field: Field; readonly change?: Change }

/**
 * A local edit: the next revision, and the change to send. A no-op edit sends nothing. `inserting` is whether
 * the edit put text in, where the host can tell (an input event's `inputType`).
 */
export const edit = (field: Field, text: string, inserting?: boolean): Step => {
	if (text === field.text) return { field }
	const rev = field.rev + 1
	const history = new Map(field.history).set(rev, text)
	const change: Change =
		inserting === undefined
			? { value: text, rev, edit: field.edit }
			: { value: text, rev, edit: field.edit, inserting }
	return { field: { ...field, text, rev, history }, change }
}

/** What `submit` sends: the text at the current revision. */
export const current = (field: Field): Change => ({ value: field.text, rev: field.rev, edit: field.edit })

/** A `value` from the Model: the field after it, and a change to send when it rebased. */
const boundary = (text: string, offset: number) => {
	if (offset === 0 || offset === text.length) return true
	// A host without segmentation must preserve the draft on an ambiguous rebase.
	if (typeof Intl === "undefined" || !Intl.Segmenter) return /^[\x20-\x7e]*$/.test(text)
	return (
		new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text).containing(offset)?.index ===
		offset
	)
}

export const receive = (field: Field, incoming: Incoming): Step => {
	const { text, rev: r, edit: m } = incoming
	if (m < field.edit || (m === field.edit && r < field.rev)) return { field }
	if (r >= field.rev) return { field: { text, rev: r, edit: m, history: new Map([[r, text]]) } }
	// A Model edit against revision `r` while the user typed on.
	const history = new Map([...field.history].filter(([rev]) => rev >= r))
	const base = history.get(r)
	let merged = field.text
	if (base !== undefined && field.text.startsWith(base) && boundary(field.text, base.length)) {
		merged = text + field.text.slice(base.length)
		// The model can replace this same revision again before acknowledging our change.
		// Only the suffix is local. Never replay a previous model replacement as user input.
		history.set(r, text)
	}
	const next = field.rev + 1
	history.set(next, merged)
	return {
		field: { text: merged, rev: next, edit: m, history },
		change: { value: merged, rev: next, edit: m },
	}
}

/** Reads a wire `value` prop: `{text, rev, edit}`, or nothing usable. */
export const decode = (value: unknown): Incoming | undefined => {
	if (typeof value !== "object" || value === null) return undefined
	const { text, rev, edit } = value as { text?: unknown; rev?: unknown; edit?: unknown }
	return typeof text === "string" &&
		typeof rev === "number" &&
		typeof edit === "number" &&
		Number.isSafeInteger(rev) &&
		rev >= 0 &&
		Number.isSafeInteger(edit) &&
		edit >= 0
		? { text, rev, edit }
		: undefined
}
