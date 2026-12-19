// Run via bun scripts/style-audit.ts --apple on macOS.
import AppKit
import WebKit

typealias R = AuditTheme.Recipes
let badge = R.style(.primitive("badge"), options: ["style":"plain"], flags: ["pill"], sizeClass: .regular)
let stack = R.style(.primitive("stack"), flags: ["regularOnly"], sizeClass: .regular)
let dense = R.style(.extension("probe"), surface: .dense, sizeClass: .regular)
let chip = R.style(.extension("probe"), surface: .dense, part: "chip", partStates: ["chip":[.selected,.focusVisible]], sizeClass: .regular)
let fixed = R.style(.role("fixed"), states: [.hover], sizeClass: .regular)
let top = AuditTheme.Motion.binding(.primitive("sheet"), .exit, part: "panel", options: ["placement":"top"])
let panel = R.style(.primitive("menu"), role:"floatingMenu", part:"panel", sizeClass:.regular)
let cleared = R.style(.primitive("menu"), role:"floatingMenu", part:"panel", states:[.disabled], sizeClass:.regular)
let scoped = R.style(.primitive("menu"), role:"floatingMenu", surface:.dense, part:"panel", sizeClass:.regular)
precondition(scoped.material?.variant == .clear && scoped.material?.fallback.name == "surface")
let metrics = AuditTheme.text(.body, .regular, surface: .dense)
precondition(metrics.size == 17 && metrics.font == "mono" && metrics.weight == 600 && metrics.uppercase == true && metrics.numeric == true)
precondition(AuditTheme.Motion.binding(.extension("sheet"), .exit) != nil)
precondition(AuditTheme.Motion.binding(.extension("sheet"), .exit)?.motion.name == "fadeIn")
precondition(panel.material?.kind == .glass && panel.background == nil)
precondition(panel.material?.token == "floating" && panel.paddingStart == 5 && panel.radiusTopStart == 12)
precondition(panel.material?.useGlass(supported:true, reduceTransparency:false) == true)
precondition(panel.material?.useGlass(supported:true, reduceTransparency:true) == false)
precondition(panel.material?.useGlass(supported:false, reduceTransparency:false) == false)
precondition(cleared.material == nil && cleared.background != nil)
precondition(badge.paddingStart == 0 && stack.hidden != true)
precondition(dense.paddingStart == 5 && dense.transition == 0.075 && dense.maxWidth?.resolve(in:500) == 310)
precondition(chip.opacity == 0.42 && fixed.maxWidth == nil && top?.regular?.name == "dropOut")
precondition(R.style(.primitive("button"), role:"roomy", sizeClass:.regular).paddingStart == 32)
precondition(R.style(.primitive("button"), role:"busy", states:[.hover,.disabled], sizeClass:.regular).opacity == 1)
precondition(AuditTheme.Motion.binding(.primitive("sheet"), .exit, part:"panel", surface:.dense)?.motion.duration == 0.075)
print("Swift badge paddingStart", badge.paddingStart as Any, "stack hidden", stack.hidden as Any)
print("Swift dense paddingStart", dense.paddingStart as Any, "transition", dense.transition as Any, "maxWidth", dense.maxWidth as Any)
print("Swift chip opacity", chip.opacity as Any, "fixed hovered cap", fixed.maxWidth as Any, "top exit", top?.regular?.name as Any)
print("Swift roomy button", R.style(.primitive("button"), role: "roomy", sizeClass: .regular).paddingStart as Any)

// Use real computed styles, including :is(), media queries and cascade layers.
class Observer: NSObject, WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("""
        const misses = {}
        for (const badge of document.querySelectorAll('span')) {
            if (parseFloat(getComputedStyle(badge).paddingInlineStart) === Number(badge.dataset.expected)) continue
            const group = [badge.dataset.style, badge.dataset.size, badge.hasAttribute('data-pill')].join('/')
            misses[group] = (misses[group] || 0) + 1
        }
        const computed = id => getComputedStyle(document.getElementById(id))
        const text = computed("typography"), cleared = computed("clears")
        if (text.fontSize !== "17px" || text.fontFamily !== text.getPropertyValue("--ts-font-mono").trim() ||
            text.textTransform !== "uppercase" || text.fontVariantNumeric !== "tabular-nums" || text.fontWeight !== "600" ||
            cleared.fontSize !== "14px" || cleared.display !== "flex" || cleared.webkitLineClamp !== "none" ||
            cleared.whiteSpace !== "pre-wrap" || cleared.overflowX !== "auto" || cleared.overflowY !== "hidden") {
            throw Error("Unexpected text facets " + JSON.stringify([text.fontSize,text.fontFamily,text.getPropertyValue("--ts-font-mono"),text.textTransform,text.fontVariantNumeric,text.fontWeight,cleared.fontSize,cleared.display,cleared.webkitLineClamp,cleared.whiteSpace,cleared.overflowX,cleared.overflowY]))
        }
        const backdrop = style => style.backdropFilter || style.webkitBackdropFilter || 'none'
        const supports = (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)")) &&
            CSS.supports("color", "color-mix(in srgb, white, transparent)") &&
            matchMedia("(prefers-reduced-transparency: no-preference) and (forced-colors: none)").matches
        if (backdrop(computed("cleared")) !== 'none' || computed("cleared").backgroundColor !== computed("ordinary").backgroundColor ||
            computed("ordinary").backgroundColor === "rgba(0, 0, 0, 0)" ||
            (supports ? !backdrop(computed("glass")).includes("blur") : computed("glass").backgroundColor !== computed("ordinary").backgroundColor)) {
            throw Error("Unexpected material or fallback paint")
        }
        if (Object.keys(misses).length || document.querySelectorAll('span').length !== 720 ||
            computed('badge').paddingInlineStart !== '0px' || computed('stack').display !== 'flex' ||
            computed('role').paddingInlineStart !== '32px' || computed('dense').paddingInlineStart !== '5px' ||
            computed('dense').maxWidth !== '62%' || computed('glass').paddingInlineStart !== '5px') {
            throw Error("WebKit conformance failure " + JSON.stringify(misses))
        }
        JSON.stringify({
            width: innerWidth,
            probes: Array.from(document.querySelectorAll('div'), node => {
                const s = getComputedStyle(node)
                return [node.id, s.paddingInlineStart, s.display, s.maxWidth, s.transitionDuration]
            }),
            tested: document.querySelectorAll('span').length,
            mismatchesByStyleSizePill: misses
        })
        """) { result, error in
            guard let json = result as? String else {
                print(error as Any)
                exit(1)
            }
            print(json)
            exit(0)
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1100, height: 800))
let observer = Observer()
web.navigationDelegate = observer
let html = try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
web.loadHTMLString(html, baseURL: nil)
DispatchQueue.main.asyncAfter(deadline: .now() + 15) { exit(2) }
app.run()
