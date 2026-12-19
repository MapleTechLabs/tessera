import { chromium } from "playwright"
import { pathToFileURL } from "node:url"
import assert from "node:assert/strict"

const browser = await chromium.launch()
try {
	const page = await browser.newPage({ viewport: { width: 1250, height: 940 } })
	await page.goto(pathToFileURL("out/compare.html").href)
	const scrub = page.locator("#scrub")
	for (const frame of [0, 12, 43, 78, 83, 86, 107]) {
		await scrub.fill(String(frame))
		await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
		const images = await page
			.locator("img")
			.evaluateAll((images) => images.map((img) => [img.naturalWidth, img.naturalHeight]))
		assert.deepEqual(images, Array(4).fill([880, 584]))
		await page.screenshot({ path: "out/check-" + frame + ".png" })
	}
	await page.locator("#play").click()
	await page.waitForFunction(() => Number(document.getElementById("scrub").value) < 107)
	await page.locator("#play").click()
	assert.equal(await page.locator("#play").textContent(), "Play")
	console.log("Compare: four capture streams, scrub, replay and pause passed")
} finally {
	await browser.close()
}
