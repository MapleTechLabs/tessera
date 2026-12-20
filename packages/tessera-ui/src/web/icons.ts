import {
	bindWebIcons,
	emptyWebIcons,
	glyph,
	makeWebIcons as makeCoreWebIcons,
	svg,
	WebIcons,
	webIconsLayer as coreWebIconsLayer,
	type WebIconsService,
} from "@mapletechlabs/tessera/web/icons"
import type { Layer } from "effect"
import type { IconName } from "../vocabulary/options.ts"

export type IconArtwork = Partial<Record<IconName, string>>

export { bindWebIcons, emptyWebIcons, glyph, svg, WebIcons, type WebIconsService }

export const makeWebIcons = (artwork: IconArtwork = {}): WebIconsService => makeCoreWebIcons(artwork)

/** Scoped layer providing `WebIcons` in `Context` and binding it for DOM primitives until scope close. */
export const webIconsLayer = (
	artwork: IconArtwork,
	options?: { readonly document?: Document | undefined },
): Layer.Layer<never> => coreWebIconsLayer(artwork, options)
