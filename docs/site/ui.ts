/**
 * shadcn/ui × Tailwind v4 inspired documentation UI primitives.
 * Clean monochrome hairlines, underlined code tabs, line-numbered code blocks,
 * numbered guide steps, side-by-side Do/Don't comparisons, and crisp property tables.
 */
import { escapeHtml, highlight, type CodeLanguage } from "./highlight.ts"
import { cls, hazelStyles } from "./theme-data.ts"

export interface CodeTab {
	readonly label: string
	readonly lang: CodeLanguage
	readonly code: string
	readonly filename?: string
}

let tabGroupSeq = 0

const COPY_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`

const renderLines = (highlighted: string): string =>
	highlighted
		.split("\n")
		.map((line, idx) => `<span class="cl"><span class="cl-n" aria-hidden="true">${idx + 1}</span><span class="cl-t">${line || " "}</span></span>`)
		.join("")

export const codeBlock = (opts: {
	readonly code: string
	readonly lang: CodeLanguage
	readonly title?: string
	readonly lineNumbers?: boolean
}): string => {
	const trimmed = opts.code.replace(/^\n+|\n+$/g, "")
	const highlighted = highlight(trimmed, opts.lang)
	const encoded = Buffer.from(trimmed, "utf8").toString("base64")
	const showNums = opts.lineNumbers ?? opts.lang !== "sh"
	const body = showNums ? renderLines(highlighted) : highlighted
	const langLabel = opts.title ?? opts.lang
	return `<div class="code-shell">
	<div class="code-bar">
		<span class="code-filename">${escapeHtml(langLabel)}</span>
		<button type="button" class="copy-btn" data-copy-b64="${encoded}" aria-label="Copy code">${COPY_ICON}<span>Copy</span></button>
	</div>
	<pre class="code-pre${showNums ? " has-lines" : ""}"><code class="lang-${opts.lang}">${body}</code></pre>
</div>`
}

export const codeTabs = (tabs: readonly CodeTab[]): string => {
	if (tabs.length === 1 && tabs[0]) {
		return codeBlock({
			code: tabs[0].code,
			lang: tabs[0].lang,
			title: tabs[0].filename ?? tabs[0].label,
		})
	}
	const gid = `cg-${++tabGroupSeq}`
	const encodedTabs = tabs.map((t) => Buffer.from(t.code.replace(/^\n+|\n+$/g, ""), "utf8").toString("base64"))
	const buttons = tabs
		.map(
			(t, i) =>
				`<button type="button" class="code-tab" data-tab-group="${gid}" data-tab-idx="${i}" data-tab-b64="${encodedTabs[i]}" ${i === 0 ? 'data-active=""' : ""}>${escapeHtml(t.label)}</button>`,
		)
		.join("")

	const panels = tabs
		.map((t, i) => {
			const trimmed = t.code.replace(/^\n+|\n+$/g, "")
			const highlighted = highlight(trimmed, t.lang)
			const showNums = t.lang !== "sh"
			const body = showNums ? renderLines(highlighted) : highlighted
			return `<div class="code-panel" data-panel-group="${gid}" data-panel-idx="${i}" ${i === 0 ? "" : "hidden"}>
	<pre class="code-pre${showNums ? " has-lines" : ""}"><code class="lang-${t.lang}">${body}</code></pre>
</div>`
		})
		.join("")

	return `<div class="code-shell">
	<div class="code-bar">
		<div class="code-tabs" role="tablist">${buttons}</div>
		<button type="button" class="copy-btn" data-copy-for="${gid}" data-copy-b64="${encodedTabs[0] ?? ""}" aria-label="Copy code">${COPY_ICON}<span>Copy</span></button>
	</div>
	${panels}
