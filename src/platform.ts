/**
 * Whether this script draws with the system's own controls: it runs in `TesseraScript`, and not in a browser or on a
 * server. Swift is there before the script's first line, so the answer never changes.
 */
export const drawsNatively = (): boolean => "__tessera" in globalThis
