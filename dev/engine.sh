#!/bin/bash
# Builds the voice's engine for this computer, so that the test server can speak too. Run voice/get.sh first.
# Needs curl, a C compiler and a JDK (JAVA_HOME, or the one javac belongs to). x86-64 Linux only.
set -euo pipefail
cd "$(dirname "$0")/.."
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS || true
V=1.23.2 GET=out/get N=onnxruntime-linux-x64-1.23.2 J=${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")}
[ -s $GET/engine-linux.tgz ] || curl -fsSL --retry 3 -o $GET/engine-linux.tgz https://github.com/microsoft/onnxruntime/releases/download/v$V/$N.tgz
rm -rf out/engine-linux; mkdir -p out/engine-linux/{jni,lib,src}
tar -xzf $GET/engine-linux.tgz -C out/engine-linux
tar -xzf $GET/engine-source.tar.gz -C out/engine-linux/src --strip-components=5 onnxruntime-$V/java/src/main/native
tar -xzf $GET/engine-source.tar.gz -C out/engine-linux --strip-components=1 onnxruntime-$V/include
javac --release 8 -Xlint:-options -nowarn -h out/engine-linux/jni -d out/engine-linux/jni/classes $(find out/engine/src -name "*.java" ! -name package-info.java) 2>&1 | grep -v "^Note:" || true
echo "#define ORT_VERSION \"$V\"" > out/engine-linux/jni/onnxruntime_config.h
cp out/engine-linux/$N/lib/libonnxruntime.so.$V out/engine-linux/lib/libonnxruntime.so; ln -sf libonnxruntime.so out/engine-linux/lib/libonnxruntime.so.1
cc -shared -fPIC -O2 -w -I"$J/include" -I"$J/include/linux" -Iout/engine-linux/jni -Iout/engine-linux/include -Iout/engine-linux/include/onnxruntime/core/session \
  $(ls out/engine-linux/src/*.c | grep -v Training) -Lout/engine-linux/lib -lonnxruntime -Wl,-rpath,'$ORIGIN' -o out/engine-linux/lib/libonnxruntime4j_jni.so
ls -la out/engine-linux/lib
