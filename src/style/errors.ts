import { Data } from "effect"

export type StyleIssue =
	| { readonly _tag: "UnknownToken"; readonly path: string; readonly category: string; readonly name: string }
	| { readonly _tag: "TokenCycle"; readonly path: string; readonly cycle: readonly string[] }
	| { readonly _tag: "InvalidValue"; readonly path: string; readonly reason: string }
	| { readonly _tag: "InvalidMotion"; readonly path: string; readonly reason: string }

export const formatStyleIssue = (issue: StyleIssue): string => {
	switch (issue._tag) {
		case "UnknownToken":
			return `${issue.path}: unknown ${issue.category} token "${issue.name}"`
		case "TokenCycle":
			return `${issue.path}: cyclic token reference (${issue.cycle.join(" -> ")})`
		case "InvalidValue":
			return `${issue.path}: ${issue.reason}`
		case "InvalidMotion":
			return `${issue.path}: ${issue.reason}`
	}
}

export class StyleValidationError extends Data.TaggedError("StyleValidationError")<{
	readonly issues: ReadonlyArray<StyleIssue>
}> {
	override get message(): string {
		return this.issues.map(formatStyleIssue).join("\n")
	}
}

export class ArtifactDecodeError extends Data.TaggedError("ArtifactDecodeError")<{
	readonly reason: string
}> {
	override get message(): string {
		return this.reason
	}
}

export class StyleContractError extends Data.TaggedError("StyleContractError")<{
	readonly reason: string
}> {
	override get message(): string {
		return this.reason
	}
}

export type StyleError = StyleValidationError | ArtifactDecodeError | StyleContractError
