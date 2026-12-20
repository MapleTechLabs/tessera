import { Context, Effect, Result, Schema } from "effect"
import {
	InvalidAnnotationTargetError,
	InvalidAnnotationValueError,
	ReservedAnnotationNameError,
	SystemPresentationUnavailableError,
} from "./errors.ts"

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

const makeKey = <const N extends Name, const K extends string, A, I extends Schema.Json>(
	name: N,
	tags: readonly K[],
	schema: Schema.Codec<A, I>,
): Annotation<K, A, N> => {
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

/** Only an encoded value and its namespaced name cross the wire. Tessera owns its dispatch keys. */
export function annotation<const N extends Name, const K extends string, A, I extends Schema.Json>(
	name: N,
	tags: readonly K[],
	schema: Schema.Codec<A, I>,
): Annotation<K, A, N> {
	if (name.startsWith("tessera.") || name.startsWith(".") || name.endsWith(".")) {
		throw new ReservedAnnotationNameError({ annotation: name })
	}
	return makeKey(name, tags, schema)
}

export const ANNOTATIONS_PROP = "annotations"
export const PRESENTATION_KEY = "tessera.presentation"
export const presentation = <const K extends string>(tags: readonly K[]) =>
	makeKey(PRESENTATION_KEY, tags, Schema.Literals(["adaptive", "system", "custom"]))

export type ResolvedPresentation = "system" | "custom" | undefined

/** Leave unannotated controls alone. Required system controls fail before host allocation. */
export function resolvePresentationResult(
	tag: string,
	annotations: unknown,
	supportsSystem: boolean,
): Result.Result<ResolvedPresentation, SystemPresentationUnavailableError> {
	if (!annotations || typeof annotations !== "object" || !Object.hasOwn(annotations, PRESENTATION_KEY)) {
		return Result.succeed(undefined)
	}
	const mode = Reflect.get(annotations, PRESENTATION_KEY)
	if (mode === "system" && !supportsSystem) {
		return Result.fail(new SystemPresentationUnavailableError({ tag }))
	}
	return Result.succeed(supportsSystem && mode !== "custom" ? "system" : "custom")
}

export const resolvePresentation = (
	tag: string,
	annotations: unknown,
	supportsSystem: boolean,
): Effect.Effect<ResolvedPresentation, SystemPresentationUnavailableError> =>
	Effect.fromResult(resolvePresentationResult(tag, annotations, supportsSystem))
