import { defineConfig } from "vitest/config"

// Files in a worker share loaded modules: importing them again per file took longer than the tests.
export default defineConfig({ test: { isolate: false } })
