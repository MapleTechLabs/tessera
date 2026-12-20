/** The style reference's client: top bar, sidebar, hash routes, token pages and one page per recipe. */
import { Effect, Scope } from "effect"
import { recipes } from "../../packages/tessera-ui/src/style/recipes/index.ts"
import type { Recipe } from "../../packages/tessera-ui/src/style/schema.ts"
import { tokens } from "../../packages/tessera-ui/src/style/tokens.ts"
import { tags } from "../../packages/tessera-ui/src/vocabulary/spec.ts"
import { bindWebIcons, makeWebIcons } from "../../packages/tessera-ui/src/web/icons.ts"
import { tablerIcons } from "../../packages/tessera-ui/src/web/tabler.ts"
import { render, samples, snippet, type Props } from "./samples.ts"

Effect.runSync(Scope.provide(bindWebIcons(makeWebIcons(tablerIcons), document), Scope.makeUnsafe()))

const data = JSON.parse(document.getElementById("docs-data")!.textContent!) as {
	readonly descriptions: Readonly<Record<string, string>>
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

type Child = Node | string | null | undefined | false
const h = (tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement => {
	const node = document.createElement(tag)
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
	for (const child of children) {
		if (child === null || child === undefined || child === false) continue
		node.append(typeof child === "string" ? document.createTextNode(child) : child)
	}
	return node
}
const code = (body: string, className = "") => h("code", className ? { class: className } : {}, body)
const safe = (name: string) => name.replaceAll(".", "_")
const muted = (body: string) => h("span", { class: "muted" }, body)
const svg = (markup: string, className = "") => {
	const span = h("span", { class: `glyph ${className}`, "aria-hidden": "true" })
	span.innerHTML = markup
	return span
}

// ---------------------------------------------------------------------------
// Declarations: the "Styles" column
// ---------------------------------------------------------------------------

const value = (v: unknown): string => {
	if (v === null) return "none"
	if (typeof v !== "object") return String(v)
	if (Array.isArray(v)) return v.map(value).join(", ")
	const o = v as Record<string, any>
	if ("px" in o) return `${o.px}px`
	if ("pct" in o) return `${o.pct}%`
	if ("step" in o)
		return `${o.negate ? "−" : ""}${o.step}${o.lessBorder ? " − border" : ""}${o.offset ? ` + ${o.offset}px` : ""}`
	if ("ref" in o) return o.ref
	if ("literal" in o) return o.literal
	if ("host" in o) return `host(${o.host})`
	if ("alpha" in o) return `${value(o.alpha[0])} / ${o.alpha[1]}`
	if ("mix" in o) return `mix(${value(o.mix[0])} ${o.mix[1]}%, ${value(o.mix[2])})`
	if ("light" in o && "dark" in o) return `${value(o.light)} | dark ${value(o.dark)}`
	return JSON.stringify(v)
}

const layerKeys = new Set(["root", "parts", "states", "partStates", "regular", "compact"])
type Line = { readonly depth: number; readonly text: string; readonly kind: "decl" | "open" | "close" }

/** A recipe layer as indented CSS-like lines: root declarations, then parts, states and size classes. */
const lines = (layer: any, depth = 0): Line[] => {
	if (layer === undefined || layer === null) return []
	const out: Line[] = []
	const decls = (d: Record<string, unknown>, at: number) => {
		for (const [key, v] of Object.entries(d)) {
			if (key === "host") continue
			out.push({ depth: at, kind: "decl", text: `${key}: ${value(v)};` })
		}
	}
	if (!Object.keys(layer).some((key) => layerKeys.has(key))) {
		decls(layer, depth)
		return out
	}
	if (layer.root) decls(layer.root, depth)
	const block = (label: string, body: Line[]) => {
		if (body.length === 0) return
		out.push({ depth, kind: "open", text: `${label} {` }, ...body, { depth, kind: "close", text: "}" })
	}
	for (const [part, d] of Object.entries(layer.parts ?? {})) block(`::${part}`, lines(d, depth + 1))
	for (const [state, d] of Object.entries(layer.states ?? {})) block(`&:${state}`, lines(d, depth + 1))
	for (const [part, states] of Object.entries(layer.partStates ?? {}))
		for (const [state, d] of Object.entries(states as object)) block(`::${part}:${state}`, lines(d, depth + 1))
	if (layer.regular) block("@regular", lines(layer.regular, depth + 1))
	if (layer.compact) block("@compact", lines(layer.compact, depth + 1))
	return out
}

/** A layer's declarations, highlighted, one per line. */
const styles = (layer: unknown, empty = "—"): HTMLElement => {
	const all = lines(layer)
	if (all.length === 0) return muted(empty)
	return h(
		"div",
		{ class: "decls" },
		...all.map((line) => {
			const row = h("div", { class: `decl ${line.kind}`, style: `--depth:${line.depth}` })
			if (line.kind === "decl") {
				const at = line.text.indexOf(":")
				row.append(
					h("span", { class: "k" }, line.text.slice(0, at)),
					h("span", { class: "p" }, ": "),
					h("span", { class: "v" }, line.text.slice(at + 2, -1)),
					h("span", { class: "p" }, ";"),
				)
			} else row.textContent = line.text
			return row
		}),
	)
}

// ---------------------------------------------------------------------------
// Code blocks
// ---------------------------------------------------------------------------

/** Highlights builder chains: `h.button.variant("ghost").iconOnly()`. */
const highlight = (source: string): DocumentFragment => {
	const fragment = document.createDocumentFragment()
	const pattern = /("(?:[^"\\]|\\.)*")|(\.\w+)|(\b\d+(?:\.\d+)?\b|\btrue\b|\bfalse\b)|(\/\/.*)|([()[\]{},])/g
	let at = 0
	for (const match of source.matchAll(pattern)) {
		if (match.index! > at) fragment.append(source.slice(at, match.index))
		const kind = match[1] ? "s" : match[2] ? "m" : match[3] ? "n" : match[4] ? "c" : "p"
		fragment.append(h("span", { class: `t-${kind}` }, match[0]))
		at = match.index! + match[0].length
	}
	fragment.append(source.slice(at))
	return fragment
}

const copyGlyph =
	'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6.5" y="6.5" width="10" height="10" rx="2"/><path d="M13.5 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v7A1.5 1.5 0 0 0 5 13.5h1.5"/></svg>'
const tickGlyph = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 10.5 3.2 3L15 6.5"/></svg>'

const copyButton = (source: string) => {
	const button = h("button", { class: "copy", "aria-label": "Copy code", title: "Copy" }, svg(copyGlyph, "idle"), svg(tickGlyph, "done"))
	button.addEventListener("click", () => {
		void navigator.clipboard?.writeText(source)
		button.classList.add("copied")
		setTimeout(() => button.classList.remove("copied"), 1200)
	})
	return button
}

const codeBlock = (source: string, label = "view.ts") =>
	h(
		"div",
		{ class: "code" },
		h("div", { class: "code-bar" }, h("span", {}, label), copyButton(source)),
		h("pre", {}, h("code", {}, highlight(source))),
	)

// ---------------------------------------------------------------------------
// Examples: live specimens over a hatched panel, the snippet underneath
// ---------------------------------------------------------------------------

const specimen = (tag: string, changes: Props, label: string): HTMLElement => {
	let node: Node
	try {
		node = render(tag, changes)
	} catch (error) {
		node = h("span", { class: "error" }, String(error))
	}
	return h("figure", { class: "specimen" }, h("figcaption", {}, label), h("div", { class: "specimen-body", "data-ts-specimen": "" }, node))
}

const example = (tag: string, variants: ReadonlyArray<readonly [Props, string]>): HTMLElement => {
	const wide = samples[tag]?.wide === true
	return h(
		"div",
		{ class: "example" },
		h(
			"div",
			{ class: "stage" },
			h("div", { class: `stage-inner ${wide ? "column" : "row"}` }, ...variants.map(([changes, label]) => specimen(tag, changes, label))),
		),
		codeBlock(variants.map(([changes]) => snippet(tag, changes)).join("\n")),
	)
}

const call = (prop: string, v: unknown) => (v === true ? `.${prop}()` : `.${prop}(${JSON.stringify(v)})`)

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type AnyRecipe = Recipe<any, any, any, any> & { readonly target: { readonly kind: string; readonly name: string } }
const recipeList = (recipes as ReadonlyArray<AnyRecipe>).filter((recipe) => recipe.target.kind === "primitive")
const byName = new Map(recipeList.map((recipe) => [recipe.target.name, recipe]))

const foundations = [
	["colors", "Colors"],
	["palette", "Palette"],
	["typography", "Typography"],
	["spacing", "Spacing"],
	["radius", "Border radius"],
	["shadows", "Box shadow"],
	["motion", "Motion"],
] as const

const groupTitles: Record<string, string> = {
	layout: "Layout",
	content: "Content",
	controls: "Controls",
	structure: "Structure",
	collections: "Collections",
	overlays: "Overlays",
	chat: "Chat",
	internal: "Internal",
}
const groupOf = (name: string) => (tags as Record<string, { group: string }>)[name]?.group ?? "internal"

// ---------------------------------------------------------------------------
// Page parts
// ---------------------------------------------------------------------------

let toc: Array<[string, string, number]> = []
const routeHref = (id: string) => `#/${location.hash.replace(/^#\/?/, "").split("/")[0]}/${id}`

const pageHeader = (eyebrow: string, title: string, lead: Node | string) =>
	h(
		"header",
		{ class: "page-header" },
		h("p", { class: "eyebrow" }, eyebrow),
		h("h1", {}, title),
		typeof lead === "string" ? h("p", { class: "lead" }, lead) : lead,
	)

/** Inline `code` spans in recipe comments. */
const prose = (body: string, className = "lead"): HTMLElement =>
	h("p", { class: className }, ...body.split(/`([^`]+)`/).map((piece, at) => (at % 2 === 1 ? code(piece) : piece)))

const heading = (id: string, title: string, level: "h2" | "h3" = "h2") => {
	toc.push([id, title, level === "h2" ? 0 : 1])
	return h(level, { id }, h("a", { href: routeHref(id), class: "anchor", "aria-label": `Link to ${title}` }), title)
}

const table = (head: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<Node>>, className = "") =>
	h(
		"div",
		{ class: `table-wrap ${className}` },
		h(
			"table",
			{},
			h("thead", {}, h("tr", {}, ...head.map((cell) => h("th", {}, cell)))),
			h("tbody", {}, ...rows.map((row) => h("tr", {}, ...row.map((cell) => h("td", {}, cell))))),
		),
	)

/** Tailwind's quick reference: a capped table that expands. */
const quickReference = (rows: ReadonlyArray<ReadonlyArray<Node>>) => {
	const wrap = table(["Prop", "Styles"], rows, "quick")
	if (rows.length <= 8) return wrap
	wrap.classList.add("capped")
	const more = h("button", { class: "show-all" }, "Show all props")
	more.addEventListener("click", () => {
		const capped = wrap.classList.toggle("capped")
		more.textContent = capped ? "Show all props" : "Show fewer props"
	})
	return h("div", { class: "quick-outer" }, wrap, h("div", { class: "show-all-bar" }, more))
}

// ---------------------------------------------------------------------------
// Foundation pages
// ---------------------------------------------------------------------------

const colorFamilies = () => {
	const families = new Map<string, string[]>()
	const neutral = new Set(["bg", "fg", "surface", "wash", "border", "separator", "input", "overlay", "muted", "ring", "scrim"])
	for (const name of Object.keys(tokens.color)) {
		const head = name.split("-")[0]!
		const key = neutral.has(head) ? "neutral" : head
		families.set(key, [...(families.get(key) ?? []), name])
	}
	const sorted = [...families].sort(([a, x], [b, y]) => (a === "neutral" ? -1 : b === "neutral" ? 1 : y.length - x.length))
	// Families of one or two roles read better together than as their own sections.
	const big = sorted.filter(([, names]) => names.length > 2)
	const rest = sorted.filter(([, names]) => names.length <= 2).flatMap(([, names]) => names)
	return rest.length > 0 ? [...big, ["other", rest] as [string, string[]]] : big
}

const pages: Record<string, () => Node[]> = {
	colors: () => [
		pageHeader(
			"Foundations",
			"Colors",
			"Semantic colour roles. Recipes only reference these roles, and each one resolves separately for light and dark. Use the theme switch in the header to compare.",
		),
		...colorFamilies().map(([family, names]) =>
			h(
				"section",
				{},
				heading(`color-${family}`, family[0]!.toUpperCase() + family.slice(1)),
				h(
					"div",
					{ class: "swatches" },
					...names.map((name) =>
						h(
							"div",
							{ class: "swatch", title: value((tokens.color as Record<string, unknown>)[name]) },
							h("div", { class: "chip", style: `background: var(--ts-color-${safe(name)})` }),
							h("div", { class: "swatch-name" }, name),
							h("div", { class: "swatch-value" }, value((tokens.color as Record<string, unknown>)[name])),
						),
					),
				),
			),
		),
	],
	palette: () => {
		const scales = new Map<string, Array<[string, string]>>()
		for (const name of Object.keys(tokens.palette)) {
			const match = name.match(/^(.*?)-(\d+)$/)
			const [scale, step] = match ? [match[1]!, match[2]!] : ["base", name]
			scales.set(scale, [...(scales.get(scale) ?? []), [name, step]])
		}
		const steps = Math.max(...[...scales.values()].map((s) => s.length))
		return [
			pageHeader("Foundations", "Palette", "The raw palette. Only token definitions read these steps; recipes go through the semantic colours."),
			h(
				"div",
				{ class: "palette", style: `--steps:${steps}` },
				...[...scales].flatMap(([scale, entries]) => [
					h("div", { class: "palette-name" }, scale),
					...entries.map(([name, step]) =>
						h(
							"div",
							{ class: "palette-step", title: `${name}: ${value((tokens.palette as Record<string, unknown>)[name])}` },
							h("div", { class: "chip", style: `background: var(--ts-palette-${safe(name)})` }),
							h("div", { class: "swatch-value" }, step),
						),
					),
					...Array.from({ length: steps - entries.length }, () => h("div", {})),
				]),
			),
		]
	},
	typography: () => [
		pageHeader(
			"Foundations",
			"Typography",
			"Text roles with size, line height and tracking per size class. Regular applies from 768px; narrow the window to see compact.",
		),
		heading("roles", "Text roles"),
		h(
			"div",
			{ class: "type-list" },
			...Object.entries(tokens.text).map(([role, metrics]: [string, any]) =>
				h(
					"div",
					{ class: "type-row" },
					h(
						"div",
						{ class: "type-meta" },
						code(role, "accent"),
						h("span", {}, `${metrics.regular.size}px / ${metrics.regular.lineHeight}px`),
						h("span", { class: "muted" }, `compact ${metrics.compact.size} / ${metrics.compact.lineHeight}`),
					),
					h(
						"div",
						{
							class: "type-sample",
							style: `font-size: var(--ts-text-${role}-size); line-height: var(--ts-text-${role}-leading); letter-spacing: var(--ts-text-${role}-tracking, 0);${metrics.font === "mono" ? " font-family: var(--ts-font-mono);" : ""}${metrics.weight ? ` font-weight: ${metrics.weight};` : ""}${metrics.transform ? ` text-transform: ${metrics.transform};` : ""}`,
						},
						"The quick brown fox jumps over the lazy dog.",
					),
				),
			),
		),
		heading("weights", "Font weight"),
		h(
			"div",
			{ class: "type-list" },
			...Object.entries(tokens.font.weight).map(([name, weight]) =>
				h(
					"div",
					{ class: "type-row" },
					h("div", { class: "type-meta" }, code(name, "accent"), h("span", {}, String(weight))),
					h("div", { class: "type-sample", style: `font-weight: ${weight}; font-size: 24px; line-height: 32px; letter-spacing: -0.02em` }, "Sphinx of black quartz, judge my vow"),
				),
			),
		),
		heading("families", "Font family"),
		table(
			["Name", "Stack"],
			(["sans", "mono"] as const).map((name) => [code(name, "accent"), h("span", { class: "mono-sm", style: `font-family: var(--ts-font-${name})` }, tokens.font[name])]),
		),
	],
	spacing: () => [
		pageHeader("Foundations", "Spacing", "The space scale behind padding, margin, gap and sizes. Steps count quarter rems, like Tailwind's."),
		table(
			["Step", "Size", ""],
			Object.entries(tokens.space).map(([step, px]) => [
				code(step, "accent"),
				h("span", { class: "mono-sm muted" }, `${px}px`),
				h("div", { class: "bar", style: `width: var(--ts-space-${safe(step)})` }),
			]),
			"spacing",
		),
	],
	radius: () => [
		pageHeader("Foundations", "Border radius", "Corner radii. A recipe sets all four corners with radius, or each logical corner on its own."),
		h(
			"div",
			{ class: "tiles" },
			...Object.entries(tokens.radius).map(([name, px]) =>
				h(
					"figure",
					{ class: "tile" },
					h("div", { class: "tile-stage" }, h("div", { class: "radius-box", style: `border-radius: var(--ts-radius-${safe(name)})` })),
					h("figcaption", {}, code(name, "accent"), h("span", { class: "mono-sm muted" }, `${px}px`)),
				),
			),
		),
	],
	shadows: () => [
		pageHeader("Foundations", "Box shadow", "Structured, multi-layer shadows. Each has its own dark-scheme layers."),
		h(
			"div",
			{ class: "tiles" },
			...Object.keys(tokens.shadow).map((name) =>
				h(
					"figure",
					{ class: "tile" },
					h("div", { class: "tile-stage soft" }, h("div", { class: "shadow-box", style: `box-shadow: var(--ts-shadow-${safe(name)})` })),
					h("figcaption", {}, code(name, "accent")),
				),
			),
		),
	],
	motion: () => [
		pageHeader("Foundations", "Motion", "Durations, easing curves and named motions. Hover a row to play it."),
		heading("easing", "Easing"),
		table(
			["Name", "Curve", "Preview"],
			Object.entries(tokens.easing).map(([name, curve]) => [
				code(name, "accent"),
				h("span", { class: "mono-sm muted" }, `cubic-bezier(${(curve as ReadonlyArray<number>).join(", ")})`),
				h("div", { class: "track" }, h("div", { class: "dot", style: `transition-timing-function: var(--ts-ease-${safe(name)}); transition-duration: 800ms` })),
			]),
			"play",
		),
		heading("duration", "Duration"),
		table(
			["Name", "Time", "Preview"],
			Object.entries(tokens.duration).map(([name, ms]) => [
				code(name, "accent"),
				h("span", { class: "mono-sm muted" }, `${ms}ms`),
				h("div", { class: "track" }, h("div", { class: "dot", style: `transition-duration: var(--ts-duration-${safe(name)})` })),
			]),
			"play",
		),
		heading("motions", "Named motions"),
		table(
			["Name", "Keyframes", "Duration", "Easing"],
			Object.entries(tokens.motion).map(([name, motion]: [string, any]) => [
				code(name, "accent"),
				h("span", { class: "mono-sm" }, String(motion.keyframes ?? "—")),
				h("span", { class: "mono-sm muted" }, String(motion.duration ?? "—")),
				h("span", { class: "mono-sm muted" }, String(motion.easing ?? "—")),
			]),
		),
	],
}

// ---------------------------------------------------------------------------
// Recipe pages
// ---------------------------------------------------------------------------

const styleTable = (rows: ReadonlyArray<readonly [string, unknown]>) =>
	table(["Prop", "Styles"], rows.map(([label, layer]) => [code(label, "accent"), styles(layer)]))

const recipePage = (name: string): Node[] => {
	const recipe = byName.get(name)!
	const spec = (tags as Record<string, any>)[name] as
		| { content: string; props: Record<string, { kind: string; default?: string }>; events: Record<string, unknown> }
		| undefined
	const options = Object.entries((recipe.options ?? {}) as Record<string, { default?: string; values: Record<string, unknown> }>)
	const flags = Object.entries((recipe.flags ?? {}) as Record<string, unknown>)
	const states = Object.entries((recipe.states ?? {}) as Record<string, unknown>)
	const parts = Object.entries((recipe.parts ?? {}) as Record<string, unknown>)
	const compounds = (recipe.compounds ?? []) as ReadonlyArray<{ when: Record<string, unknown>; style: unknown }>
	const live = name in samples
	const body: Node[] = []

	const quick: Node[][] = []
	for (const [option, def] of options)
		for (const [v, layer] of Object.entries(def.values))
			quick.push([
				h("span", { class: "prop" }, code(call(option, v), "accent"), v === def.default ? h("span", { class: "default" }, "default") : null),
				styles(layer),
			])
	for (const [flag, layer] of flags) quick.push([code(call(flag, true), "accent"), styles(layer)])
	if (quick.length > 0) body.push(quickReference(quick))

	if (options.length + flags.length > 0 || live) body.push(heading("examples", "Examples"))
	if (samples[name]?.mock)
		body.push(
			h(
				"p",
				{ class: "note" },
				"Hazel draws this tag with its own renderer, so the shared web host has none. These previews build the recipe's parts by hand with sample content and style them with the generated CSS.",
			),
		)
	if (live && options.length === 0 && flags.length === 0) body.push(example(name, [[{}, "default"]]))

	for (const [option, def] of options) {
		body.push(
			heading(`option-${option}`, option[0]!.toUpperCase() + option.slice(1), "h3"),
			prose(`Choose one of ${Object.keys(def.values).length} values with \`.${option}(…)\`. The default is \`${def.default ?? "none"}\`.`, "section-lead"),
			live
				? example(name, Object.keys(def.values).map((v) => [{ [option]: v }, v] as const))
				: styleTable(Object.entries(def.values).map(([v, layer]) => [call(option, v), layer])),
		)
	}

	if (flags.length > 0) {
		body.push(
			heading("flags", "Flags", "h3"),
			prose("Boolean props that layer their styles over the options. Each is off unless the view sets it.", "section-lead"),
			live
				? example(name, [[{}, "default"], ...flags.map(([flag]) => [{ [flag]: true }, flag] as const)])
				: styleTable(flags.map(([flag, layer]) => [call(flag, true), layer])),
		)
	}

	if (states.length > 0) {
		const inert = ((recipe as any).inert ?? []) as string[]
		body.push(
			heading("states", "States"),
			prose(
				`Views set data states with flags. The host derives \`hover\`, \`pressed\` and \`focus\`.${inert.length ? ` While ${inert.map((s) => `\`${s}\``).join(" or ")}, interaction states stop applying.` : ""}`,
				"section-lead",
			),
		)
		const settable = states.filter(([state]) => spec?.props[state]?.kind === "flag")
		if (live && settable.length > 0) body.push(example(name, [[{}, "default"], ...settable.map(([state]) => [{ [state]: true }, state] as const)]))
		body.push(styleTable(states.map(([state, layer]) => [`:${state}`, layer])))
	}

	if (compounds.length > 0) {
		body.push(
			heading("compounds", "Compounds"),
			prose("Styles that apply only while several options and flags hold together.", "section-lead"),
			table(
				["When", "Styles"],
				compounds.map((compound) => [
					h("span", { class: "when" }, ...Object.entries(compound.when).map(([k, v]) => code(call(k, v), "accent"))),
					styles(compound.style),
				]),
			),
		)
	}

	body.push(heading("base", "Base styles"), prose("Applied to every instance before options, flags and states.", "section-lead"), h("div", { class: "panel" }, styles(recipe.base)))

	if (parts.length > 0) {
		body.push(
			heading("parts", "Parts"),
			prose("Named pieces inside the primitive that options and states style separately.", "section-lead"),
			table(
				["Part", "Kind", "Base styles"],
				parts.map(([part, kind]) => [
					code(`::${part}`, "accent"),
					h("span", { class: "kind" }, typeof kind === "string" ? kind : `${(kind as any).kind}${(kind as any).layer ? ` · ${(kind as any).layer}` : ""}`),
					styles((recipe.base as any)?.parts?.[part]),
				]),
			),
		)
	}

	if (spec) {
		body.push(
			heading("api", "API reference"),
			prose(`Props of \`h.${name}\` in the vocabulary.`, "section-lead"),
			table(
				["Prop", "Type", "Default"],
				Object.entries(spec.props).map(([prop, def]) => [
					code(prop, "accent"),
					h("span", { class: `kind kind-${def.kind}` }, def.kind),
					def.default ? code(JSON.stringify(def.default)) : muted("—"),
				]),
			),
		)
		const events = Object.keys(spec.events ?? {})
		if (events.length > 0) body.push(h("p", { class: "events" }, h("span", { class: "muted" }, "Events"), ...events.map((event) => code(`.on("${event}")`, "accent"))))
	}

	const description = data.descriptions[name]
	const header = pageHeader(groupTitles[groupOf(name)] ?? "Recipes", name, prose(description ?? `Styles for the \`${name}\` primitive.`))
	header.append(
		h(
			"div",
			{ class: "chips" },
			h("span", { class: "pill" }, `[data-ts="${name}"]`),
			h("span", { class: "pill" }, `${options.length} options`),
			h("span", { class: "pill" }, `${flags.length} flags`),
			h("span", { class: "pill" }, `${parts.length} parts`),
			!live ? h("span", { class: "pill warn" }, "No live preview") : null,
			samples[name]?.mock ? h("span", { class: "pill warn", title: "The shared web host has no renderer for this tag; the preview draws the recipe's parts with sample content." }, "Mock · app renderer") : null,
		),
	)
	return [header, ...body]
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

