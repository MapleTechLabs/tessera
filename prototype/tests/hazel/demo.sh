#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
archive="${1:?Pass the prepared HazelUI package directory}"
mkdir -p "$archive/Demo"
cp tests/hazel/{Demo.swift,project.yml} "$archive/Demo"
cd "$archive/Demo"
xcodegen generate
xcodebuild -quiet -project HazelProbe.xcodeproj -scheme HazelProbe -configuration Debug \
  -derivedDataPath "$PWD/build" -destination "generic/platform=iOS Simulator" \
  CODE_SIGNING_ALLOWED=NO ARCHS=arm64 build
