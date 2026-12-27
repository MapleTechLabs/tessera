/**
 * Main Docs — Runtime Hosts, Wire Protocol, Testing & Shared WebStyleSheet (`hosts-runtime.html`).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { apiTable, callout, codeTabs, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "web-host", label: "WebHost & WebPrimitives" },
	{ id: "native-host", label: "NativeHost & NativeTransport" },
	{ id: "wire", label: "Wire Protocol" },
	{ id: "testing", label: "NativeTestHarness & Effect Testing" },
	{ id: "web-stylesheet", label: "Shared WebStyleSheet & Scoped Themes" },
]

export const buildDocsHostsRuntime = (): string => {
	const webHostSection = section(
		"web-host",
		"WebHost & WebPrimitives",
		"<code class=\"ic\">@mapletechlabs/tessera/web/host</code> wraps <code class=\"ic\">@effect/ui</code>'s <code class=\"ic\">BrowserHost</code> with Tessera's primitive registry, shared per-<code class=\"ic\">Document</code> atomic <code class=\"ic\">WebStyleSheet</code>, ref commands, and optional strict <code class=\"ic\">DesignSystem</code> auditing.",
		apiTable(
			["API", "Signature", "Behavior"],
			[
				[inlineCode("WebHost.layer(options?)"), "`{ document?, designSystem?, onStyleViolation? }`", "Scoped `Layer` providing `WebHost`, `Renderer.Renderer`, `Tessera.Host`, and `HtmlScheduler`. Shares one ref-counted `WebStyleSheet` per `Document`."],
				[inlineCode("withWebHost(mounting, options?)"), "Dual data-first / pipeable helper", "Turns an `Effect` mount into a `Layer` with `WebHost.layer(options)` already provided."],
				[inlineCode("extendWebPrimitives(extra)"), "`readonly WebPrimitive[] => Layer`", "Extends or overrides the 5 built-in Web renderers without process-wide globals. Duplicate keys fail with `DuplicatePrimitiveError`."],
				[inlineCode("webPrimitivesLayer(list)"), "`readonly WebPrimitive[] => Layer`", "Replaces the entire `WebPrimitives` registry for a custom vocabulary."],
				[inlineCode("definePrimitive(key, create)"), "`(ctx: { document, tag, props, outer, self }) => Primitive`", "Implements a `ts:<key>` Web renderer. Use `send(prim, event, payload)` to emit custom events back to Effect UI."],
			],
		) +
			codeTabs([
				{
					label: "WebHost.layer & Custom Primitive",
					lang: "ts",
					code: `import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, extendWebPrimitives, send } from "@mapletechlabs/tessera/web/primitives"
import { ui, UiPortableLayer } from "@mapletechlabs/tessera/ui/style"
import { Effect, Layer } from "effect"

const badgeTimer = definePrimitive("countdown", ({ outer, self }) => {
  const el = outer("span")
  const prim = self(el, (key, value) => {
    if (key === "seconds") el.textContent = \`\${value}s\`
  })
  el.addEventListener("click", () => send(prim, "reset", {}))
  return prim
})

const webLayer = WebHost.layer({
  designSystem: ui,
  onStyleViolation: (err) => console.error(err.message),
}).pipe(Layer.provide(extendWebPrimitives([badgeTimer])))

const run = Renderer.mount(MyApp, {}, document.body).pipe(
  Effect.provide(webLayer),
  Effect.provide(UiPortableLayer),
  Effect.andThen(Effect.never),
  Effect.scoped,
  Effect.runFork,
)`,
				},
			]),
	)

	const nativeHostSection = section(
		"native-host",
		"NativeHost, NativeTransport & Capabilities",
		"<code class=\"ic\">@mapletechlabs/tessera/native/host</code> runs Tessera completely DOM-less, diffing props canonically and flushing minimal wire batches over any JS ↔ Swift bridge.",
		apiTable(
			["Service / Export", "Members / Signature", "Notes"],
			[
				[inlineCode("NativeHost"), "`host`, `container`, `nodes`, `fire(id, event, payload?)`, `receive(json)`, `receiveMany(json)`, `flush`, `pendingCommands`", "Effect service acquired via `NativeHost.layer`."],
				[inlineCode("NativeTransport"), "`NativeTransport.make(send)` / `NativeTransport.fromQueue(queue)`", "Outbound sink receiving each `Batch`."],
				[inlineCode("nativeCapabilitiesLayer"), "`nativeCapabilitiesLayer({ definitions })`", "Registers schema validation for custom/extended tags (e.g. `UiAppleElements.definitions`)."],
				[inlineCode("Observability Metrics"), "`nativeBatchesTotal`, `nativeResyncsTotal`, `nativeInvalidEventsTotal`", "Built-in Effect `Metric.counter` instruments."],
				[inlineCode("WireError"), "Tagged Effect error (`{ reason: string }`)", "Returned by `native.receive(...)` on malformed inbound JSON."],
			],
		),
	)

	const wireSection = section(
		"wire",
		"Wire Protocol Reference",
		"Every flush from <code class=\"ic\">NativeHost</code> emits a <code class=\"ic\">Batch</code> (<code class=\"ic\">{ v: 3, seq, reset?, ops }</code>). Node <code class=\"ic\">0</code> is always the root container (carrying lazy <code class=\"ic\">$themes</code> registrations). Swift enforces strict sequential <code class=\"ic\">seq</code> ordering and requests a full <code class=\"ic\">reset: true</code> tree on any gap.",
		apiTable(
			["Direction", "Tuple Shape", "Meaning"],
			[
				["JS → Swift", "`[\"create\", id, tag]`", "Allocates node `id` (`ts:box`, `ts:appleToggle`, `#text`, `#container`)."],
				["JS → Swift", "`[\"props\", id, changed]`", "Sparse diff of changed props (`null` deletes a key; `controlled` props never regress revision). `style` is a style's number, or `{ s, d }` with the values of `dynamic(...)` in `d`."],
				["JS → Swift", "`[\"style\", n, { e }]`", "Gives a style the number `n`, once and before the first element that has it."],
				["JS → Swift", "`[\"events\", id, names]`", "Replaces active event listener list on node `id`."],
				["JS → Swift", "`[\"text\", id, text]`", "Updates a `#text` literal node's string."],
				["JS → Swift", "`[\"insert\", parent, id, before]`", "Inserts or moves `id` into `parent` before sibling `before` (or appends when `null`)."],
				["JS → Swift", "`[\"detach\", id]` / `[\"remove\", id]`", "`detach` keeps subtree alive off-tree; `remove` permanently frees the subtree."],
				["JS → Swift", "`[\"command\", reqId, id, name, args]`", "Imperative ref command (`focus | blur | scrollTo | measure | select`)."],
				["Swift → JS", "`[\"fire\", id, event, payload, seq]`", "Delivers a user event tagged with Swift's last applied `seq`."],
				["Swift → JS", "`[\"reply\", reqId, ok, result]`", "Single response resolving pending command `reqId`."],
				["Swift → JS", "`[\"resync\", seq]`", "Requests a `reset: true` full-tree snapshot (including `$themes` and every style)."],
			],
		),
	)

	const testingSection = section(
		"testing",
		"NativeTestHarness & Effect Testing",
		"Test cross-platform screens and SwiftUI host mappings synchronously in Vitest with <code class=\"ic\">NativeHost.testLayer(...)</code> and <code class=\"ic\">NativeTestHarness</code> — zero simulator required.",
		codeTabs([
			{
				label: "Vitest + NativeTestHarness",
				lang: "ts",
				code: `import { Renderer } from "@effect/ui"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { UiAppleElements, UiAppleLayer } from "@mapletechlabs/tessera/ui/style"
import { Effect } from "effect"
import { expect, it } from "vitest"
import { Preferences } from "./Preferences.ts"

it("maps UiToggle to ts:appleToggle and handles native change events", async () => {
  await Effect.gen(function* () {
    const native = yield* NativeHost
    const harness = yield* NativeTestHarness
    yield* Renderer.mount(Preferences, {}, native.container)
    yield* Effect.sleep("25 millis")

    const batches = yield* harness.peekBatches
    const toggleOp = batches[0]!.ops.find((op) => op[0] === "create" && op[2] === "ts:appleToggle")
    expect(toggleOp).toBeDefined()

    // Simulate SwiftUI.Toggle sending a wire fire message back to JS
    yield* native.receive(
      JSON.stringify(["fire", toggleOp![1], "change", { checked: false }, batches[0]!.seq]),
    )
    yield* Effect.sleep("25 millis")
    expect((yield* harness.peekBatches).length).toBeGreaterThan(1)
  }).pipe(
    Effect.provide(NativeHost.testLayer({ definitions: UiAppleElements.definitions })),
    Effect.provide(UiAppleLayer),
    Effect.scoped,
    Effect.runPromise,
  )
})`,
			},
		]),
	)

	const styleSheetSection = section(
		"web-stylesheet",
		"Shared WebStyleSheet & Scoped Themes",
		"Multiple independent Effect UI roots mounted into the same <code class=\"ic\">Document</code> automatically share one reference-counted <code class=\"ic\">WebStyleSheet</code> (12 ordered <code class=\"ic\">&lt;style data-ts-bucket=\"0..11\"&gt;</code> tags). Scoped themes created with <code class=\"ic\">ui.createTheme(...)</code> inject lazily and clean up automatically when the final mount's <code class=\"ic\">Scope</code> closes.",
		codeTabs([
			{
				label: "Dynamic Scoped Theme Updates (TS)",
				lang: "ts",
				code: `import { alpha } from "@mapletechlabs/tessera/style"
import { ui, uiStyles } from "@mapletechlabs/tessera/ui/style"

// Create a brand delta theme once and pass it to any subtree via .theme(...)
const rose = ui.createTheme({
  name: "rose",
  color: {
    primary: "#E11D48",
    "primary-subtle": alpha("#E11D48", 0.15),
    "primary-subtle-fg": { light: "#BE123C", dark: "#FDA4AF" },
    ring: { light: "#E11D48", dark: "#FB7185" },
  },
  radius: { sm: 6, md: 9, lg: 12, xl: 18 },
})

h.box.theme(model.useRose ? rose : undefined).style(uiStyles.card).children(/* ... */)`,
			},
		]) +
			callout(
				"success",
				"Reference-counted per-Document cleanup",
				`Even when two separate screens mount into the same <code class="ic">Document</code>, <code class="ic">WebHost.layer()</code> shares one <code class="ic">WebStyleSheet</code> so atomic CSS buckets are never duplicated and DOM <code class="ic">&lt;style&gt;</code> tags are removed only when the final <code class="ic">Scope</code> closes.`,
			),
	)

	return renderPage({
		path: "hosts-runtime.html",
		title: "Runtime Hosts & Wire",
		eyebrow: "Docs · Hosts & Compilers",
		description:
			"Complete API reference for WebHost, custom WebPrimitives, NativeHost, NativeTransport, Wire opcodes, NativeTestHarness testing, and shared WebStyleSheet lifecycle.",
		section: "docs",
		toc,
		content: webHostSection + nativeHostSection + wireSection + testingSection + styleSheetSection,
	})
}