const home = (): Node[] => {
	const cards = recipeList
		.map((recipe) => recipe.target.name)
		.filter((name) => name in samples)
		.sort()
		.map((name) => {
			let node: Node
			try {
				node = render(name, {})
			} catch {
				node = muted(name)
			}
			return h(
				"a",
				{ class: "card", href: `#/${name}` },
				h("div", { class: `card-stage ${samples[name]!.wide ? "wide" : ""}`, inert: "" }, h("div", { class: "card-inner", "data-ts-specimen": "" }, node)),
				h("div", { class: "card-label" }, h("strong", {}, name), h("span", {}, groupTitles[groupOf(name)] ?? "")),
			)
		})
	return [
		h(
			"header",
			{ class: "hero" },
			h("p", { class: "eyebrow" }, "Tessera · Hazel design pack"),
			h("h1", {}, "Style reference"),
			h(
				"p",
				{ class: "lead" },
				"Every token, option, flag, state and part in the design system. Each preview is drawn by the real web renderers with the generated CSS, so it matches what ships.",
			),
			h(
				"div",
				{ class: "stats" },
				...[
					[String(recipeList.length), "recipes"],
					[String(Object.keys(tokens.color).length), "colour roles"],
					[String(Object.keys(tokens.text).length), "text roles"],
					[String(Object.keys(tokens.motion).length), "motions"],
				].map(([n, label]) => h("div", { class: "stat" }, h("strong", {}, n!), h("span", {}, label!))),
			),
		),
		h("h2", { class: "home-title" }, "Foundations"),
		h(
			"div",
			{ class: "foundation-cards" },
			...foundations.map(([route, label]) =>
				h("a", { class: "foundation-card", href: `#/${route}` }, h("div", { class: `foundation-art art-${route}` }, ...foundationArt(route)), h("strong", {}, label)),
			),
		),
		h("h2", { class: "home-title" }, "Components"),
		h("div", { class: "cards" }, ...cards),
	]
}

