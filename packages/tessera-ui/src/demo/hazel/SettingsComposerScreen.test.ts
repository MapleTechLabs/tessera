// @vitest-environment happy-dom
import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { hazel } from "../../style/hazel/index.ts"
import {
	BrandPresetTile,
	MAX_MESSAGE_LENGTH,
	MessageBubble,
	PreferenceToggle,
	SettingsCard,
	SettingsComposerScreen,
} from "./SettingsComposerScreen.ts"

const pause = Effect.sleep("25 millis")

const mountScreen = (
	run: (ctx: { readonly root: HTMLElement; readonly violations: Error[] }) => Effect.Effect<void, unknown, Renderer.Renderer>,
) => {
	const root = document.createElement("main")
	document.body.append(root)
	const violations: Error[] = []
	return Effect.gen(function* () {
		yield* Renderer.mount(SettingsComposerScreen, {}, root)
		yield* pause
		yield* run({ root, violations })
		expect(violations).toEqual([])
	})
		.pipe(
			Effect.provide(
				WebHost.layer({
					designSystem: hazel,
					onStyleViolation: (err) => {
						violations.push(err)
					},
				}),
			),
			Effect.scoped,
			Effect.runPromise,
		)
		.finally(() => {
			root.remove()
		})
}

const getButtonByLabel = (root: HTMLElement, label: string): HTMLButtonElement => {
	const el = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
	expect(el, `button with aria-label="${label}"`).not.toBeNull()
	return el!
}

