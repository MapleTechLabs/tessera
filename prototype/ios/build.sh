#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# The resource paths need to exist before XcodeGen creates the project.
bun run link
bun ios/icon.ts
xcodegen generate --spec ios/project.yml
xcodebuild -quiet -project ios/TesseraMobile.xcodeproj -scheme TesseraMobile \
  -configuration Release -destination "generic/platform=${1:-iOS Simulator}" \
  -derivedDataPath "$PWD/out/ios" CODE_SIGNING_ALLOWED=NO build
