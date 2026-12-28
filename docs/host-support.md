# Tessera UI host support

These are the default shared components. The web host uses HTML controls and the Apple host uses SwiftUI. The matrix describes the implementation and its limits. It does not certify screen-reader compatibility. Test your own screens with keyboard navigation, VoiceOver and larger text sizes before shipping.

An app of `TesseraScript` has the system's buttons, pickers, rows, switches, steppers, search field and alerts without any registration. See [The system's own controls](native-app.md#the-systems-own-controls). For another platform-specific view, such as a date picker, provide the matching host service and register the Apple view as shown in the [quickstart](examples/Preferences.ts). The legacy renderer has its own behavior.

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

| Component | Web | SwiftUI | Interaction and accessibility |
| --- | --- | --- | --- |
| ActionBar | Inline panel | Stack | The screen controls visibility and dismissal. |
| Avatar | Image or initials | Image or initials | The name labels the image. A press handler adds a button. |
| AvatarStack | Horizontal flex | Horizontal stack | Overflow is a text count. |
| Badge | Inline label | Stack | Give icons a visible text label when they convey status. |
| Banner | Panel | Stack | Optional dismiss button. No automatic alert announcement. |
| Button | Button | Button | Both hosts honor the disabled state and use the label as the name. |
| Chart | Scrollable bars | Scrollable bars | Each point exposes a label with the series values. Lines and areas use bars. |
| ChoiceGroup | Named group | Grid | Each option is a selectable button. Use Tab to move between web options. |
| CodeBlock | Text with optional scroll | Text with optional scroll | The screen handles copy requests. |
| ContextMenu | Disclosure | Disclosure group | Open Actions explicitly. Web supports arrow navigation. |
| DatePicker | Date or time input | DatePicker | Both hosts send formatted values. Clearing an Apple picker leaves a date visible. |
| Dialog | Modal dialog | Sheet | The screen handles dismissal and provides the title. |
| Disclosure | Button and content | Button and content | Expanded state follows the model and is exposed to assistive technology. |
| Divider | Line or label | Line or label | Decorative unless labeled. |
| DropZone | File input | File importer | Both send a count. Apple apps receive URLs through onFiles. |
| EmptyState | Panel | Stack | Supply a title and an action when recovery is possible. |
| Frame | Flex panel | Stack | Footer follows body content. |
| Grid | CSS grid | LazyVGrid | Explicit column counts are supported. Auto layout defaults to two columns. |
| Heading | Heading role with level | Header trait | The web host exposes the numeric level. |
| Heatmap | Seven-column grid | Seven-column grid | Each day is a button with the supplied day label. |
| Icon | Mask | Template image | Decorative. Label its enclosing control. |
| IconTile | Padded icon | Padded icon | A press handler adds a named button. |
| Image | Image | Cached picture, inline SVG or PNG | Set alternative text or use an empty string for decoration. |
| Item | Button or link | Button | Trailing actions are separate controls. Long press uses the web context menu event. |
| Lightbox | Modal dialog | Sheet | Previous, Next and Close buttons. Gesture zoom requires a specialized renderer. |
| Link | Anchor | Button with URL fallback | A press handler takes over navigation. |
| List | Vertical scroll | ScrollView | Reordering uses move buttons. The screen handles refresh and edge events. On macOS 15, an element that a registered view puts into a `VStack` of its own may lose its `@State` once its row in a long list is far out of view. `TesseraLayout` keeps it. |
| ListDivider | Label | Label | Provide the separator text or use the unread marker. |
| Menu | Disclosure | Disclosure group | Web supports arrows, Home, End and Escape. Use UiMenu for a native popup. |
| Navigation | Active page | Active page | Back sends the target depth. The screen manages history. |
| Popover | Modal dialog | Sheet | The anchor and dismiss action are separate. |
| Progress | Percentage bar | Percentage bar | Supply a label for visible percentage text. |
| Property | Label and content | Label and content | Label the underlying field as well. |
| RichText | Text runs and buttons | Text runs and buttons | Mention, link and code actions go to the screen. |
| Screen | Header and content | Header and content | Back and breadcrumb actions are driven by the model. |
| Scroll | Overflow container | ScrollView | Supports one axis at a time. |
| SearchField | Text input | TextField | The web host intercepts configured chords. A visible button accepts completion on both hosts. |
| Section | Optional collapse button | Optional collapse button | The model owns collapse state and row order. |
| Select | Disclosure and buttons | Disclosure group | The screen filters search results. Web arrows skip disabled choices. |
| Sheet | Modal dialog | Sheet | Persistent sheets block user cancellation. Provide an explicit completion action. |
| Slider | Range input | Slider | Supply a label, bounds and a positive step. |
| Spacer | Flexible box | Spacer | Decorative layout element. |
| SplitView | Horizontal flex | Horizontal stack | An optional slider sends requested detail widths to the screen. |
| Stack | Flex layout | Stack | Reflow uses the regular size class. |
| StatTile | Label and value | Label and value | A press handler or link makes the summary interactive. |
| Stepper | Numbered steps | Numbered steps | Displays progress. The screen chooses the current step. |
| TabBar | Selected buttons or links | Selected buttons | Each tab is independently focusable. The screen handles switching and order. |
| Table | Table and column header roles | Stack of rows | Sortable headers expose direction on web. The screen sorts the rows. |
| TableCell | Cell role | Labeled box | The column name provides context. |
| TableRow | Row role | Horizontal stack | Selection and row actions have independent buttons. |
| Text | Span | Text | Use Heading for navigable headings. |
| TextArea | Textarea | Multiline TextField | Both preserve local drafts across model replacements. |
| TextField | Input | TextField or SecureField | Errors and descriptions are announced as hints. Web also exposes invalid state. |
| Toast | Status region | Inline panel | The screen controls lifetime and dismissal. |
| Toggle | Toggle button | Selectable button | Both expose a mixed state. Use UiToggle for an Apple switch. |
| Tooltip | Title attribute | Accessibility hint | Keep essential information in visible content. |
