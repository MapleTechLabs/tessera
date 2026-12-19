import { chromium } from "playwright"
import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"
import { checkTraffic } from "./trace.mjs"

checkTraffic()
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
	const field = await page.locator("#draft input").elementHandle()
	const send = await part("send").elementHandle()
	const before = await send.evaluate((e) => getComputedStyle(e).backgroundColor)
	const idle = await page.evaluate(() => draw())
	assert.deepEqual([idle.put, idle.sample, idle.remove, idle.palette], [[], [], [], undefined])
	// Take a native button's intrinsic width before giving the slot its target.
	// Reading the moving indicator as input would create a layout feedback loop.
	const targetWidth = await page.evaluate(() => {
		const button = document.createElement("button")
		button.textContent = "Appearance"
		document.body.append(button)
		const width = button.offsetWidth
		button.remove()
		draw("measure:" + JSON.stringify([["anchor:appearance", [12, 96, width, 40]]]))
		return width
	})
	// CSS serializes the final width before the curve necessarily settles.
	// Wait for the host to park its frame loop before the next independent edit.
	const atRest = (width) =>
		page.waitForFunction(
			(w) => raf === 0 && document.querySelector("#indicator").style.width === w + "px",
			width,
		)
	await atRest(targetWidth)
	await page.evaluate(() => draw('measure:[["anchor:appearance",null]]'))
	await atRest(180)
	const tint = await page.evaluate(() =>
		draw("colors:" + JSON.stringify(["Iris", [["brand", 0x123456ff]]])),
	)
	assert.deepEqual([tint.put, tint.remove, tint.sample, tint.palette.revision], [[], [], [], 2])
	assert.equal(await send.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(18, 52, 86)")
	await part("theme:Tide").click()
	assert.equal(await field.evaluate((e) => e === document.querySelector("#draft input")), true)
	assert.notEqual(await send.evaluate((e) => getComputedStyle(e).backgroundColor), before)
	assert.equal(await send.evaluate((e) => e.style.backgroundColor), "var(--ink-brand)")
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
