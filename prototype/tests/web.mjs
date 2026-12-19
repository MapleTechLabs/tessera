import { chromium } from "playwright"
import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"

const browser = await chromium.launch()
try {
	const page = await browser.newPage({
		viewport: { width: 880, height: 584 },
		reducedMotion: "no-preference",
	})
	const errors = []
	page.on("pageerror", (e) => errors.push(e.message))
	page.setDefaultTimeout(3000)
	await page.goto(pathToFileURL("out/index.html").href)
	const root = page.locator("main")
	const part = (id) => page.locator('[id="' + id + '"]')
	const key = (name) => page.keyboard.press(name)
	const commands = () => key("Meta+k")
	const query = page.locator("#query input")
	await part("appearance").waitFor()
	await root.screenshot({ path: "out/web.png" })
	await part("theme:Tide").click()
	await part("dark").click()
	await part("commands").click()
	await query.fill("mes")
	await page.waitForTimeout(300)
	assert.equal(await page.locator("#query span").textContent(), "messages")
	assert.equal(await part("row:0").textContent(), "Messages")
	await root.screenshot({ path: "out/web-modal.png" })
	await key("Tab")
	assert.equal(await query.inputValue(), "Messages")
	await key("Enter")
	await part("query").waitFor({ state: "detached" })
	assert.equal(await part("heading").textContent(), "Messages")
	await page.locator("#draft input").fill("Hi from the browser")
	await key("Enter")
	await part("spinner").waitFor()
	await commands()
	await key("Escape")
	await commands()
	await key("ArrowDown")
	await key("ArrowDown")
	await key("Enter")
	await part("query").waitFor({ state: "detached" })
	assert.equal(await part("heading").textContent(), "Keyboard shortcuts")
	await part("messages").click()
	await part("sent").waitFor()
	assert.equal(await part("sent").textContent(), "Hi from the browser")
	for (const [width, sidebar] of [
		[701, 204],
		[700, 68],
		[390, 390],
	]) {
		await page.setViewportSize({ width, height: 584 })
		await page.waitForFunction((w) => document.querySelector("#nav").clientWidth === w, sidebar)
	}
	await page.emulateMedia({ reducedMotion: "reduce" })
	await part("appearance").click()
	await commands()
	await key("Escape")
	assert.equal(await part("overlay").count(), 0)
	assert.deepEqual(errors, [])
	console.log(
		"Chromium: theme, completion, native input, send, close/reopen, responsive nav and reduced motion passed",
	)
} finally {
	await browser.close()
}
