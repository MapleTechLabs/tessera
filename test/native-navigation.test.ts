/** The history behind native tabs, and an app whose shell draws it. */
import { Head, Query, Renderer, Route, Router, Subscription, UiSchema } from "@effect/ui"
import { defineElement, extendPrimitives, screen } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { defineTabs, makeTabHistory, navigation, type TabHistory } from "@mapletechlabs/tessera/native/navigation"
import { Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import { describe, expect, it } from "vitest"

const roots = { home: "/", sets: "/sets", people: "/people", search: "/search" }
const urls = (history: TabHistory<keyof typeof roots>) =>
	history.snapshot().tabs.map(({ tab, pages }) => [tab, ...pages.map(({ url }) => url)])
const open = (...pages: ReadonlyArray<string>) => {
	const history = makeTabHistory(roots, () => {})
	for (const page of pages) history.push(page, undefined)
	return history
}

describe("a tab history", () => {
	it("stacks a page on the tab it was opened from, and keeps it while another tab is in front", () => {
		const history = open("/sets", "/sets/1", "/people")
		expect(urls(history)).toEqual([["home", "/"], ["sets", "/sets", "/sets/1"], ["people", "/people"]])
		history.select("sets")
		expect(history.current().url).toBe("/sets/1")
	})

	it("goes back to the first page when the tab in front is chosen again", () => {
		const history = open("/sets", "/sets/1", "/cards/4")
		history.select("sets")
		expect(urls(history)).toContainEqual(["sets", "/sets"])
	})

	it("shows the page a link names, also where its tab has pages open", () => {
		const history = open("/sets", "/sets/1", "/people", "/sets")
		expect(history.current().url).toBe("/sets")
		expect(urls(history)).toContainEqual(["sets", "/sets"])
	})

	it("keeps a page's id while only its search changes", () => {
		const history = open("/search")
		const page = () => history.snapshot().tabs[1]!.pages[0]
		const { id } = page()
		history.replace("/search?q=ada", undefined)
		expect(page()).toEqual({ id, url: "/search?q=ada" })
		history.replace("/sets/1", undefined)
		expect(page().id).not.toBe(id)
	})

	it("tells the Router where a swipe back ended, but not of one in a tab behind", () => {
		const history = open("/sets", "/sets/1", "/cards/4")
		const heard: Array<string> = []
		history.listen((url) => void heard.push(url))
		history.popTo("sets", 2)
		history.push("/people", undefined)
		history.popTo("sets", 1)
		expect(heard).toEqual(["/sets/1"])
		expect(urls(history)).toContainEqual(["sets", "/sets"])
	})

	it("never closes a tab's first page, and has no way forward", () => {
		const history = open("/sets/1")
		history.go(-5)
		history.go(1)
		expect(urls(history)).toEqual([["home", "/", "/sets/1"]])
		history.popTo("home", 0)
		expect(urls(history)).toEqual([["home", "/"]])
	})

	it("starts over", () => {
		const history = open("/sets", "/sets/1")
		history.reset()
		expect(urls(history)).toEqual([["home", "/"]])
	})
})

const AppRoute = Route.union({
	Home: Route.make("/"),
	Sets: Route.make("/sets"),
	Set: Route.make("/sets/:id", { params: { id: Schema.String } }),
})
const Tabs = defineTabs({ home: "/", sets: "/sets" })
const elements = extendPrimitives({ ...navigation, own: defineElement({}) })

/** A page as the web has it, with a title for the document. */
const Page = screen({
	name: "Page",
	props: Schema.Struct({ url: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: {},
	head: ({ props }) => [Head.title(props.url)],
	view: (h) => h.box(h.text(`page ${h.props.url}`), h.pressable.href("/sets/1").children(h.text("open"))),
})

const Message = UiSchema.TaggedEnum({
	Changed: { tabs: Tabs.OpenTabs },
	Selected: { tab: Tabs.TabId },
	Popped: { tab: Tabs.TabId, depth: Schema.Int },
})
const shellWith = (head: ReadonlyArray<Head.Entry>) =>
	elements
		.component({
			name: "Shell",
			props: Schema.Struct({ tabs: Tabs.OpenTabs }),
			model: Schema.Struct({ tabs: Tabs.OpenTabs }),
			message: Message,
		})
		.make({
			init: ($) => ({ tabs: $.props.tabs }),
			update: {
				Changed: ($, { tabs }) => $.evolve({ tabs }),
				Selected: ($, { tab }) => $.run(Tabs.Select.make({ tab })),
				Popped: ($, at) => $.run(Tabs.PopTo.make(at)),
			},
			subscriptions: () => [
				Subscription.make("tabs", Stream.map(Tabs.changes, (tabs) => Message.Changed({ tabs }))),
			],
			head: () => head,
			view: (h, { tabs }) =>
				h.tabs
					.items(Tabs.ids.map((name) => ({ name, label: name })))
					.active(tabs.active)
					.on("select", ({ tab }) => Message.Selected({ tab: tab as typeof Tabs.TabId.Type }))
					.children(
						tabs.tabs.map(({ tab, pages }) =>
							h.stack
								.key(tab)
								.name(tab)
								.on("popped", ({ depth }) => Message.Popped({ tab, depth }))
								.children(
									pages.map(({ id, url }) => h.screen.key(`${id}`).children(Page(h, { key: `${id}`, props: { url } }))),
								),
						),
					),
		})

const run = (
	head: ReadonlyArray<Head.Entry>,
	drive: (app: {
		readonly shown: () => ReadonlyArray<string>
		readonly fire: (tag: string, event: string, payload: object) => Effect.Effect<void>
		readonly navigate: (href: string) => Effect.Effect<void>
	}) => Effect.Effect<void, never, Layer.Success<ReturnType<typeof Tabs.layer>>>,
) => {
	const problems: Array<string> = []
	return Effect.gen(function* () {
		const native = yield* NativeHost
		const { tree } = yield* NativeTestHarness
		const router = yield* Router.Router
		const { snapshot } = yield* Tabs.Service
		yield* Renderer.mount(shellWith(head), { tabs: snapshot() }, native.container)
		const wait = Effect.sleep("25 millis")
		yield* wait
		yield* drive({
			shown: () => tree.shown().flatMap(({ text }) => (text.startsWith("page") ? [text] : [])),
			fire: (tag, event, payload) => {
				const node = tree.shown().findLast((one) => one.tag === tag)!
				return Effect.andThen(Effect.orDie(native.receive(JSON.stringify(["fire", node.id, event, payload, tree.lastSeq]))), wait)
			},
			navigate: (href) => Effect.andThen(router.navigate(href), wait),
		})
		return problems
	}).pipe(
		Effect.provide(
			Layer.merge(
				NativeHost.layerTest({ definitions: elements.definitions }),
				Tabs.layer({ routes: AppRoute, load: () => {} }),
			),
		),
		Effect.provideService(Query.Problems, (problem) => void problems.push(problem._tag)),
		Effect.scoped,
		Effect.runPromise,
	)
}

describe("an app with tabs", () => {
	it("draws the open pages, and follows links, tabs and swipes", async () => {
		await run([Head.reduce(() => ({ title: "App" }))], (app) =>
			Effect.gen(function* () {
				expect(app.shown()).toEqual(["page /"])
				yield* app.fire("ts:tabs", "select", { tab: "sets" })
				yield* app.navigate("/sets/1")
				expect(app.shown()).toEqual(["page /", "page /sets", "page /sets/1"])
				yield* app.fire("ts:stack", "popped", { depth: 1 })
				expect(app.shown()).toEqual(["page /", "page /sets"])
			}),
		)
	})

	it("keeps the page a block holds, and leaves once that is allowed", async () => {
		await run([Head.reduce(() => ({ title: "App" }))], (app) =>
			Effect.gen(function* () {
				const router = yield* Router.Router
				const tabs = yield* Tabs.Service
				const at = () => [router.location().url, tabs.snapshot().active, app.shown().length]
				yield* app.navigate("/sets")
				yield* app.navigate("/sets/1")

				const attempts: Array<Router.Attempt> = []
				let hold = yield* Scope.make()
				yield* Scope.provide(router.block("form", (attempt) => void attempts.push(attempt)), hold)
				yield* app.fire("ts:stack", "popped", { depth: 1 })
				expect(at()).toEqual(["/sets/1", "sets", 3])
				yield* app.fire("ts:tabs", "select", { tab: "home" })
				expect(at()).toEqual(["/sets/1", "sets", 3])
				expect(attempts).toHaveLength(2)
				yield* Scope.close(hold, Exit.void)
				yield* Effect.andThen(router.retry(attempts[1]!), Effect.sleep("25 millis"))
				expect(at()).toEqual(["/", "home", 3])

				// Back and the tabs work as before.
				yield* app.fire("ts:tabs", "select", { tab: "sets" })
				expect(at()).toEqual(["/sets/1", "sets", 3])
				yield* app.fire("ts:stack", "popped", { depth: 1 })
				expect(at()).toEqual(["/sets", "sets", 2])

				// The first pages of two tabs have the same place in the Router's history.
				yield* app.fire("ts:tabs", "select", { tab: "home" })
				hold = yield* Scope.make()
				yield* Scope.provide(router.block("form"), hold)
				yield* app.fire("ts:tabs", "select", { tab: "sets" })
				expect(at()).toEqual(["/", "home", 2])
				yield* Scope.close(hold, Exit.void)
				yield* app.fire("ts:tabs", "select", { tab: "sets" })
				expect(at()).toEqual(["/sets", "sets", 2])
			}),
		)
	})

	it("has one title for all the open pages where the shell sets it", async () => {
		const openTwo = (app: { readonly navigate: (href: string) => Effect.Effect<void> }) => app.navigate("/sets")
		expect(await run([], openTwo)).toContain("HeadConflict")
		expect(await run([Head.reduce(() => ({ title: "App" }))], openTwo)).toEqual([])
	})
})

describe("the bar of a page", () => {
	it("sends what a page puts in it, without what is the default, and hears of a choice", async () => {
		const Message = UiSchema.TaggedEnum({ Pressed: {}, Chose: { order: Schema.String } })
		const Sorted = elements
			.component({
				name: "Sorted",
				props: Schema.Struct({}),
				model: Schema.Struct({ order: Schema.String }),
				message: Message,
			})
			.make({
				init: () => ({ order: "number" }),
				update: {
					Pressed: ($) => $.evolve({ order: "number" }),
					Chose: ($, { order }) => $.evolve({ order }),
				},
				view: (h, { order }) =>
					h.box(
						h.bar
							.title("Base Set")
							.titleSize("large")
							.place("trailing")
							.children(
								h.action.label("Reset").role("normal").on("press", () => Message.Pressed()),
								h.menu
									.label("Sort")
									.symbol("arrow.up.arrow.down")
									.active(order !== "number")
									.children(
										h.choices
											.label("Order")
											.value(order)
											.options([
												{ value: "number", label: "Number" },
												{ value: "value", label: "Value", symbol: "star" },
											])
											.on("select", ({ value }) => Message.Chose({ order: value })),
									),
							),
					),
			})
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const { tree } = yield* NativeTestHarness
			yield* Renderer.mount(Sorted, {}, native.container)
			const wait = Effect.sleep("25 millis")
			yield* wait
			const one = (tag: string) => tree.shown().find((node) => node.tag === tag)!
			const fire = (tag: string, event: string, payload: object) =>
				Effect.andThen(
					Effect.orDie(native.receive(JSON.stringify(["fire", one(tag).id, event, payload, tree.lastSeq]))),
					wait,
				)
			expect(one("ts:bar").props).toEqual({ title: "Base Set", titleSize: "large" })
			expect(one("ts:action").props).toEqual({ label: "Reset" })
			expect(one("ts:menu").props).toEqual({ label: "Sort", symbol: "arrow.up.arrow.down" })
			yield* fire("ts:choices", "select", { value: "value" })
			expect(one("ts:choices").props).toMatchObject({ value: "value" })
			expect(one("ts:menu").props).toMatchObject({ active: true })
			yield* fire("ts:action", "press", {})
			expect(one("ts:choices").props).toMatchObject({ value: "number" })
		}).pipe(
			Effect.provide(NativeHost.layerTest({ definitions: elements.definitions })),
			Effect.scoped,
			Effect.runPromise,
		)
	})
})
