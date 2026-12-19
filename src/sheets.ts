// The linkable subset. No selectors, functions or length strings survive linking.
export type Length = number | [fraction: number, offset: number, cap?: number]
export const rel = (fraction: number, offset = 0, cap?: number): Length =>
	cap == null ? [fraction, offset] : [fraction, offset, cap]
export const full = rel(1)
export type Box = [Length, Length, Length, Length]
export const box = (x: Length, y: Length, w: Length, h: Length): Box => [x, y, w, h]

type Bezier = [number, number, number, number]
export type Curve = { ms: number; bezier: Bezier } | { k: number; c: number }
export const time = (ms: number, bezier: Bezier = [0.23, 1, 0.32, 1]) => ({ ms, bezier })
export const spring = (k: number, c: number) => ({ k, c })
export type Color = string
export type Keyframes = {
	property: "turn" | "scale" | "opacity"
	ms: number
	repeat: "once" | "loop"
	stops: [offset: number, value: number][]
}
export type Style = {
	box?: Box
	follow?: string
	fromY?: number
	center?: boolean
	hidden?: boolean
	fill?: Color
	stroke?: Color
	ink?: Color
	radius?: number
	opacity?: number
	scale?: number
	turn?: number
	image?: string
	text?: string
	size?: number
	bold?: boolean
	align?: "center" | "start"
	inset?: number
	disabled?: boolean
	motion?: Partial<Record<"bounds" | "scale" | "turn" | "opacity" | "fill", Curve>>
	animation?: Keyframes
}
export type Rule = { all: string[]; set: Style }
export const when = (test: string | string[], set: Style): Rule => ({
	all: typeof test === "string" ? [test] : test,
	set,
})
export const style = (base: Style, ...conditions: Rule[]) => [when([], base), ...conditions]
export type Slot = {
	id: string
	parent?: string
	region?: string
	decorative?: boolean
	selected?: string
	action?: string
	label?: string
	input?: string
	presence?: { enter: Curve; exit: Curve }
	rules: Rule[]
}
function validateCurve(curve: Curve) {
	if ("k" in curve) {
		if (![curve.k, curve.c].every((n) => Number.isFinite(n) && n > 0)) throw Error("Invalid spring")
	} else if (
		!Number.isFinite(curve.ms) ||
		curve.ms < 0 ||
		!curve.bezier.every(Number.isFinite) ||
		curve.bezier[0] < 0 ||
		curve.bezier[0] > 1 ||
		curve.bezier[2] < 0 ||
		curve.bezier[2] > 1
	) {
		throw Error("Invalid timing curve")
	}
}

/** Unit mass. The period is the undamped period, bounce = 1 - damping ratio. */
export function response(ms: number, bounce = 0) {
	const omega = (2000 * Math.PI) / ms
	const physics = spring(omega * omega, 2 * omega * (1 - bounce))
	validateCurve(physics)
	return physics
}

export function link(slots: Slot[], assets: Record<string, string> = {}) {
	const seen = new Set<string>()
	for (const { id, parent, rules, presence } of slots) {
		if (presence) {
			validateCurve(presence.enter)
			validateCurve(presence.exit)
		}
		if (seen.has(id)) throw Error("Duplicate binding " + id)
		if (parent && !seen.has(parent)) throw Error("Unbound parent " + parent)
		for (const { set } of rules) {
			for (const curve of Object.values(set.motion ?? {})) validateCurve(curve)
			if (set.animation) {
				const { ms, stops } = set.animation
				if (
					!(ms > 0 && Number.isFinite(ms)) ||
					stops[0]?.[0] !== 0 ||
					stops.at(-1)?.[0] !== 1 ||
					stops.some(
						([t, v], i) =>
							!Number.isFinite(t) || !Number.isFinite(v) || (i > 0 && t <= stops[i - 1][0]),
					)
				)
					throw Error("Invalid keyframes for " + id)
			}
			if (set.follow && !seen.has(set.follow)) throw Error("Unbound reference " + set.follow)
			if (set.image && !assets[set.image]) throw Error("Unbound asset " + set.image)
		}
		seen.add(id)
	}
	return { version: 3 as const, slots }
}
