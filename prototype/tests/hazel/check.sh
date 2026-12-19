#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${HAZEL_ROOT:?Set HAZEL_ROOT to a local Hazel repository}"
: "${SIMULATOR_ID:?Set SIMULATOR_ID to an iOS 26+ simulator UDID}"
ref=ee9d1d2bab77520dec9ba33898089fd4630827c6
mkdir -p out
tmp=$(mktemp -d "$PWD/out/HazelProbe.XXXXXX")
git -C "$HAZEL_ROOT" archive "$ref:apps/ios/HazelUI" Package.swift Sources Tests/HazelUITests \
  ':(exclude)Tests/HazelUITests/__snapshots__/**' | tar -xf - -C "$tmp"
bun tests/hazel/bundle.ts "$HAZEL_ROOT" "$ref" "$tmp"
bun tests/hazel/install.ts "$tmp"
echo "Prepared HazelUI at $tmp"
cd "$tmp"
xcodebuild -scheme HazelUI -derivedDataPath "$tmp/build" \
  -destination "platform=iOS Simulator,id=$SIMULATOR_ID" -parallel-testing-enabled NO test \
  -only-testing:HazelUITests/AdaptiveTests -only-testing:HazelUITests/NavigationTests \
  -only-testing:HazelUITests/OverlayPresentationTests
