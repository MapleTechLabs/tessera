/**
 * Tabs, stacks and screens drawn with the system's own, and a history that keeps a stack of pages for each tab.
 *
 * Add the elements to an app's vocabulary with `extendPrimitives({ ...navigation, ...own })`, and pass its
 * definitions to `layerScriptHost`.
 */
import { Command, Router } from "@effect/ui"
import { Context, Effect, Layer, Queue, Schema, Stream } from "effect"
import { defineElement, flag, option, text, value } from "../vocabulary/spec.ts"

/** One tab of the bar. */
export const TabItem = Schema.Struct({
	/** The `name` of the `stack` it shows. */
	name: Schema.String,
	label: Schema.String,
	/** The address of a picture, such as an inline SVG. It is drawn in the bar's own colours. */
	icon: Schema.optional(Schema.String),
	/** The picture while the tab is open. */
	selectedIcon: Schema.optional(Schema.String),
	/** The name of one of the system's symbols, in place of a picture. */
	symbol: Schema.optional(Schema.String),
	/** A few letters or a number over the icon. */
	badge: Schema.optional(Schema.String),
})
export type TabItem = typeof TabItem.Type

/** One of the `choices` in a menu. */
export const Choice = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** The name of one of the system's symbols. */
	symbol: Schema.optional(Schema.String),
})
export type Choice = typeof Choice.Type

export const navigation = {
	/**
	 * The system's tab bar over a `stack` for each tab that was opened. Those not opened yet need none.
	 *
	 * Its style's `caretColor` is the accent of the bar and of the system's controls on every page.
	 */
	tabs: defineElement({
		content: "elements",
		slots: ["overlay"],
		props: {
			items: value(Schema.Array(TabItem)),
			active: text,
			/** Overrules the device's light or dark for the whole window. */
			scheme: option(Schema.Literals(["system", "light", "dark"]), "system"),
		},
		/** Also sent for the tab that is open already, which goes back to its first page. */
		events: { select: Schema.Struct({ tab: Schema.String }) },
	}),
	/** The `screen`s of one tab, or of an app without tabs, from the first to the one on top. */
	stack: defineElement({
		content: "elements",
		props: { name: text },
		/** Screens were swiped or tapped away until `depth` are left. */
		events: { popped: Schema.Struct({ depth: Schema.Int }) },
	}),
	/**
	 * One page. It scrolls, with the system's bar over it, and its style lays out and paints the page.
	 *
	 * The slots `leading` and `trailing` are in the bar, and `bottom` stays in view under the page.
	 */
	screen: defineElement({
		content: "elements",
		slots: ["leading", "trailing", "bottom"],
		props: {
			/** Without one, it is the first level 1 heading in the page, shown once that has scrolled away. */
			title: text,
			/** What the page on top of this calls its way back, where that is not the title. A large title is it always. */
			backTitle: text,
			/** For a page that scrolls by itself, such as a map or a chat. */
			fixed: flag,
		},
	}),
	/**
	 * What a page puts in the bar over it: `action`s, `button`s, `menu`s, a `search` and anything else, drawn there and
	 * not where it stands. Boxes around them do not count.
	 *
	 * It may stand anywhere in the page. Those of one page are joined in the order they are read.
	 */
	bar: defineElement({
		content: "elements",
		props: {
			/** The page's title. The first bar with one names the page, before the `title` of the `screen`. */
			title: text,
			/** `large` stands over the page and shrinks into the bar as it scrolls. */
			titleSize: option(Schema.Literals(["small", "large"]), "small"),
			place: option(Schema.Literals(["leading", "trailing"]), "trailing"),
		},
	}),
	/** A button in a `bar` or a `menu`. In a bar, one with a `symbol` shows its `label` only to a screen reader. */
	action: defineElement({
		props: {
			label: text,
			/** The name of one of the system's symbols. */
			symbol: text,
			/** Where it leads, for one without a `press` handler. */
			href: text,
			disabled: flag,
			/** `prominent` is filled with the accent. A menu does not show it. */
			role: option(Schema.Literals(["normal", "prominent", "destructive"]), "normal"),
		},
		events: { press: Schema.Struct({}) },
	}),
	/**
	 * A button in a `bar` that opens a menu of `choices`, `picker`s and `action`s.
	 *
	 * Those with the same `label` are one, so that each filter of a page may stand with what it filters.
	 */
	menu: defineElement({
		content: "elements",
		props: {
			label: text,
			/** The name of one of the system's symbols. */
			symbol: text,
			/** Fills the button with the accent, such as while a filter is on. A `picker` that `narrows` does so itself. */
			active: flag,
		},
	}),
	/** One of several in a `menu`, with a check at the one that is `value`. */
	choices: defineElement({
		props: {
			label: text,
			value: text,
			options: value(Schema.Array(Choice)),
			/** Behind a row with the `label`, in place of all of them in the menu itself. */
			folded: flag,
		},
		/** Only sent for another one than `value`. */
		events: { select: Schema.Struct({ value: Schema.String }) },
	}),
}

