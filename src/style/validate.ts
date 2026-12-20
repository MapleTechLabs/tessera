import type { StyleIssue } from "./errors.ts"
import { normalizeShadowToken, targetKey, type CompiledRecipe } from "./normalize.ts"
import type { CanonicalDeclarations, ColorValue, Tokens } from "./schema.ts"

// JSON turns non-finite numbers into null (a clear). Check before any host serializes them.
export function validateNumbers(value: unknown, path: string, issues: StyleIssue[]): void {
	if (typeof value === "number" && !Number.isFinite(value)) {
		issues.push({ _tag: "InvalidNumber", path, reason: "expected a finite number" })
		return
	}
	if (value && typeof value === "object") {
		for (const [k, v] of Object.entries(value)) validateNumbers(v, path + "." + k, issues)
	}
}

function integer(n: number, path: string, issues: StyleIssue[], min = Number.MIN_SAFE_INTEGER) {
	if (!Number.isSafeInteger(n) || n < min) {
		issues.push({
			_tag: "InvalidNumber",
			path,
			reason: "expected a safe integer" + (min === 1 ? " greater than zero" : ""),
		})
	}
}

/** Check the effective graph, accumulating every issue instead of aborting on the first. */
export function validateTokens(tokens: Tokens, scope: string, issues: StyleIssue[]) {
	let path = scope
	validateNumbers(tokens, scope, issues)
	for (const [key, n] of Object.entries(tokens.font.weight))
		integer(n, scope + ".font.weight." + key, issues)
	for (const [key, role] of Object.entries(tokens.text)) {
		path = scope + ".text." + key
		if (typeof role.weight === "string") requireKey(tokens.font.weight, role.weight, "weight")
		if (typeof role.weight === "number") integer(role.weight, path + ".weight", issues)
	}
	function requireKey(table: object | undefined, name: string, group: string): boolean {
		if (!table || !Object.hasOwn(table, name)) {
			issues.push({ _tag: "UnknownToken", path, group, token: name })
			return false
		}
		return true
	}
	const visiting = new Set<string>(),
		resolved = new Set<string>()
	function paint(value: ColorValue<string, string>, mode: "light" | "dark") {
		if (typeof value === "string" || "ref" in value) {
			const key = typeof value === "string" ? value : value.ref
			if (value === "transparent") return
			if (key.startsWith("palette.")) {
				requireKey(tokens.palette, key.slice(8), "palette")
				return
			}
			if (!requireKey(tokens.color, key, "color")) return
			const id = mode + "." + key
			if (resolved.has(id)) return
			if (visiting.has(id)) {
				issues.push({ _tag: "CircularColor", path, id })
				return
			}
			visiting.add(id)
			paint(tokens.color[key]![mode], mode)
			visiting.delete(id)
			resolved.add(id)
		} else if ("host" in value) requireKey(tokens.hostColor, value.host, "hostColor")
		else if ("light" in value) paint(value[mode], mode)
		else if ("mix" in value) {
			paint(value.mix[0], mode)
			paint(value.mix[2], mode)
		} else if ("alpha" in value) paint(value.alpha[0], mode)
		else if (!("literal" in value)) issues.push({ _tag: "InvalidColor", path })
	}
	function color(v: ColorValue<string, string> | null | undefined) {
		if (v != null) {
			paint(v, "light")
			paint(v, "dark")
		}
	}
	for (const [name, v] of Object.entries(tokens.hostColor ?? {})) {
		path = scope + ".hostColor." + name
		color(v.fallback)
	}
	for (const name of Object.keys(tokens.color)) {
		path = scope + ".color." + name
		color({ ref: name })
	}
	for (const [name, v] of Object.entries(tokens.material ?? {})) {
		path = scope + ".material." + name
		if (v.kind !== "glass" || !["regular", "clear"].includes(v.variant) || v.fallback == null) {
			issues.push({ _tag: "InvalidMaterial", path })
			continue
		}
		color(v.fallback)
	}
	for (const [name, v] of Object.entries(tokens.shadow)) {
		path = scope + ".shadow." + name
		const pair = normalizeShadowToken(v)
		for (const mode of ["light", "dark"] as const)
			for (const layer of pair[mode]) paint(layer.color, mode)
	}
	function dimension(v: unknown) {
		if (v && typeof v === "object" && "kind" in v) {
			if (v.kind === "step" && "step" in v) requireKey(tokens.space, String(v.step), "space")
			if (v.kind === "token" && "token" in v) requireKey(tokens.radius, String(v.token), "radius")
		}
	}
	function check(d: CanonicalDeclarations) {
		validateNumbers(d, path, issues)
		if (typeof d.weight === "number") integer(d.weight, path + ".weight", issues)
		if (d.lineClamp != null) integer(d.lineClamp, path + ".lineClamp", issues, 1)
		if (d.columns?.kind === "fixed") integer(d.columns.count, path + ".columns.count", issues, 1)
		for (const v of Object.values(d)) dimension(v)
		if (d.columns?.kind === "adaptive") dimension(d.columns.minWidth)
		for (const v of Object.values(d.pin ?? {})) dimension(v)
		for (const field of [
			"background",
			"backgroundOverlay",
			"color",
			"borderColor",
			"divideColor",
			"ruleBottom",
			"ruleTop",
			"ruleStart",
			"caretColor",
			"placeholderColor",
			"selectionBackground",
			"selectionColor",
		] as const)
			color(d[field])
		color(d.ring?.color)
		color(d.focusRing?.color)
		for (const stop of d.backgroundGradient?.stops ?? []) color(stop.color)
		if (typeof d.shadow === "string") requireKey(tokens.shadow, d.shadow, "shadow")
		else for (const layer of d.shadow ?? []) color(layer.color)
		if (d.material != null) requireKey(tokens.material, d.material, "material")
		if (d.text != null) requireKey(tokens.text, d.text, "text")
		if (typeof d.weight === "string") requireKey(tokens.font.weight, d.weight, "weight")
		if (d.transition != null) requireKey(tokens.duration, d.transition, "duration")
		if (d.transitionEase != null) requireKey(tokens.easing, d.transitionEase, "easing")
	}
	return (sheet: CompiledRecipe) => {
		sheet.layers.forEach(({ part, declarations }, index) => {
			path = scope + " " + targetKey(sheet.target) + "." + (part ?? "root") + "[" + index + "]"
			check(declarations)
		})
	}
}

