/** The files behind the last `files` event of an input, which itself says only how many there were. */
let held: ReadonlyArray<File> = []

/** Keeps `files` until `takeFiles` reads them. Newer ones replace them. */
export const holdFiles = (files: Iterable<File>) => {
	held = [...files]
}

/** The files that were picked, dropped or pasted last. They are given out once. */
export const takeFiles = (): ReadonlyArray<File> => {
	const files = held
	held = []
	return files
}