export interface OpenPage {
	/**
	 * Use it as the screen's key. It stays when the page's search is replaced, and when a link leads to a tab's
	 * first page. Any other link opens a new page with an id of its own, also one that only changes the search.
	 */
	readonly id: number
	readonly url: string
}

export interface OpenTab<Id extends string = string> {
	readonly tab: Id
	readonly pages: readonly [OpenPage, ...ReadonlyArray<OpenPage>]
}

export interface OpenTabs<Id extends string = string> {
	readonly active: Id
	/** Only the tabs that were opened: a tab reads nothing until it is. */
	readonly tabs: ReadonlyArray<OpenTab<Id>>
}

/** The Router's history, which only sees the tab in front, and what can be done to the tabs besides. */
export interface TabHistory<Id extends string = string> extends Router.History {
	readonly snapshot: () => OpenTabs<Id>
	/** Told of every change, after it happened. */
	readonly observe: (changed: (tabs: OpenTabs<Id>) => void) => () => void
	/** Brings a tab to the front. The one already there goes back to its first page. */
	readonly select: (tab: Id) => void
	/** Closes pages of a tab from the top, down to `depth` of them. Its first page always stays. */
	readonly popTo: (tab: Id, depth: number) => void
	/** Every tab as it was at launch. */
	readonly reset: () => void
}

interface Entry extends OpenPage {
	readonly state: unknown
}
type Entries = readonly [Entry, ...ReadonlyArray<Entry>]