/** Small token-driven illustrations for the foundation cards. */
const foundationArt = (route: string): Node[] => {
	switch (route) {
		case "colors":
			return ["primary", "success", "warning", "danger", "info"].map((c) => h("i", { style: `background: var(--ts-color-${c}, var(--d-accent))` }))
		case "palette":
			return Object.keys(tokens.palette)
				.filter((n) => /-(500|600)$/.test(n))
				.slice(0, 6)
				.map((n) => h("i", { style: `background: var(--ts-palette-${safe(n)})` }))
		case "typography":
			return [h("b", {}, "Aa")]
		case "spacing":
			return ["2", "4", "6", "8"].map((s) => h("i", { class: "space", style: `width: calc(var(--ts-space-${s}) * 1.5)` }))
		case "radius":
			return ["none", "md", "xl", "full"].map((r) => h("i", { class: "corner", style: `border-radius: var(--ts-radius-${r})` }))
		case "shadows":
			return [h("i", { class: "lift", style: "box-shadow: var(--ts-shadow-lg)" })]
		default:
			return [h("i", { class: "pulse" })]
	}
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

const search = h("input", { type: "search", placeholder: "Search", class: "search", "aria-label": "Search the reference" }) as HTMLInputElement
const searchGlyph =
	'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.3 3.3" stroke-linecap="round"/></svg>'

const sidebar = (): HTMLElement => {
	const nav = h("nav", { class: "nav" })
	const link = (route: string, label: string) => h("li", { "data-name": label.toLowerCase() }, h("a", { href: `#/${route}`, "data-route": route }, label))
	const section = (title: string, items: HTMLElement[]) => h("div", { class: "nav-section" }, h("p", { class: "nav-group" }, title), h("ul", {}, ...items))
	nav.append(section("Foundations", foundations.map(([route, label]) => link(route, label))))
	for (const group of Object.keys(groupTitles)) {
		const names = recipeList.map((recipe) => recipe.target.name).filter((name) => groupOf(name) === group).sort()
		if (names.length > 0) nav.append(section(groupTitles[group]!, names.map((name) => link(name, name))))
	}
	search.addEventListener("input", () => {
		const query = search.value.trim().toLowerCase()
		for (const item of nav.querySelectorAll<HTMLElement>("li")) item.hidden = query !== "" && !item.dataset.name!.includes(query)
		for (const block of nav.querySelectorAll<HTMLElement>(".nav-section")) block.hidden = block.querySelector("li:not([hidden])") === null
	})
	search.addEventListener("keydown", (event) => {
		if (event.key !== "Enter") return
		const first = nav.querySelector<HTMLAnchorElement>("li:not([hidden]) a")
		if (first) {
			location.hash = first.getAttribute("href")!
			search.blur()
		}
	})
	const field = h("label", { class: "search-field" }, svg(searchGlyph, "search-icon"), search, h("kbd", {}, "⌘K"))
	return h("aside", { class: "sidebar" }, field, nav)
}

const themeButton = () => {
	const button = h("button", { class: "theme", "aria-label": "Toggle dark mode", title: "Toggle dark mode" })
	button.append(
		svg(
			'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="3.25"/><path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.06 1.06M14.24 14.24l1.06 1.06M4.7 15.3l1.06-1.06M14.24 5.76l1.06-1.06" stroke-linecap="round"/></svg>',
			"sun",
		),
		svg('<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M16 12.2A6.5 6.5 0 0 1 7.8 4a6.5 6.5 0 1 0 8.2 8.2Z" stroke-linejoin="round"/></svg>', "moon"),
	)
	button.addEventListener("click", () => {
		const on = document.documentElement.classList.toggle("dark")
		localStorage.setItem("tessera-docs-dark", on ? "1" : "0")
	})
	return button
}

const topbar = () =>
	h(
		"header",
		{ class: "topbar" },
		h("a", { href: "#/", class: "brand" }, h("span", { class: "logo" }, h("i"), h("i"), h("i"), h("i")), h("span", {}, "Tessera"), h("span", { class: "version" }, "v0.4")),
		h(
			"nav",
			{ class: "top-links" },
			h("a", { href: "#/", "data-top": "" }, "Overview"),
			h("a", { href: "#/colors", "data-top": "foundations" }, "Foundations"),
			h("a", { href: "#/button", "data-top": "components" }, "Components"),
			h("span", { class: "top-sep" }),
			themeButton(),
		),
	)

const pager = (route: string) => {
	const order = [...document.querySelectorAll<HTMLAnchorElement>(".nav a")].map((a) => [a.dataset.route!, a.textContent!] as const)
	const at = order.findIndex(([r]) => r === route)
	if (at < 0) return null
	const prev = order[at - 1]
	const next = order[at + 1]
	return h(
		"nav",
		{ class: "pager" },
		prev ? h("a", { href: `#/${prev[0]}`, class: "prev" }, h("span", {}, "← Previous"), h("strong", {}, prev[1])) : h("span", {}),
		next ? h("a", { href: `#/${next[0]}`, class: "next" }, h("span", {}, "Next →"), h("strong", {}, next[1])) : h("span", {}),
	)
}

const tocPanel = () =>
	h(
		"aside",
		{ class: "toc" },
		toc.length > 0 ? h("p", { class: "toc-title" }, "On this page") : null,
		h("ul", {}, ...toc.map(([id, title, depth]) => h("li", { class: depth ? "sub" : "" }, h("a", { href: routeHref(id), "data-id": id }, title)))),
	)

const app = document.getElementById("app")!
const main = h("main", { class: "content" })
const tocSlot = h("div", { class: "toc-slot" })
app.append(topbar(), h("div", { class: "layout" }, sidebar(), main, tocSlot))
if (localStorage.getItem("tessera-docs-dark") === "1") document.documentElement.classList.add("dark")

document.addEventListener("keydown", (event) => {
	if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
		event.preventDefault()
		search.focus()
		search.select()
	}
})

