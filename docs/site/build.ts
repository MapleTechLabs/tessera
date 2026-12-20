/**
 * Builds the interactive Tessera UI Design System Showcase: one self-contained HTML page
 * rendering live themes (`createTheme`), scoped density/dark modes, and every Tessera UI
 * style & control compiled through `@mapletechlabs/tessera/css`.
 *
 *   bun run docs            # writes docs/site/out/index.html
 */
import { Effect } from "effect"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { generateCss } from "../../scripts/css.ts"
import { compileDynamicInline, compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"
import { alpha } from "../../src/style/index.ts"
import {
	ui,
	uiStyles,
	uiThemes,
	uiTokens,
} from "../../packages/tessera-ui/src/style/default/index.ts"

const here = import.meta.dir
const root = join(here, "../..")
const out = join(here, "out")
mkdirSync(out, { recursive: true })

const brandPresets = [
	{
		key: "blue",
		label: "Blue",
		swatch: "#2563EB",
		radiusLabel: "normal",
		theme: null,
	},
	{
		key: "rose",
		label: "Rose",
		swatch: "#E11D48",
		radiusLabel: "round",
		theme: ui.createTheme({
			name: "rose",
			color: {
				primary: "#E11D48",
				"primary-subtle": alpha("#E11D48", 0.15),
				"primary-subtle-fg": { light: "#BE123C", dark: "#FDA4AF" },
				"accent-fg": { light: "#BE123C", dark: "#FDA4AF" },
				ring: { light: "#E11D48", dark: "#FB7185" },
				"focus-ring": { light: "#E11D48", dark: "#FB7185" },
			},
			radius: { sm: 6, md: 9, lg: 12, xl: 18 },
		}),
	},
	{
		key: "emerald",
		label: "Emerald",
		swatch: "#059669",
		radiusLabel: "normal",
		theme: ui.createTheme({
			name: "emerald",
			color: {
				primary: "#059669",
				"primary-subtle": alpha("#059669", 0.15),
				"primary-subtle-fg": { light: "#047857", dark: "#6EE7B7" },
				"accent-fg": { light: "#047857", dark: "#6EE7B7" },
				ring: { light: "#059669", dark: "#34D399" },
				"focus-ring": { light: "#059669", dark: "#34D399" },
			},
		}),
	},
	{
		key: "amber",
		label: "Amber",
		swatch: "#D97706",
		radiusLabel: "tight",
		theme: ui.createTheme({
			name: "amber",
			color: {
				primary: "#D97706",
				"primary-subtle": alpha("#D97706", 0.15),
				"primary-subtle-fg": { light: "#B45309", dark: "#FCD34D" },
				"accent-fg": { light: "#B45309", dark: "#FCD34D" },
				ring: { light: "#D97706", dark: "#FBBF24" },
				"focus-ring": { light: "#D97706", dark: "#FBBF24" },
			},
			radius: { sm: 2, md: 3, lg: 4, xl: 6 },
		}),
	},
	{
		key: "indigo",
		label: "Indigo",
		swatch: "#4F46E5",
		radiusLabel: "full",
		theme: ui.createTheme({
			name: "indigo",
			color: {
				primary: "#4F46E5",
				"primary-subtle": alpha("#4F46E5", 0.15),
				"primary-subtle-fg": { light: "#4338CA", dark: "#A5B4FC" },
				"accent-fg": { light: "#4338CA", dark: "#A5B4FC" },
				ring: { light: "#4F46E5", dark: "#818CF8" },
				"focus-ring": { light: "#4F46E5", dark: "#818CF8" },
			},
			radius: { sm: 8, md: 12, lg: 16, xl: 24 },
		}),
	},
] as const

const allThemes = [
	uiThemes.dense,
	uiThemes.dark,
	uiThemes.light,
	...brandPresets.flatMap((p) => (p.theme ? [p.theme] : [])),
]

const css = Effect.runSync(
	generateCss({
		tokens: uiTokens,
		themes: allThemes,
		styles: [uiStyles],
		layers: true,
	}),
)

const data = getTokenData(uiTokens)
const cls = (s: Parameters<typeof compileStyleAtoms>[0]) =>
	compileStyleAtoms(s, data.regularBreakpoint)
		.map((a) => a.className)
		.join(" ")
const dynAttrs = (s: Parameters<typeof compileStyleAtoms>[0]) => {
	const patch = s.dynamic ? compileDynamicInline(s.dynamic) : { classes: [], vars: {} }
	const staticCls = cls(s)
	const classes = [staticCls, ...patch.classes].filter(Boolean).join(" ")
	const vars = Object.entries(patch.vars)
		.map(([k, v]) => `${k}:${v}`)
		.join(";")
	return `class="${classes}" style="${vars}"`
}

const tones = ["neutral", "accent", "success", "warning", "danger", "info"] as const
const buttonVariantNames = [
	"primary",
	"secondary",
	"outline",
	"ghost",
	"quiet",
	"dashed",
	"warning",
	"danger",
	"chip",
	"filter",
	"tag",
] as const
const buttonSizeNames = ["xsmall", "toolbar", "small", "regular", "large"] as const

const buttonVariantsHtml = buttonVariantNames
	.map(
		(v) =>
			`<button type="button" data-ts="pressable" ${v === "chip" || v === "filter" ? 'data-selected=""' : ""} class="${cls(uiStyles.button({ variant: v }))}">${v}</button>`,
	)
	.join("\n")

const buttonSizesHtml = buttonSizeNames
	.map(
		(size) =>
			`<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size }))}">${size}</button>`,
	)
	.join("\n")

const badgesSolidHtml = tones
	.map(
		(tone) =>
			`<span data-ts="box" class="${cls(uiStyles.badge({ tone, pill: true }))}">${tone}</span>`,
	)
	.join("\n")

const badgesOutlineHtml = tones
	.map(
		(tone) =>
			`<span data-ts="box" class="${cls(uiStyles.badge({ tone, appearance: "outline" }))}">${tone}</span>`,
	)
	.join("\n")

const bannersHtml = (["accent", "success", "warning", "danger"] as const)
	.map((tone) => {
		const copy = {
			accent: ["Scoped themes active", "Every token swaps cleanly across Web CSS variables and SwiftUI Environment."],
			success: ["All 139 TS + 7 SwiftUI checks passed", "Zero-specificity atomic CSS and native SwiftUI stay in lockstep."],
			warning: ["Dense mode preview", "Nesting a dense sub-theme scales spacing and motion without touching global state."],
			danger: ["Destructive actions", "Danger ink and subtle washes automatically adapt in light and dark schemes."],
		}[tone]
		return `<div data-ts="box" class="${cls(uiStyles.banner({ tone }))}">
			<div data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}" style="flex:1">
				<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">${copy[0]}</span>
				<span data-ts="text" class="${cls(uiStyles.text({ role: "caption" }))}" style="opacity:0.86">${copy[1]}</span>
			</div>
		</div>`
	})
	.join("\n")

const brandButtonsHtml = brandPresets
	.map(
		(p, i) => `<button type="button" data-ts="pressable" data-brand-btn="${p.theme ? p.theme.id : ""}" ${i === 0 ? 'data-selected=""' : ""} class="${cls(uiStyles.button({ variant: "chip", size: "small" }))}">
			<span class="dot" style="background:${p.swatch}"></span>
			<span>${p.label}</span>
			<span style="opacity:0.65;font-size:11px">(${p.radiusLabel})</span>
		</button>`,
	)
	.join("\n")

const choiceOptions = [
	{ id: "portable", title: "5-Primitive Portable Layer", desc: "Styled box, text, pressable, image & input across Web + SwiftUI." },
	{ id: "apple", title: "Native SwiftUI Host Mapping", desc: "Swap Toggle, Menu, Sheet & DatePicker to real Apple controls via Layer." },
	{ id: "hybrid", title: "Hybrid Screen Composition", desc: "Mix custom host primitives and portable views in one Effect UI tree." },
]

const choiceGroupHtml = choiceOptions
	.map(
		(opt, idx) => `<button type="button" data-ts="pressable" data-ts-group="option" data-choice-option="${opt.id}" ${idx === 1 ? 'data-selected=""' : ""} class="${cls(uiStyles.choiceOption)}" style="width:100%;text-align:left">
			<span data-ts="box" class="${cls(uiStyles.choiceMark)}"></span>
			<span data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}">
				<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">${opt.title}</span>
				<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">${opt.desc}</span>
			</span>
		</button>`,
	)
	.join("\n")

const swatchesHtml = Object.keys(data.color)
	.map(
		(name) =>
			`<div class="swatch"><span class="chip" style="background:var(--ts-color-${name})"></span><code>${name}</code></div>`,
	)
	.join("\n")

const trackOffCls = cls(uiStyles.toggleTrack({ checked: false }))
const trackOnCls = cls(uiStyles.toggleTrack({ checked: true }))
const notices = readFileSync(join(root, "NOTICE"), "utf8").replaceAll("&", "&amp;").replaceAll("<", "&lt;")

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tessera UI · Design System Showcase</title>
<style>${css}</style>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: var(--ts-font-sans);
    background: var(--ts-color-bg);
    color: var(--ts-color-fg);
    margin: 0;
    padding: 16px;
    transition: background-color 180ms ease, color 180ms ease;
    -webkit-font-smoothing: antialiased;
  }
  main, #density-scope {
    max-width: 1080px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border-radius: 14px;
    background: var(--ts-color-surface);
    border: 1px solid var(--ts-color-border);
  }
  .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; }
  .dot { width: 10px; height: 10px; border-radius: 9999px; display: inline-block; flex-shrink: 0; }
  .glass-stage {
    position: relative;
    padding: 28px 24px;
    border-radius: 14px;
    background:
      radial-gradient(circle at 18% 22%, rgba(105, 56, 239, 0.72), transparent 52%),
      radial-gradient(circle at 82% 28%, rgba(225, 29, 72, 0.62), transparent 48%),
      radial-gradient(circle at 52% 88%, rgba(14, 165, 233, 0.65), transparent 55%),
      linear-gradient(135deg, #18181b 0%, #27272a 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 240px;
  }
  .swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; }
  .swatch {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--ts-color-border);
    border-radius: 8px;
    background: var(--ts-color-bg);
  }
  .chip {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1px solid var(--ts-color-border);
    flex-shrink: 0;
  }
  code { font-family: var(--ts-font-mono); font-size: 11.5px; }
  input[type="range"] { accent-color: var(--ts-color-primary); width: 140px; }
