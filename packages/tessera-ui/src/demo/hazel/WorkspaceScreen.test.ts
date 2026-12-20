// @vitest-environment happy-dom
/**
 * Integration tests for `WorkspaceScreen` mounted under strict Hazel design-system enforcement
 * (`WebHost.layer({ designSystem: hazel, onStyleViolation })`).
 */
import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { hazel, hazelThemes } from "../../style/hazel/index.ts"
import {
	ChannelRow,
	SectionHeader,
	StatusDot,
	ThemeToggle,
	WorkspaceScreen,
} from "./WorkspaceScreen.ts"

const flush = Effect.sleep("25 millis")

const setInputValue = (input: HTMLInputElement, value: string) => {
	input.value = value
	input.dispatchEvent(new Event("input", { bubbles: true }))
}

const mountWorkspace = <A>(
	body: (ctx: { readonly root: HTMLElement; readonly violations: Error[] }) => Effect.Effect<A>,
) => {
	const root = document.createElement("main")
	document.body.append(root)
	const violations: Error[] = []
	return Effect.gen(function* () {
		yield* Renderer.mount(WorkspaceScreen, {}, root)
		yield* flush
		return yield* body({ root, violations })
	}).pipe(
		Effect.provide(
			WebHost.layer({
				designSystem: hazel,
				onStyleViolation: (err) => {
					violations.push(err)
				},
			}),
		),
		Effect.scoped,
		Effect.ensuring(Effect.sync(() => root.remove())),
		Effect.runPromise,
	)
}

