# Agent evals

Real mistakes coding agents made in this repo, rewritten as small tasks. Each case gives Claude Code a past commit and a request, then grades the code it leaves behind.

```sh
bun evals/run.ts                                          # every case, once without and once with our instructions
bun evals/run.ts --case number-step --runs 3              # one case, three times
bun evals/run.ts --context repo --context my-idea         # compare two sets of instructions
```

You need macOS and the `claude` CLI, signed in. Runs use that login, not an API key, and count against its usage limit.

Agents run with permission checks off, so `sandbox-exec` limits them. They can write only to a temporary folder that holds a copy of the repo and its own copy of every package. They can still read most files and use the network. SwiftPM starts a sandbox of its own, which macOS does not allow inside this one, so an agent has to use `swift test --disable-sandbox`.

## What to edit

| To change | Edit |
|---|---|
| The instructions, skills and tools agents get here | `AGENTS.md`, `CLAUDE.md`, `.claude/` and `.mcp.json` at the repo root (context `repo`) |
| An alternative to try | The same files in `evals/contexts/<name>/`, plus an optional `system.md` that is added to the system prompt |
| A task | `cases/<name>/prompt.md` |
| How it is graded | `cases/<name>/grade.ts`, a vitest file that runs inside `packages/tessera-kit/src`, and `checks` in `case.json` |

The context `none` has no instructions. Settings and MCP servers of whoever runs the eval are left out, so scores can be compared between machines.

## Cases

`failure` in each `case.json` says what went wrong. The agent never sees it, nor the commits that came later.

To add a case, start from the parent of a commit that fixed a mistake. If a later commit solves the task as the prompt asks, add it as `fix`. Then run `bun evals/run.ts --verify --case <name>`: the grader must fail at the start and pass on the fix. Test behaviour rather than one way of writing the code. This repo is public: describe the mistake in your own words and never paste from a transcript.

## Options

`--runs` and `--jobs` set how often each case runs and how many run at once (2). `--model` and `--effort` pick the model. `--wrap <command>` puts a command, such as a machine-wide limiter, in front of every `bun`, `npx`, `swift` and `xcodebuild` an agent starts. Scripts start `bun` again, so a wrapper that takes a lock must let commands inside its own command through. `--keep` keeps the temporary copies.

Transcripts, diffs and `results.json` go to `evals/out/`, which is ignored by git. Scores vary between runs, so use at least `--runs 3` before trusting a difference.
