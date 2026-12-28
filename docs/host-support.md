# What each host draws

The web host draws HTML elements and the Apple one SwiftUI views. An app of `TesseraScript` also has [the system's own controls](native-app.md#the-systems-own-controls), such as buttons, pickers, rows, switches and alerts, without any registration.

Neither is a promise about screen readers. Try your own screens with the keyboard, with VoiceOver and with larger text before you ship.

For pages from a server, focus and lists under a search field in a browser, see [A web app](web-app.md).

## Where the SwiftUI host differs

The Swift package lays boxes out by the web's flex and grid rules and paints them in the web's order. The Swift tests compare 250 random layouts with the same ones measured in a browser (`scripts/layout-cases.ts`). What differs on purpose, or because SwiftUI has nothing for it:

- **Pins** are placed in the element's parent. On the web that is the nearest positioned ancestor, so give the parent `position: relative` there. `alignSelf` does nothing for a pinned element.
- **Percentages of a height** work wherever the parent has got a height, also from its own content. CSS ignores them there.
- **Sideways scrolling** runs on to the edge of the screen instead of being cut off at the box, unless the box paints a background, border or shadow.
- **Long lists**: a column or grid with more than 8 children makes them as they come near the screen. One with a child that may be pinned makes all of them. Give the list a scrolling ancestor.
- **Drawings**: boxes, words, icons and `data:` pictures that nobody can press, focus or scroll are drawn together in one canvas, up to 80 elements at a time, since a SwiftUI view for each costs many times as much. They are laid out as before, and VoiceOver reads each text. Pressables, inputs, pictures from the web and elements of your own stay views in their place. A view in a drawing lies over it, so a box that covers, fades or cuts off one is a view too.
- **Large pages** are drawn a screenful at a time: what one sees first, and the rest as soon as the main thread has nothing else to do.
- **Corners** are continuous unless the style says `cornerShape: "round"`.
- **Text** follows the text size of the device, line heights and spacing included. Limit it with SwiftUI's `dynamicTypeSize`. Before iOS 26 and macOS 26 there is no exact line height, so one is made from line spacing.
- **`textWrap: "pretty"`** wraps as usual.
- **A box with `modal`** is a sheet as high as its content, which on iPhone and iPad scrolls once it is higher than the screen. On macOS it does not scroll, so give a high one a scroller of its own. It opens even while the row it stands in is far out of view. One inside a registered view opens only while that view is on screen. A sheet keeps its last content while it closes.
- **Images** are PNG, JPEG and whatever else the system reads, and SVG with shapes, fills, lines and transforms. SVG text, gradients, filters and style sheets are left out. All of it works from a web address and from a `data:` one. A picture in a scroller loads when it comes near the screen.
- **Inputs** of one line are about 20 letters wide where the style gives no width, like the web's.
- **Links**: `host.onLink` gets the address of a pressed `href`, to hand the app's own pages to its router. The system opens what it does not take.
- **Focus** in `focus`, `focusVisible` and `focusWithin` styles is the keyboard's. A style that comes with the focus cannot hide the element. A list of more than 8 children with an input in it makes all of them, since an input that is taken away loses the focus.
- **Commands to a ref**: `focus` and `blur` work on an input that takes text, so not on one of the kind `range`, `date`, `dateTime`, `time` or `file`, and `scrollTo` with `to` or `page` on what scrolls. `select`, `measure` and `scrollTo` with a `key` fail as "unsupported", as does any command to an element of your own.
- **Tabs and pages**: `ts:tabs`, `ts:stack` and `ts:screen` are the system's own bars and stacks. See [An iPhone app](native-app.md#tabs-pages-and-back).
- **Colour schemes**: a theme with a `colorScheme` overrides the device's for everything inside of it, system controls included.
- **Not drawn**: `selectionBackground`, `selectionColor`, `scrollPadding`, `overflowWrap` and motion bindings. A debug build logs each one once, and also every element no view is registered for.
