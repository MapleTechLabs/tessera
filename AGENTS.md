# Working on Tessera

One typed screen renders on two hosts: the web (`src/web`) and SwiftUI (`Sources/Tessera`). Components in `packages/tessera-kit` and `packages/tessera-ui` are built from five primitives: `box`, `text`, `pressable`, `image` and `input`.

## Checks

- `bun run check` runs everything CI runs except the Swift jobs. While working, use `bunx tsc --noEmit` and `bunx vitest run <file>`.
- If you touch `Sources/`, run `swift test`. If you touch what the Swift generator emits, also run `bun scripts/style-audit.ts --apple`.
- The typecheck does not cover `docs/site`, `docs/examples` or `prototype`. An option that no longer exists is ignored there without an error. After changing a public name or option, search the whole repo for the old one, including the text of the docs, and run `bun run docs` and `bun run docs:kit`.

## Before you call it done

Reviews of this repo keep finding the same kinds of mistakes. The reported case works, and the one next to it is broken. Test these in the same change:

- **Numbers:** a fix for one size of number often breaks another. Try whole numbers near `Number.MAX_SAFE_INTEGER`, large values with a decimal, large steps, and values small enough to print with an exponent, like `2e-7`. Fixed precision (`toPrecision(15)`, a constant epsilon) fails some of them.
- **Roles:** assistive technology ignores roles inside a button. Never wrap a `cell`, `heading` or other control in a `pressable`; put the `pressable` inside it. Every row needs one cell per column header, including rows that can be pressed.
- **Overlapping controls:** when something covers an area to make it clickable, the buttons, inputs and `details` menus already in that area must still get their own clicks, and an open menu must stay on top.
- **Escape and focus:** try each popup with another dialog open inside it and with a dialog around it. Only the innermost one closes. Focus returns to whatever opened the popup, so every trigger needs `expanded`, including the one for `ContextMenu`.
- **The other host:** SwiftUI ignores web positioning such as `pin`, `inset` and `zIndex`. When a change relies on them, check `Sources/Tessera` and say in your summary what happens on Apple platforms.

Add a test that fails without your change for each of these that applies.