export function validateControl(
	role: CompiledRecipe,
	control: CompiledRecipe | undefined,
	issues: StyleIssue[],
) {
	const name = targetKey(role.target)
	if (!control) {
		issues.push({
			_tag: "MissingControl",
			role: name,
			control: String(role.recipe.control ?? ""),
		})
		return
	}
	const controlName = targetKey(control.target)
	const mismatch = (reason: string) => {
		issues.push({ _tag: "IncompatibleControl", role: name, control: controlName, reason })
	}
	for (const [key, part] of Object.entries(role.parts)) {
		const current = control.parts[key]
		if (current?.kind !== part.kind || current.in !== part.in || current.layer !== part.layer)
			mismatch("part " + key)
	}
	for (const [key, spec] of Object.entries(role.recipe.options)) {
		const current = control.recipe.options[key]
		if (
			current?.default !== spec.default ||
			Object.keys(spec.values).some((v) => !Object.hasOwn(current.values, v))
		)
			mismatch("option " + key)
	}
	for (const key of Object.keys(role.recipe.flags ?? {}))
		if (!Object.hasOwn(control.recipe.flags ?? {}, key)) mismatch("flag " + key)
	if (role.inert.length !== control.inert.length || role.inert.some((s) => !control.inert.includes(s)))
		mismatch("inert states")
}