</div>`
}

/**
 * shadcn-style component showcase: crisp bordered preview canvas paired with
 * underlined TypeScript / SwiftUI / CSS code tabs directly below a 1px hairline.
 */
export const demoCard = (opts: {
	readonly title?: string
	readonly subtitle?: string
	readonly badge?: string
	readonly preview: string
	readonly tabs: readonly CodeTab[]
	readonly stageClass?: string
	readonly centered?: boolean
}): string => {
	const header =
		opts.title || opts.badge
			? `<div class="showcase-header">
			<div class="showcase-meta">
				${opts.title ? `<span class="showcase-title">${escapeHtml(opts.title)}</span>` : ""}
				${opts.subtitle ? `<span class="showcase-sub">${escapeHtml(opts.subtitle)}</span>` : ""}
			</div>
			${opts.badge ? `<span class="mono-pill">${escapeHtml(opts.badge)}</span>` : ""}
		</div>`
			: ""

	return `<div class="showcase">
	${header}
	<div class="showcase-stage${opts.centered ? " is-centered" : ""} ${opts.stageClass ?? ""}">${opts.preview}</div>
	<div class="showcase-code">${codeTabs(opts.tabs)}</div>
</div>`
}

export const section = (id: string, title: string, lead?: string, body = ""): string =>
	`<section class="doc-section" id="${escapeHtml(id)}">
	<h2 class="doc-h2"><a class="anchor" href="#${escapeHtml(id)}" aria-hidden="true">#</a>${escapeHtml(title)}</h2>
	${lead ? `<p class="doc-lead">${lead}</p>` : ""}
	${body}
</section>`

const formatCell = (cell: string): string =>
	cell.replace(/`([^`]+)`/g, (_, code: string) => `<code class="ic">${escapeHtml(code)}</code>`)

export const apiTable = (headers: readonly string[], rows: readonly (readonly string[])[]): string => {
	const ths = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")
	const trs = rows
		.map((r) => `<tr>${r.map((cell) => `<td>${formatCell(cell)}</td>`).join("")}</tr>`)
		.join("")
	return `<div class="table-wrap"><table class="doc-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
}

export const callout = (
	tone: "accent" | "info" | "success" | "warning",
	title: string,
	body: string,
): string => `<aside class="doc-callout tone-${tone}">
	<div class="callout-title">${escapeHtml(title)}</div>
	<div class="callout-body">${body}</div>
</aside>`

export const inlineCode = (text: string): string => `<code class="ic">${escapeHtml(text)}</code>`

export const linkCard = (href: string, title: string, desc: string, eyebrow?: string): string =>
	`<a class="link-card" href="${escapeHtml(href)}">
	${eyebrow ? `<span class="link-card-eyebrow">${escapeHtml(eyebrow)}</span>` : ""}
	<span class="link-card-title">${escapeHtml(title)}<span class="link-card-arrow" aria-hidden="true">→</span></span>
	<span class="link-card-desc">${escapeHtml(desc)}</span>
</a>`

/** shadcn-style vertical numbered steps list. */
export const steps = (items: readonly { readonly title: string; readonly body: string }[]): string =>
	`<ol class="doc-steps">${items
		.map(
			(it, i) => `<li class="doc-step">
		<span class="doc-step-num" aria-hidden="true">${i + 1}</span>
		<div class="doc-step-content">
			<h3 class="doc-step-title">${escapeHtml(it.title)}</h3>
			${it.body}
		</div>
	</li>`,
		)
		.join("")}</ol>`

/** Tailwind-style side-by-side Allowed vs Rejected comparison. */
export const compareCards = (opts: {
	readonly goodTitle: string
	readonly goodCode: string
	readonly badTitle: string
	readonly badCode: string
}): string => `<div class="two-col compare-grid">
	<div class="compare-card is-good">
		<div class="compare-bar"><span class="compare-dot"></span>${escapeHtml(opts.goodTitle)}</div>
		<pre class="code-pre"><code>${highlight(opts.goodCode.replace(/^\n+|\n+$/g, ""), "ts")}</code></pre>
	</div>
	<div class="compare-card is-bad">
		<div class="compare-bar"><span class="compare-dot"></span>${escapeHtml(opts.badTitle)}</div>
		<pre class="code-pre"><code>${highlight(opts.badCode.replace(/^\n+|\n+$/g, ""), "ts")}</code></pre>
	</div>
</div>`

export const badgePill = (label: string, tone: "neutral" | "accent" | "success" | "info" = "neutral"): string =>
	`<span data-ts="box" class="${cls(hazelStyles.badge({ tone, size: "small" }))}">${escapeHtml(label)}</span>`
