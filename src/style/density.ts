/** Stack and grid share both axes of the same density scale. */
export const density = {
	default: "regular",
	values: {
		tight: { root: { gap: "0.5", rowGap: "0.5" } },
		snug: { root: { gap: "1.5", rowGap: "1.5" } },
		compact: { root: { gap: "2", rowGap: "2" } },
		cozy: { root: { gap: "3", rowGap: "3" } },
		regular: { root: { gap: "4", rowGap: "4" } },
		relaxed: { root: { gap: "6", rowGap: "6" } },
		none: { root: { gap: "0", rowGap: "0" } },
		loose: { root: { gap: "5", rowGap: "5" } },
	},
} as const
