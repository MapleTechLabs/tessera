import { Schema } from "effect"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { Content } from "../../../packages/tessera-ui/src/vocabulary"

// Read the actual Hazel tab descriptors from the pinned revision without booting its backend.
// Only the static metadata crosses this boundary. Route factories stay in Hazel.
const [repo, revision, tmp] = process.argv.slice(2)
assert(repo && revision && tmp, "Expected a Hazel checkout, revision and output directory")
const source = execFileSync(
	"git",
	["-C", repo, "show", `${revision}:apps/shared-screens/src/app/screens.ts`],
	{ encoding: "utf8" },
)
const table = source.split("export const TABS = [")[1]?.split("] as const")[0]
assert(table, "Missing Hazel tab descriptors")
const tabs = Array.from(
	table.matchAll(/id: "([^"]+)",\s*label: "([^"]+)",\s*icon: "([^"]+)"/g),
	([, id, label, icon]) => Schema.decodeUnknownSync(Content.Tab)({ id, label, icon }),
)
assert.deepEqual(
	tabs.map((t) => t.id),
	["home", "dms", "activity", "more"],
)

const read = (file: string) =>
	execFileSync("git", ["-C", repo, "show", `${revision}:${file}`], { encoding: "utf8" })
writeFileSync(
	join(tmp, "globals.ts"),
	read("packages/client-data/src/platform/jsc/runtime-shims.ts") + "\ninstallRuntimeShims()\n",
)
writeFileSync(join(tmp, "settings.ts"), read("apps/shared-screens/src/my-settings/components.ts"))
writeFileSync(
	join(tmp, "entry.ts"),
	`import "./globals"
	import * as settings from "./settings"
	import { mount } from ${JSON.stringify(resolve("tests/hazel/fixture.ts"))}
	mount(${JSON.stringify(tabs)}, settings)`,
)
execFileSync(
	"bun",
	[
		"build",
		join(tmp, "entry.ts"),
		"--format=iife",
		"--target=browser",
		"--outfile",
		join(tmp, "Tests/HazelUITests/JS/v3.js"),
	],
	{ stdio: "inherit" },
)