</style>
</head>
<body>
<main id="canvas">
<div id="density-scope">
  <header class="toolbar">
    <div data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}">
      <div class="row" style="gap:8px">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "headline", strong: true }))}">Tessera UI</span>
        <span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", pill: true, size: "small" }))}">Tamagui × StyleX</span>
        <span data-ts="box" class="${cls(uiStyles.badge({ tone: "success", appearance: "outline", size: "small" }))}">Web + SwiftUI</span>
      </div>
      <span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">
        Compiled from uiTokens + uiStyles + createTheme() · Zero runtime style overhead
      </span>
    </div>
    <div class="row">
      <button type="button" id="scheme-btn" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Dark mode</button>
      <button type="button" id="dense-btn" data-ts="pressable" class="${cls(uiStyles.button({ variant: "secondary", size: "small" }))}">Dense: Off</button>
    </div>
  </header>

  <section class="toolbar" style="padding:10px 16px">
    <span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Live Brand Themes</span>
    <div class="row">${brandButtonsHtml}</div>
  </section>

  <section data-ts="box" class="${cls(uiStyles.card)}">
    <div class="row" style="justify-content:space-between">
      <div data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Buttons &amp; Variants</span>
        <span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">11 variants · 5 sizes · hover, press scale, selected, disabled &amp; focus rings</span>
      </div>
      <div class="row">
        <span data-ts="box" class="${cls(uiStyles.avatar({ size: "small" }))}">MK</span>
        <span data-ts="box" class="${cls(uiStyles.avatar({ size: "regular" }))}">UI</span>
        <span data-ts="box" class="${cls(uiStyles.avatar({ size: "medium", corners: "square" }))}">TS</span>
      </div>
    </div>
    <div class="row">${buttonVariantsHtml}</div>
    <div data-ts="box" class="${cls(uiStyles.divider)}"></div>
    <div class="row">
      ${buttonSizesHtml}
      <button type="button" data-ts="pressable" disabled class="${cls(uiStyles.button({ variant: "primary", size: "regular" }))}">disabled</button>
    </div>
  </section>

  <div class="two-col">
    <section data-ts="box" class="${cls(uiStyles.card)}">
      <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Interactive Controls</span>
      <div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Workspace URL</span>
        <input data-ts="input" class="${cls(uiStyles.input)}" value="app.example.com" placeholder="Search tokens…">
      </div>
      <div data-ts="box" class="${cls(uiStyles.divider)}"></div>
      <button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="true" class="${cls(uiStyles.toggleRow)}" style="width:100%">
        <span data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}" style="text-align:left">
          <span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Email notifications</span>
          <span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Styled portable switch (or SwiftUI.Toggle on iOS)</span>
        </span>
        <span data-ts="box" data-toggle-track="" class="${trackOnCls}"><span data-ts="box" class="${cls(uiStyles.toggleThumb)}"></span></span>
      </button>
      <button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="false" class="${cls(uiStyles.toggleRow)}" style="width:100%">
        <span data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}" style="text-align:left">
          <span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Reduced motion</span>
          <span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Click to toggle live state</span>
        </span>
        <span data-ts="box" data-toggle-track="" class="${trackOffCls}"><span data-ts="box" class="${cls(uiStyles.toggleThumb)}"></span></span>
      </button>
      <div data-ts="box" class="${cls(uiStyles.divider)}"></div>
      <div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
        <div class="row" style="justify-content:space-between">
          <span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Dynamic Progress (<span id="progress-label">72%</span>)</span>
          <input id="progress-slider" type="range" min="0" max="100" value="72">
        </div>
        <div data-ts="box" class="${cls(uiStyles.progressTrack)}">
          <div id="progress-fill" data-ts="box" ${dynAttrs(uiStyles.progressFill(72))}></div>
        </div>
      </div>
    </section>

    <section data-ts="box" class="${cls(uiStyles.card)}">
      <div class="row" style="justify-content:space-between">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">ChoiceGroup · Group States</span>
        <span data-ts="box" class="${cls(uiStyles.badge({ tone: "info", size: "small" }))}">group("option")</span>
      </div>
      <span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">
        Hover or click an option — parent hover/selected propagates to the radio dot with zero extra JS styles.
      </span>
      <div data-ts="box" class="${cls(uiStyles.stack({ density: "compact" }))}">
        ${choiceGroupHtml}
      </div>
      <div data-ts="box" class="${cls(uiStyles.divider)}"></div>
      <div class="row" id="tabs">
        <button type="button" data-ts="pressable" data-tab="" data-selected="" class="${cls(uiStyles.tab)}">Overview</button>
        <button type="button" data-ts="pressable" data-tab="" class="${cls(uiStyles.tab)}">Tokens</button>
        <button type="button" data-ts="pressable" data-tab="" class="${cls(uiStyles.tab)}">SwiftUI Host</button>
      </div>
    </section>
  </div>

  <div class="two-col">
    <section data-ts="box" class="${cls(uiStyles.card)}">
      <div class="row" style="justify-content:space-between">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Frosted Glass Material</span>
        <span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", size: "small" }))}">t.material.floating</span>
      </div>
      <div class="glass-stage">
        <div data-ts="box" class="${cls(uiStyles.menuPanel)}" style="width:260px">
          <span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}" style="padding:4px 10px">Channel Actions</span>
          <button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true }))}">
            <span>Pin to sidebar</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘P</span>
          </button>
          <button type="button" data-ts="pressable" data-selected="" class="${cls(uiStyles.listItem({ dense: true }))}">
            <span>Mark as unread</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘U</span>
          </button>
          <div data-ts="box" class="${cls(uiStyles.divider)}"></div>
          <button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true, destructive: true }))}">
            <span>Archive channel</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "danger" }))}">⌫</span>
          </button>
        </div>
      </div>
    </section>

    <section data-ts="box" class="${cls(uiStyles.card)}">
      <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Badges, Banners &amp; Dialog</span>
      <div class="row">${badgesSolidHtml}</div>
      <div class="row">${badgesOutlineHtml}</div>
      <div data-ts="box" class="${cls(uiStyles.stack({ density: "compact" }))}">${bannersHtml}</div>
    </section>
  </div>

  <section data-ts="box" class="${cls(uiStyles.card)}">
    <div class="row" style="justify-content:space-between">
      <span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Scoped Sub-Theme Comparison</span>
      <span data-ts="box" class="${cls(uiStyles.badge({ tone: "neutral", size: "small" }))}">.theme(uiThemes.dark) inside light page</span>
    </div>
    <div class="two-col">
      <div data-ts="box" data-ts-theme="${uiThemes.light.id}" class="${cls(uiStyles.card)}">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Pinned Light Subtree</span>
        <span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Always renders light surface tokens, even in Dark Mode.</span>
        <div class="row">
          <button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Deploy</button>
          <button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Inspect</button>
        </div>
      </div>
      <div data-ts="box" data-ts-theme="${uiThemes.dark.id}" class="${cls(uiStyles.card)}">
        <span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Pinned Dark Subtree</span>
        <span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Always renders dark surface tokens, even in Light Mode.</span>
        <div class="row">
          <button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Deploy</button>
          <button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Inspect</button>
        </div>
      </div>
    </div>
  </section>

  <details data-ts="box" class="${cls(uiStyles.card)}">
    <summary style="cursor:pointer;font-weight:600">All ${Object.keys(data.color).length} Semantic Color Tokens</summary>
    <div class="swatch-grid" style="margin-top:12px">${swatchesHtml}</div>
  </details>
  <pre hidden>${notices}</pre>
