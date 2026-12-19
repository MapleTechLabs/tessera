#!/bin/bash
set -eu
if [ -z "${JAVA_HOME:-}" ] && [ -d /opt/homebrew/opt/openjdk@21 ]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
fi
if command -v gradle >/dev/null; then
  runner=gradle
else
  cached=("$HOME"/.gradle/wrapper/dists/gradle-8.10.1-bin/*/*/bin/gradle)
  runner=${cached[0]}
  if [ ! -x "$runner" ]; then echo "Install Gradle 8.10.1 and JDK 21 to run Compose." >&2; exit 1; fi
fi
exec "$runner" --console=plain -p compose run "$@"
