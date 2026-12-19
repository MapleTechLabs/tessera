import { Resvg } from "@resvg/resvg-js"
import { mkdirSync, writeFileSync } from "node:fs"
import { mark } from "../app/art"

const catalog = "out/Mobile.xcassets"
const folder = catalog + "/AppIcon.appiconset"
const info = { author: "xcode", version: 1 }
mkdirSync(folder, { recursive: true })
writeFileSync(catalog + "/Contents.json", JSON.stringify({ info }))
const images = [{ idiom: "universal", platform: "ios", size: "1024x1024", filename: "Tessera.png" }]
writeFileSync(folder + "/Contents.json", JSON.stringify({ info, images }))
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-6 -6 48 48">
  <rect x="-6" y="-6" width="48" height="48" fill="#faf9ff"/>${mark}</svg>`
writeFileSync(folder + "/Tessera.png", new Resvg(svg).render().asPng())
