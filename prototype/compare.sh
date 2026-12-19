#!/bin/bash
# macOS. Run each window locally, with independent app state.
set -eu
open out/index.html
out/Tessera &
swift_pid=$!
rune/target/debug/slice-rune &
rune_pid=$!
bash compose/run.sh
wait "$swift_pid" "$rune_pid"