const pathOf = (url: string): string => url.split(/[?#]/u, 1)[0] ?? url

/**
 * A history with a stack of pages for each tab, so that leaving a tab keeps the pages open in it.
 *
 * `roots` says where each tab starts. The first is open at launch. A link to where a tab starts goes to that
 * tab, not onto the one it was pressed in. `load` gets addresses that are none of the app's pages.
 *
 * A move that a block of the Router refuses is taken back, and done after all once the Router retries it. `location`
 * is the Router's. Between pages at the same depth of two tabs, it alone tells that the Router stayed.
 */
export const makeTabHistory = <Id extends string>(
	roots: Readonly<Record<Id, string>>,
	load: (href: string) => void,
	location: () => unknown = () => undefined,
): TabHistory<Id> => {
	const ids = Object.keys(roots) as Array<Id>
	const first = ids[0]
	if (first === undefined) throw new Error("makeTabHistory needs at least one tab")

	let issued = 0
	const entry = (url: string, state: unknown): Entry => ({ id: ++issued, url, state })
	const root = (tab: Id): Entries => [entry(roots[tab], undefined)]
	const opened = () => new Map<Id, Entries>([[first, root(first)]])

	let active = first
	let stacks = opened()
	const poppers = new Set<Parameters<Router.History["listen"]>[0]>()
	const observers = new Set<(tabs: OpenTabs<Id>) => void>()

	const stack = (tab: Id): Entries => stacks.get(tab) ?? root(tab)
	const top = (): Entry => {
		const pages = stack(active)
		return pages[pages.length - 1] ?? pages[0]
	}
	const kept = (tab: Id, depth: number): Entries => {
		const [bottom, ...rest] = stack(tab)
		return [bottom, ...rest.slice(0, Math.max(depth - 1, 0))]
	}
	const snapshot = (): OpenTabs<Id> => ({
		active,
		tabs: Array.from(stacks, ([tab, [bottom, ...rest]]) => ({
			tab,
			pages: [page(bottom), ...rest.map(page)] as const,
		})),
	})
	const changed = () => {
		const now = snapshot()
		for (const observer of [...observers]) observer(now)
	}
	/** How far the Router asked to go while it was told of a move, which is how it refuses one. */
	let back: number | undefined
	let isTelling = false
	/** The last move that was refused, and how far the Router goes to retry it. */
	let refused: { readonly delta: number; readonly again: () => void } | undefined

	/** Tells the Router where it is now, as a browser does after Back. */
	const tell = () => {
		const { url, state } = top()
		isTelling = true
		try {
			for (const popped of [...poppers]) popped(url, state, true)
		} finally {
			isTelling = false
		}
	}
	const move = (tab: Id, next: Map<Id, Entries>, again: () => void) => {
		const before = { active, stacks, location: location() }
		active = tab
		stacks = next
		back = undefined
		refused = undefined
		tell()
		if (back !== undefined || (before.location !== undefined && before.location === location())) {
			active = before.active
			stacks = before.stacks
			if (back !== undefined) {
				refused = { delta: -back, again }
				// The Router waits to hear that it is back, and would take the next move for that.
				tell()
			}
		}
		changed()
	}
	const select = (tab: Id): void =>
		move(tab, new Map(stacks).set(tab, tab === active ? kept(tab, 1) : stack(tab)), () => select(tab))
	const popTo = (tab: Id, depth: number): void => {
		const next = kept(tab, depth)
		if (next.length === stack(tab).length) return
		if (tab === active) return move(tab, new Map(stacks).set(tab, next), () => popTo(tab, depth))
		stacks.set(tab, next)
		changed()
	}
	const reset = (): void => move(first, opened(), reset)

	/** The page keeps its id where only its search changed. */
	const swapped = (current: Entry, url: string, state: unknown): Entry =>
		pathOf(current.url) === pathOf(url) ? { ...current, url, state } : entry(url, state)

	return {
		current: top,
		push: (url, state) => {
			refused = undefined
			const tab = ids.find((id) => pathOf(roots[id]) === pathOf(url))
			if (tab !== undefined) {
				active = tab
				stacks.set(tab, [swapped(stack(tab)[0], url, state)])
			} else stacks.set(active, [...stack(active), entry(url, state)])
			changed()
		},
		replace: (url, state) => {
			const next = swapped(top(), url, state)
			const [bottom, ...rest] = stack(active)
			stacks.set(active, rest.length === 0 ? [next] : [bottom, ...rest.slice(0, -1), next])
			changed()
		},
		go: (delta) => {
			if (isTelling) {
				back = delta
				return
			}
			if (refused?.delta === delta) return refused.again()
			const depth = stack(active).length + delta
			// There is no way forward: a page that was closed is gone.
			if (delta < 0 && depth >= 1) popTo(active, depth)
		},
		load,
		listen: (popped) => {
			poppers.add(popped)
			return () => void poppers.delete(popped)
		},
		snapshot,
		observe: (observer) => {
			observers.add(observer)
			return () => void observers.delete(observer)
		},
		select,
		popTo,
		reset,
	}
}

const page = ({ id, url }: OpenPage): OpenPage => ({ id, url })

/** The open tabs, as the service `defineTabs` makes gives them. */
export interface TabsApi<Id extends string = string>
	extends Pick<TabHistory<Id>, "snapshot" | "select" | "popTo" | "reset"> {
	/** The tabs now, then after every navigation. */
	readonly changes: Stream.Stream<OpenTabs<Id>>
}

/**
 * The tabs of an app: a Router on a `makeTabHistory`, and what its shell needs to draw them and to act on them.
 *
 * ```ts
 * const Tabs = defineTabs({ home: "/", sets: "/sets" })
 * const layer = Tabs.layer({ routes: AppRoute, load: openInBrowser })
 * ```
 */
export const defineTabs = <const Roots extends Readonly<Record<string, string>>>(roots: Roots) => {
	type Id = Extract<keyof Roots, string>
	const ids = Object.keys(roots) as unknown as readonly [Id, ...Array<Id>]
	const TabId = Schema.Literals(ids)
	const Page = Schema.Struct({ id: Schema.Int, url: Schema.String })
	const Open = Schema.Struct({
		active: TabId,
		tabs: Schema.Array(Schema.Struct({ tab: TabId, pages: Schema.NonEmptyArray(Page) })),
	})

	class Service extends Context.Service<Service, TabsApi<Id>>()("@mapletechlabs/tessera/Tabs") {}

	class Select extends Command.Service<Select>()("tessera/SelectTab", { args: { tab: TabId } }) {
		static readonly layer = this.toLayer(
			Effect.map(
				Service,
				({ select }) =>
					({ tab }) =>
						Effect.sync(() => select(tab as Id)),
			),
		)
	}

	class PopTo extends Command.Service<PopTo>()("tessera/PopTo", { args: { tab: TabId, depth: Schema.Int } }) {
		static readonly layer = this.toLayer(
			Effect.map(
				Service,
				({ popTo }) =>
					({ tab, depth }) =>
						Effect.sync(() => popTo(tab as Id, depth)),
			),
		)
	}

	class Reset extends Command.Service<Reset>()("tessera/ResetTabs", {}) {
		static readonly layer = this.toLayer(
			Effect.map(
				Service,
				({ reset }) =>
					() =>
						Effect.sync(reset),
			),
		)
	}

	/** The Router on the tabs' history, the tabs themselves, and the commands. */
	const layer = (options: Omit<Router.Options, "history" | "restore"> & { readonly load: (href: string) => void }) => {
		const { load, ...router } = options
		const tabs = Layer.unwrap(
			Effect.sync(() => {
				// The Router is made with the history, so the history hears of it later.
				let location = (): unknown => undefined
				const history = makeTabHistory<Id>(roots, load, () => location())
				const { snapshot, select, popTo, reset } = history
				const changes = Stream.callback<OpenTabs<Id>>((queue) =>
					Effect.acquireRelease(
						Effect.sync(() => {
							Queue.offerUnsafe(queue, snapshot())
							return history.observe((tabs) => Queue.offerUnsafe(queue, tabs))
						}),
						(unsubscribe) => Effect.sync(unsubscribe),
					),
				)
				return Layer.effect(
					Service,
					Effect.map(Router.Router, (made) => {
						location = made.location
						return { changes, snapshot, select, popTo, reset }
					}),
					// A covered page stays drawn, so there is nothing to restore when it shows again.
				).pipe(Layer.provideMerge(Router.make({ ...router, history, restore: false })))
			}),
		)
		return Layer.mergeAll(Select.layer, PopTo.layer, Reset.layer).pipe(Layer.provideMerge(tabs))
	}

	return {
		/** The tabs' names. */
		ids,
		TabId,
		/** What is open, for a model or for props. */
		OpenTabs: Open,
		Service,
		/** `Service`'s `changes`, for a subscription. */
		changes: Stream.unwrap(Effect.map(Service, ({ changes }) => changes)),
		/** Commands: bring a tab to the front, close pages down to `depth`, and start over. */
		Select,
		PopTo,
		Reset,
		layer,
	}
}