describe("SettingsComposerScreen (strict Hazel design system)", () => {
	it("exposes reusable hazel.component building blocks with layout-only styleSlot", () => {
		expect(SettingsCard.styleSlot).toBe("layout")
		expect(PreferenceToggle.styleSlot).toBe("layout")
		expect(MessageBubble.styleSlot).toBe("layout")
		expect(BrandPresetTile.styleSlot).toBe("layout")
	})

	it("mounts with zero style violations and switches brand presets, dark mode, and dense density live", async () => {
		await mountScreen(({ root, violations }) =>
			Effect.gen(function* () {
				expect(violations).toEqual([])
				expect(root.textContent).toContain("Appearance")
				expect(root.textContent).toContain("Messages")
				expect(root.textContent).toContain("Notifications")
				expect(root.textContent).toContain("Brand preset")

				const schemeLayer = root.querySelector<HTMLElement>('[data-ts-key="theme-scheme"]')!
				const brandLayer = root.querySelector<HTMLElement>('[data-ts-key="theme-brand"]')!
				const densityLayer = root.querySelector<HTMLElement>('[data-ts-key="theme-density"]')!

				expect(schemeLayer.dataset.tsScheme).toBe("light")
				const initialBrandTheme = brandLayer.dataset.tsTheme
				expect(initialBrandTheme).toBeDefined()
				expect(densityLayer.dataset.tsTheme).toBeUndefined()

				// Switch brand presets: Violet -> Rose -> Emerald -> Amber
				expect(getButtonByLabel(root, "Violet").getAttribute("aria-pressed")).toBe("true")

				getButtonByLabel(root, "Rose").click()
				yield* pause
				expect(getButtonByLabel(root, "Rose").getAttribute("aria-pressed")).toBe("true")
				expect(getButtonByLabel(root, "Violet").getAttribute("aria-pressed")).toBe("false")
				const roseTheme = brandLayer.dataset.tsTheme
				expect(roseTheme).toBeDefined()
				expect(roseTheme).not.toBe(initialBrandTheme)

				getButtonByLabel(root, "Emerald").click()
				yield* pause
				expect(getButtonByLabel(root, "Emerald").getAttribute("aria-pressed")).toBe("true")
				const emeraldTheme = brandLayer.dataset.tsTheme
				expect(emeraldTheme).toBeDefined()
				expect(emeraldTheme).not.toBe(roseTheme)

				getButtonByLabel(root, "Amber").click()
				yield* pause
				expect(getButtonByLabel(root, "Amber").getAttribute("aria-pressed")).toBe("true")
				expect(root.textContent).toContain("Amber · Light")

				// Toggle Dark mode live
				const darkToggle = getButtonByLabel(root, "Dark mode")
				expect(darkToggle.getAttribute("aria-pressed")).toBe("false")
				darkToggle.click()
				yield* pause
				expect(darkToggle.getAttribute("aria-pressed")).toBe("true")
				expect(schemeLayer.dataset.tsScheme).toBe("dark")
				expect(root.textContent).toContain("Amber · Dark")

				// Toggle Dense layout live
				const denseToggle = getButtonByLabel(root, "Dense layout")
				expect(denseToggle.getAttribute("aria-pressed")).toBe("false")
				denseToggle.click()
				yield* pause
				expect(denseToggle.getAttribute("aria-pressed")).toBe("true")
				expect(densityLayer.dataset.tsTheme).toBeDefined()
			}),
		)
	})

	it("switches to Notifications tab and toggles Email alerts, Compact previews, and Sound effects", async () => {
		await mountScreen(({ root }) =>
			Effect.gen(function* () {
				getButtonByLabel(root, "Notifications").click()
				yield* pause

				expect(getButtonByLabel(root, "Notifications").getAttribute("aria-pressed")).toBe("true")
				expect(root.textContent).toContain("Notification preferences")
				expect(root.textContent).toContain("2 of 3 active")

				const emailToggle = getButtonByLabel(root, "Email alerts")
				const compactToggle = getButtonByLabel(root, "Compact previews")
				const soundToggle = getButtonByLabel(root, "Sound effects")

				expect(emailToggle.getAttribute("aria-pressed")).toBe("true")
				expect(compactToggle.getAttribute("aria-pressed")).toBe("false")
				expect(soundToggle.getAttribute("aria-pressed")).toBe("true")

				emailToggle.click()
				yield* pause
				expect(emailToggle.getAttribute("aria-pressed")).toBe("false")
				expect(root.textContent).toContain("1 of 3 active")

				compactToggle.click()
				yield* pause
				expect(compactToggle.getAttribute("aria-pressed")).toBe("true")
				expect(root.textContent).toContain("2 of 3 active")

				soundToggle.click()
				yield* pause
				expect(soundToggle.getAttribute("aria-pressed")).toBe("false")
				expect(root.textContent).toContain("1 notification preference active.")
			}),
		)
	})

	it("switches to Messages tab, enforces disabled Send when empty, tracks character progress, and appends sent messages to preview", async () => {
		await mountScreen(({ root }) =>
			Effect.gen(function* () {
				getButtonByLabel(root, "Messages").click()
				yield* pause

				expect(getButtonByLabel(root, "Messages").getAttribute("aria-pressed")).toBe("true")
				expect(root.textContent).toContain("Live Message Preview & Composer")
				expect(root.textContent).toContain("How does the new theme look?")
				expect(root.textContent).toContain("Design Bot")

				const input = root.querySelector<HTMLInputElement>('input[aria-label="Draft message"]')!
				expect(input).not.toBeNull()
				const sendBtn = getButtonByLabel(root, "Send")

				// Disabled when empty
				expect(sendBtn.disabled).toBe(true)
				expect(root.textContent).toContain(`0 / ${MAX_MESSAGE_LENGTH}`)

				// Still disabled for whitespace-only input
				input.value = "   "
				input.dispatchEvent(new Event("input", { bubbles: true }))
				yield* pause
				expect(sendBtn.disabled).toBe(true)

				// Typing a real draft enables Send and updates counter + progress fill
				const draftText = "Testing live Hazel composer preview!"
				input.value = draftText
				input.dispatchEvent(new Event("input", { bubbles: true }))
				yield* pause
				expect(sendBtn.disabled).toBe(false)
				expect(root.textContent).toContain(`${draftText.length} / ${MAX_MESSAGE_LENGTH}`)
				expect(root.textContent).toContain("Ready to send locally")

				const progressTrack = root.querySelector<HTMLElement>('[data-ts-key="char-progress"]')!
				const progressFill = progressTrack.firstElementChild as HTMLElement
				expect(progressFill.getAttribute("style")).toContain("%")

				// Pressing Send appends the message to the live preview and resets draft
				sendBtn.click()
				yield* pause
				const thread = root.querySelector<HTMLElement>('[data-ts-key="message-thread"]')!
				expect(thread.textContent).toContain(draftText)
				expect(input.value).toBe("")
				expect(sendBtn.disabled).toBe(true)
				expect(root.textContent).toContain("2 sent")

				// Toggling Compact previews in Notifications hides sender headers in Messages
				getButtonByLabel(root, "Notifications").click()
				yield* pause
				getButtonByLabel(root, "Compact previews").click()
				yield* pause
				getButtonByLabel(root, "Messages").click()
				yield* pause
				const compactThread = root.querySelector<HTMLElement>('[data-ts-key="message-thread"]')!
				expect(compactThread.textContent).toContain(draftText)
				expect(compactThread.textContent).not.toContain("Design Bot")
			}),
		)
	})
})
