import { Data } from "effect"
import type { HostFinding } from "./diagnostics.ts"

export type StyleIssue =
	| { readonly _tag: "InvalidNumber"; readonly path: string; readonly reason: string }
	| { readonly _tag: "UnknownToken"; readonly path: string; readonly group: string; readonly token: string }
	| { readonly _tag: "CircularColor"; readonly path: string; readonly id: string }
	| { readonly _tag: "InvalidColor"; readonly path: string }
	| { readonly _tag: "InvalidMaterial"; readonly path: string }
	| { readonly _tag: "InvalidMotion"; readonly path: string; readonly reason: string }
	| { readonly _tag: "UnknownHostScheme"; readonly surface: string; readonly hostScheme: string }
	| { readonly _tag: "MissingControl"; readonly role: string; readonly control: string }
	| { readonly _tag: "IncompatibleControl"; readonly role: string; readonly control: string; readonly reason: string }
	| { readonly _tag: "InvalidTable"; readonly target: string; readonly reason: string }
	| { readonly _tag: "GraphError"; readonly reason: string }

export const formatStyleIssue = (issue: StyleIssue): string => {
	switch (issue._tag) {
		case "InvalidNumber":
			return `${issue.path}: ${issue.reason}`
		case "UnknownToken":
			return `${issue.path}: unknown ${issue.group} token ${issue.token}`
		case "CircularColor":
			return `${issue.path}: circular color reference ${issue.id}`
		case "InvalidColor":
			return `${issue.path}: invalid color`
		case "InvalidMaterial":
			return `${issue.path}: invalid material`
		case "InvalidMotion":
			return `${issue.path}: ${issue.reason}`
		case "UnknownHostScheme":
			return `${issue.surface}: unknown host scheme ${issue.hostScheme}`
		case "MissingControl":
			return `${issue.role}: missing control ${issue.control}`
		case "IncompatibleControl":
			return `${issue.role}: incompatible ${issue.reason} for ${issue.control}`
		case "InvalidTable":
			return `${issue.target}: ${issue.reason}`
		case "GraphError":
			return issue.reason
	}
}

/** Accumulated validation errors produced while linking or validating a style system. */
export class StyleValidationError extends Data.TaggedError("StyleValidationError")<{
	readonly issues: ReadonlyArray<StyleIssue>
}> {
	override get message() {
		return this.issues.map(formatStyleIssue).join("\n")
	}
}

export class StyleLookupError extends Data.TaggedError("StyleLookupError")<{
	readonly kind: "surface" | "target"
	readonly target: string
}> {
	override get message() {
		return this.kind === "surface" ? `Unknown surface ${this.target}` : `Unknown target ${this.target}`
	}
}

export class StyleContractError extends Data.TaggedError("StyleContractError")<{
	readonly target: string
	readonly reason: string
}> {
	override get message() {
		return `${this.target}: ${this.reason}`
	}
}

export class ArtifactDecodeError extends Data.TaggedError("ArtifactDecodeError")<{
	readonly reason: string
	readonly cause: unknown
}> {
	override get message() {
		return `Invalid Tessera style program: ${this.reason}`
	}
}

export class UnsupportedHostWritesError extends Data.TaggedError("UnsupportedHostWritesError")<{
	readonly findings: ReadonlyArray<HostFinding>
}> {
	override get message() {
		return this.findings
			.map((write) => {
				const path = [
					write.surface,
					write.target.kind,
					write.target.name,
					write.part ?? "root",
					write.index,
					write.field,
				]
					.filter((v) => v !== undefined)
					.join(".")
				return `${path}: ${write.reason ?? "unsupported"}`
			})
			.join("\n")
	}
}

export type StyleError =
	| StyleValidationError
	| StyleLookupError
	| StyleContractError
	| ArtifactDecodeError
	| UnsupportedHostWritesError
