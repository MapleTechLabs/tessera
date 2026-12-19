#!/bin/bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$SRCROOT/.."
case "$PLATFORM_NAME" in
  iphonesimulator) target=aarch64-apple-ios-sim ;;
  iphoneos) target=aarch64-apple-ios ;;
  *) exit 1 ;;
esac
bun run link
bun ios/icon.ts
cargo rustc --locked --release --manifest-path player/Cargo.toml --target "$target" --crate-type staticlib
cp "player/target/$target/release/libtessera_slice.a" "$BUILT_PRODUCTS_DIR/"