let observer: IntersectionObserver | undefined
let current: string | undefined
const show = () => {
	const [route = "", anchor] = location.hash.replace(/^#\/?/, "").split("/")
	if (route !== current) {
		current = route
		toc = []
		const known = route === "" || route in pages || byName.has(route)
		const content = !known || route === "" ? home() : (pages[route]?.() ?? recipePage(route))
		main.replaceChildren(h("article", { class: `page ${!known || route === "" ? "home" : ""}` }, ...content, known && route !== "" ? pager(route) : null))
		tocSlot.replaceChildren(!known || route === "" ? h("span") : tocPanel())
		for (const a of document.querySelectorAll<HTMLAnchorElement>(".nav a")) a.toggleAttribute("aria-current", a.dataset.route === route)
		const section = route === "" ? "" : route in pages ? "foundations" : "components"
		for (const a of document.querySelectorAll<HTMLAnchorElement>("[data-top]")) a.toggleAttribute("aria-current", a.dataset.top === section)
		document.querySelector(".nav a[aria-current]")?.scrollIntoView({ block: "nearest" })
		document.title = route === "" ? "Tessera · Style reference" : `${document.querySelector(".page h1")?.textContent} · Tessera`
		observer?.disconnect()
		observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue
					for (const a of tocSlot.querySelectorAll<HTMLAnchorElement>("a")) a.classList.toggle("active", a.dataset.id === entry.target.id)
				}
			},
			{ rootMargin: "-80px 0px -70% 0px" },
		)
		for (const [id] of toc) {
			const target = document.getElementById(id)
			if (target) observer.observe(target)
		}
		if (!anchor) window.scrollTo(0, 0)
	}
	if (anchor) document.getElementById(anchor)?.scrollIntoView()
}
window.addEventListener("hashchange", show)
show()