</div>
</main>
<script>
  const canvas = document.getElementById('canvas');
  const densityScope = document.getElementById('density-scope');
  const schemeBtn = document.getElementById('scheme-btn');
  const denseBtn = document.getElementById('dense-btn');
  let dense = false;
  let brandTheme = '';
  const applyThemes = () => {
    if (brandTheme) canvas.setAttribute('data-ts-theme', brandTheme);
    else canvas.removeAttribute('data-ts-theme');
    if (dense) densityScope.setAttribute('data-ts-theme', '${uiThemes.dense.id}');
    else densityScope.removeAttribute('data-ts-theme');
  };
  schemeBtn.addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark');
    schemeBtn.textContent = dark ? 'Light mode' : 'Dark mode';
  });
  denseBtn.addEventListener('click', () => {
    dense = !dense;
    denseBtn.textContent = dense ? 'Dense: On' : 'Dense: Off';
    if (dense) denseBtn.setAttribute('data-selected', '');
    else denseBtn.removeAttribute('data-selected');
    applyThemes();
  });
  document.querySelectorAll('[data-brand-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-brand-btn]').forEach((b) => b.removeAttribute('data-selected'));
      btn.setAttribute('data-selected', '');
      brandTheme = btn.getAttribute('data-brand-btn') || '';
      applyThemes();
    });
  });
  document.querySelectorAll('[data-toggle-row]').forEach((row) => {
    row.addEventListener('click', () => {
      const next = row.getAttribute('aria-pressed') !== 'true';
      row.setAttribute('aria-pressed', String(next));
      const track = row.querySelector('[data-toggle-track]');
      track.className = next ? '${trackOnCls}' : '${trackOffCls}';
    });
  });
  document.querySelectorAll('[data-choice-option]').forEach((opt) => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('[data-choice-option]').forEach((o) => o.removeAttribute('data-selected'));
      opt.setAttribute('data-selected', '');
    });
  });
  document.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('[data-tab]').forEach((t) => t.removeAttribute('data-selected'));
      tab.setAttribute('data-selected', '');
    });
  });
  const slider = document.getElementById('progress-slider');
  const fill = document.getElementById('progress-fill');
  const pctLabel = document.getElementById('progress-label');
  slider.addEventListener('input', () => {
    fill.style.setProperty('--ts-dyn-w', slider.value + '%');
    pctLabel.textContent = slider.value + '%';
  });
</script>
</body>
</html>
`
writeFileSync(join(out, "index.html"), page)
console.log(`Open ${join(out, "index.html")} (${Math.round(page.length / 1024)} KB)`)
