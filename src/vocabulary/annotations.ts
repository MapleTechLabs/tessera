import { Context, Schema } from "effect"

declare const annotationId: unique symbol
type AnnotationId<Name extends string> = { readonly [annotationId]: Name }

/** Two keys with the same value schema still require distinct services in an Effect context. */
export interface Annotation<in K extends string, A, Name extends string = string> extends Context.Key<
	AnnotationId<Name>,
	A
> {
	readonly encodeFor: (tag: K, value: A) => Schema.Json
}

type Name = `${string}.${string}`
const checkJson = Schema.decodeUnknownSync(Schema.Json)

const makeKey = <const N extends Name, const K extends string, A, I extends Schema.Json>(
	name: N,
	tags: readonly K[],
	schema: Schema.Codec<A, I>,
): Annotation<K, A, N> => {
	const encode = Schema.encodeSync(schema)
	return Object.assign(Context.Service<AnnotationId<N>, A>(name), {
		encodeFor(tag: K, value: A) {
			if (!tags.includes(tag)) throw new Error(`${name} does not apply to ${tag}`)
			return checkJson(encode(value))
		},
	})
}

/** Only an encoded value and its namespaced name cross the wire. Tessera owns its dispatch keys. */
export function annotation<const N extends Name, const K extends string, A, I extends Schema.Json>(
	name: N,
	tags: readonly K[],
	schema: Schema.Codec<A, I>,
): Annotation<K, A, N> {
	if (name.startsWith("tessera.") || name.startsWith(".") || name.endsWith(".")) {
		throw new Error(`Invalid or reserved annotation name: ${name}`)
	}
	return makeKey(name, tags, schema)
}

export const ANNOTATIONS_PROP = "annotations"
export const PRESENTATION_KEY = "tessera.presentation"
export const presentation = <const K extends string>(tags: readonly K[]) =>
	makeKey(PRESENTATION_KEY, tags, Schema.Literals(["adaptive", "system", "custom"]))

/** Leave unannotated controls alone. Required system controls fail before host allocation. */
export function resolvePresentation(tag: string, annotations: unknown, supportsSystem: boolean) {
	if (!annotations || typeof annotations !== "object" || !Object.hasOwn(annotations, PRESENTATION_KEY)) {
		return undefined
	}
	const mode = Reflect.get(annotations, PRESENTATION_KEY)
	if (mode === "system" && !supportsSystem) throw new Error(`System presentation unavailable for ${tag}`)
	return supportsSystem && mode !== "custom" ? "system" : "custom"
}
