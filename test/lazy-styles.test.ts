import { afterEach, describe, expect, it, vi } from "vitest"

/** The style module as an app of this environment has it. */
const styleFor = async (environment: string) => {
	vi.stubEnv("NODE_ENV", environment)
	vi.resetModules()
	return import("../src/style/index.ts")
}

afterEach(() => vi.unstubAllEnvs())

describe("a style in production", () => {
	it("is made once something asks for it", async () => {
		const { createStyles } = await styleFor("production")
		const read = vi.fn(() => 8)
		const styles = createStyles({
			card: {
				get padding() {
					return read()
				},
			},
		})
		expect(read).not.toHaveBeenCalled()
		expect(styles.card.entries[0]?.declarations.paddingTop).toBe(8)
		const reads = read.mock.calls.length
		expect(styles.card.entries).toBe(styles.card.entries)
		expect(styles.card.hash).toBe(styles.card.hash)
		expect(read.mock.calls.length).toBe(reads)
	})

	it("says what is wrong with it then", async () => {
		const { style } = await styleFor("production")
		const wrong = style({ opacity: 2 })
		expect(() => wrong.entries).toThrow("opacity")
	})

	it("has a design system say what is wrong with it", async () => {
		const { createDesignSystem, defineTokens } = await styleFor("production")
		const ds = createDesignSystem(defineTokens({ space: { md: 8 } }), { name: "app" })
		const wrong = ds.style({ opacity: 2 } as never)
		expect(ds.validateStyle(wrong)).toMatchObject([{ _tag: "InvalidValue", path: "style" }])
	})

	it("is the same as in development", async () => {
		const def = { padding: 4, compact: { gap: 2 }, hover: { opacity: 0.5 } } as const
		const made = (await styleFor("production")).style(def)
		const other = (await styleFor("development")).style(def)
		expect([made.hash, made.entries]).toEqual([other.hash, other.entries])
	})
})

it("is made at once in development, where a mistake shows as it is written", async () => {
	const { createStyles } = await styleFor("development")
	expect(() => createStyles({ card: { opacity: 2 } })).toThrow("opacity")
})
