#!/bin/bash
set -eu
swiftc -parse-as-library -O -import-objc-header swift/bridge.h swift/Host.swift swift/Mac.swift swift/Smoke.swift \
    -L player/target/release -ltessera_slice -o out/Tessera
install_name_tool -change "$(otool -D player/target/release/libtessera_slice.dylib | tail -1)" \
    '@executable_path/../player/target/release/libtessera_slice.dylib' out/Tessera
codesign --force --sign - out/Tessera
