import { Context, Result, Schema } from "effect"
import { InvalidAnnotationNameError, InvalidAnnotationTargetError, InvalidAnnotationValueError } from "./errors.ts"

declare const annotationId: unique symbol
type AnnotationId<Name extends string> = { readonly [annotationId]: Name }

/** Two keys with the same value schema still require distinct services in an Effect context. */
export interface Annotation<in K extends string, A, Name extends string = string> extends Context.Key<
	AnnotationId<Name>,
	A
> {
	readonly encodeFor: (tag: K, value: A) => Schema.Json
	readonly encodeForResult: (
		tag: K,
		value: A,
	) => Result.Result<Schema.Json, InvalidAnnotationTargetError | InvalidAnnotationValueError>
}

type Name = `${string}.${string}`
const checkJsonResult = Schema.decodeUnknownResult(Schema.Json)

/**
 * Defines a hint that a host may read from the elements in `tags`. Only its encoded value and its name cross the
 * wire, and a host that does not know the name draws the element as if it were not there.
 */
export const annotation = <const N extends Name, const K extends string, A, I extends Schema.Json>(
	name: N,
	tags: readonly K[],
	schema: Schema.Codec<A, I>,
): Annotation<K, A, N> => {
	if (name.startsWith(".") || name.endsWith(".")) throw new InvalidAnnotationNameError({ annotation: name })
	const encodeResult = Schema.encodeResult(schema)
	const encodeForResult = (
		tag: K,
		value: A,
	): Result.Result<Schema.Json, InvalidAnnotationTargetError | InvalidAnnotationValueError> => {
		if (!tags.includes(tag)) {
			return Result.fail(new InvalidAnnotationTargetError({ annotation: name, tag }))
		}
		const encoded = encodeResult(value)
		if (Result.isFailure(encoded)) {
			return Result.fail(
				new InvalidAnnotationValueError({ annotation: name, reason: String(encoded.failure) }),
			)
		}
		const json = checkJsonResult(encoded.success)
		if (Result.isFailure(json)) {
			return Result.fail(
				new InvalidAnnotationValueError({ annotation: name, reason: String(json.failure) }),
			)
		}
		return Result.succeed(json.success)
	}

	return Object.assign(Context.Service<AnnotationId<N>, A>(name), {
		encodeForResult,
		encodeFor(tag: K, value: A) {
			return Result.getOrThrow(encodeForResult(tag, value))
		},
	})
}

export const ANNOTATIONS_PROP = "annotations"
