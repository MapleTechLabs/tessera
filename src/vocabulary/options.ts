import { Schema } from "effect"

export const Platform = Schema.Literals(["web", "ios"])
export type Platform = typeof Platform.Type
