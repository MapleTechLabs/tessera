import { Resvg } from "@resvg/resvg-js"

// Tiny illustrations are rasterized once. Hosts only need their native PNG decoder.
function png(w: number, h: number, body: string) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}"
    viewBox="0 0 ${w} ${h}">${body}</svg>`
	return new Resvg(svg).render().asPng().toString("base64")
}
function tile(a: string, b: string, path: string) {
	return png(
		32,
		32,
		`<linearGradient id="t" x2=".28" y2="1">
    <stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <rect width="32" height="32" rx="9" fill="url(#t)"/>
    <path d="${path}" fill="none" stroke="#fff" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>`,
	)
}
function landscape(colors: string[], x: number, flip: boolean) {
	const [sky, horizon, sun, far, middle, near, shore] = colors
	return png(
		180,
		90,
		`<defs><linearGradient id="s" x2="0" y2="1">
    <stop stop-color="${sky}"/><stop offset=".68" stop-color="${horizon}"/>
    <stop offset="1" stop-color="${middle}"/></linearGradient>
    <clipPath id="frame"><rect width="180" height="90" rx="10"/></clipPath></defs>
    <g clip-path="url(#frame)">
    <rect width="180" height="90" fill="url(#s)"/>
    <circle cx="${x}" cy="32" r="15" fill="${sun}"/>
    <g transform="${flip ? "translate(180 0) scale(-1 1)" : ""}">
      <path d="M0 39 Q20 31 51 46 T102 42 Q133 20 180 33 V55 H0" fill="${far}"/>
      <path d="M0 23 Q23 28 48 43 T103 57 L0 60" fill="${middle}"/>
      <path d="M180 31 C142 27 123 61 48 62 L180 65" fill="${near}"/>
      <path d="M0 41 Q21 45 45 62 Q49 66 64 67 L0 69" fill="${near}"/>
      <path d="M0 58 C26 59 51 80 134 76 Q163 75 180 81 V90 H0" fill="${shore}"/>
      <path d="M180 61 Q169 62 146 69 T86 71 Q119 73 180 74" fill="${shore}"/>
    </g></g>`,
	)
}
export const mark = `<g transform="translate(18 18)">
    ${["#8663fc", "#6646eb", "#ad92ff", "#7849ff"]
		.map(
			(fill, i) =>
				`<path transform="rotate(${i * 90})" d="M1 -16 Q1 -18 3 -17 Q16 -13 16 -1 H1Z" fill="${fill}"/>`,
		)
		.join("")}</g>`
export const art = {
	mark: png(36, 36, mark),
	appearance: tile(
		"#b08aff",
		"#6334db",
		"M24 15a8.5 8.5 0 1 0-9 10c6 0-2-8 5-7q4 0 4-3Z M12 13h.2 M16 11h.2 M20 13h.2 M11 17h.2",
	),
	messages: tile("#74c7ff", "#1671ed", "M8 15a8 7 0 1 1 5 6.5L9 24l1-4Q8 18 8 15Z M12 14h8 M12 17h5"),
	keyboard: tile(
		"#ffab72",
		"#fc603d",
		"M9 10H23Q25 10 25 12V20Q25 22 23 22H9Q7 22 7 20V12Q7 10 9 10Z M11 14h.1 M16 14h.1 M21 14h.1 M13 18h6",
	),
	commands: tile(
		"#9395a5",
		"#545862",
		"M12 19h8v-6h-8v6m0 0v2a2 2 0 1 1-2-2h2m8 0h2a2 2 0 1 1-2 2v-2m0-6v-2a2 2 0 1 1 2 2h-2m-8 0h-2a2 2 0 1 1 2-2v2",
	),
	Iris: landscape(
		["#8170df", "#ffcabe", "#fff0d6", "#c79ae0", "#9272db", "#5443af", "#32236c"],
		111,
		false,
	),
	Tide: landscape(["#45adca", "#fff7c0", "#fff8da", "#81c2bf", "#4a9eb2", "#146785", "#0a3857"], 67, true),
	Ember: landscape(
		["#ed847e", "#ffcf7e", "#fff1c1", "#fa946e", "#e66147", "#a43845", "#5d243a"],
		87,
		false,
	),
	spinner: png(
		20,
		20,
		'<path d="M10 2 A8 8 0 1 1 2 10" stroke="white" fill="none" stroke-linecap="round" stroke-width="2.5"/>',
	),
}