describe("WorkspaceScreen (strict Hazel Design System)", () => {
	it("mounts with zero style violations and enforces layout-only styleSlot on reusable components", async () => {
		expect(StatusDot.styleSlot).toBe("layout")
		expect(SectionHeader.styleSlot).toBe("layout")
		expect(ChannelRow.styleSlot).toBe("layout")
		expect(ThemeToggle.styleSlot).toBe("layout")

		await mountWorkspace(({ root, violations }) =>
			Effect.sync(() => {
				expect(violations).toEqual([])
				expect(root.textContent).toContain("Hazel Studio")
				expect(root.textContent).toContain("Channels")
				expect(root.textContent).toContain("Direct Messages")
				expect(root.textContent).toContain("# general")
				expect(root.textContent).toContain("42 members")
				expect(root.textContent).toContain("Hazel strict design-system enforcement landed")

				const generalRow = root.querySelector<HTMLButtonElement>('[data-ts-key="general"]')
				expect(generalRow).not.toBeNull()
				expect(generalRow?.getAttribute("aria-pressed")).toBe("true")
			}),
		)
	})

	it("clears unread badge and switches active channel when selecting a channel or DM", async () => {
		await mountWorkspace(({ root, violations }) =>
			Effect.gen(function* () {
				const dsRow = root.querySelector<HTMLButtonElement>('[data-ts-key="design-systems"]')!
				expect(dsRow).not.toBeNull()
				expect(dsRow.textContent).toContain("4")
				expect(dsRow.getAttribute("aria-pressed")).toBe("false")

				// Select #design-systems -> unread clears from 4 to 0
				dsRow.click()
				yield* flush

				const updatedDsRow = root.querySelector<HTMLButtonElement>('[data-ts-key="design-systems"]')!
				expect(updatedDsRow.getAttribute("aria-pressed")).toBe("true")
				expect(updatedDsRow.textContent).not.toContain("4")
				expect(root.textContent).toContain("# design-systems")
				expect(root.textContent).toContain("18 members")
				expect(root.textContent).toContain("Layout-only styleSlot overrides caught three accidental")

				// Select DM with Maya Lin (online status dot + 3 unread) -> clears unread
				const mayaRow = root.querySelector<HTMLButtonElement>('[data-ts-key="dm-maya"]')!
				expect(mayaRow.textContent).toContain("3")
				expect(mayaRow.querySelector('[aria-label="Maya Lin is online"]')).not.toBeNull()

				mayaRow.click()
				yield* flush

				const updatedMayaRow = root.querySelector<HTMLButtonElement>('[data-ts-key="dm-maya"]')!
				expect(updatedMayaRow.getAttribute("aria-pressed")).toBe("true")
				expect(updatedMayaRow.textContent).not.toContain("3")
				expect(root.textContent).toContain("Can you review the new ChannelRow layout slot")
				expect(violations).toEqual([])
			}),
		)
	})

	it("filters sidebar rows across Unread, Direct, and All modes", async () => {
		await mountWorkspace(({ root, violations }) =>
			Effect.gen(function* () {
				const unreadTab = root.querySelector<HTMLButtonElement>('[aria-label="Unread"]')!
				const directTab = root.querySelector<HTMLButtonElement>('[aria-label="Direct"]')!
				const allTab = root.querySelector<HTMLButtonElement>('[aria-label="All"]')!

				// Unread filter hides read channels (`general`, `dm-devon`, `dm-jordan`)
				unreadTab.click()
				yield* flush

				expect(unreadTab.getAttribute("aria-pressed")).toBe("true")
				expect(root.querySelector('[data-ts-key="general"]')).toBeNull()
				expect(root.querySelector('[data-ts-key="dm-devon"]')).toBeNull()
				expect(root.querySelector('[data-ts-key="dm-jordan"]')).toBeNull()
				expect(root.querySelector('[data-ts-key="design-systems"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="releases"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="dm-maya"]')).not.toBeNull()

				// Direct filter shows only Direct Messages
				directTab.click()
				yield* flush

				expect(root.querySelector('[data-ts-key="general"]')).toBeNull()
				expect(root.querySelector('[data-ts-key="design-systems"]')).toBeNull()
				expect(root.querySelector('[data-ts-key="dm-maya"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="dm-devon"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="dm-jordan"]')).not.toBeNull()

				// All filter restores everything
				allTab.click()
				yield* flush

				expect(root.querySelector('[data-ts-key="general"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="design-systems"]')).not.toBeNull()
				expect(root.querySelector('[data-ts-key="dm-maya"]')).not.toBeNull()
				expect(violations).toEqual([])
			}),
		)
	})

	it("toggles Dark and Dense themes and updates data-ts-theme attributes", async () => {
		await mountWorkspace(({ root, violations }) =>
			Effect.gen(function* () {
				const themeIds = () =>
					[...root.querySelectorAll<HTMLElement>("[data-ts-theme]")].map(
						(el) => el.dataset.tsTheme,
					)
				const outerShell = () => root.querySelector<HTMLElement>('[aria-label="Workspace shell"]')!

				// Default: light theme only
				expect(outerShell().dataset.tsTheme).toBe(hazelThemes.light.id)
				expect(outerShell().dataset.tsScheme).toBe("light")
				expect(themeIds()).toEqual([hazelThemes.light.id])

				// Toggle Dark ON
				const darkToggle = root.querySelector<HTMLButtonElement>('[aria-label="Dark"]')!
				darkToggle.click()
				yield* flush

				expect(outerShell().dataset.tsTheme).toBe(hazelThemes.dark.id)
				expect(outerShell().dataset.tsScheme).toBe("dark")
				expect(themeIds()).toEqual([hazelThemes.dark.id])

				// Toggle Dense ON (nested inside Dark)
				const denseToggle = root.querySelector<HTMLButtonElement>('[aria-label="Dense"]')!
				denseToggle.click()
				yield* flush

				expect(outerShell().dataset.tsTheme).toBe(hazelThemes.dark.id)
				expect(themeIds()).toEqual([hazelThemes.dark.id, hazelThemes.dense.id])

				// Toggle Dense OFF
				denseToggle.click()
				yield* flush

				expect(themeIds()).toEqual([hazelThemes.dark.id])

				// Toggle Dark OFF -> back to light
				darkToggle.click()
				yield* flush

				expect(outerShell().dataset.tsTheme).toBe(hazelThemes.light.id)
				expect(outerShell().dataset.tsScheme).toBe("light")
				expect(themeIds()).toEqual([hazelThemes.light.id])
				expect(violations).toEqual([])
			}),
		)
	})

	it("supports message search, channel creation, and posting a new message with zero violations", async () => {
		await mountWorkspace(({ root, violations }) =>
			Effect.gen(function* () {
				// Live search filters active channel messages
				const searchInput = root.querySelector<HTMLInputElement>('[aria-label="Search messages"]')!
				setInputValue(searchInput, "Demo session")
				yield* flush

				expect(root.textContent).toContain("Demo session starts at 2pm")
				expect(root.textContent).not.toContain("Hazel strict design-system enforcement landed")

				// Unmatched query renders empty state
				setInputValue(searchInput, "nonexistent-needle")
				yield* flush
				expect(root.textContent).toContain("No matching messages")

				// Create a new channel via header "New" button
				const newBtn = root.querySelector<HTMLButtonElement>('[aria-label="New channel"]')!
				newBtn.click()
				yield* flush

				expect(root.textContent).toContain("Created #topic-1")
				expect(root.querySelector('[data-ts-key="topic-1"]')).not.toBeNull()

				// Send a message in the new channel
				const composer = root.querySelector<HTMLInputElement>('[aria-label="Message input"]')!
				setInputValue(composer, "Hello from strict Hazel!")
				yield* flush

				const sendBtn = root.querySelector<HTMLButtonElement>('[aria-label="Send message"]')!
				expect(sendBtn.disabled).toBe(false)
				sendBtn.click()
				yield* flush

				expect(root.textContent).toContain("Hello from strict Hazel!")
				expect(violations).toEqual([])
			}),
		)
	})
})
