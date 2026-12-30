#!/bin/bash
# Gets what the built-in voice needs and is too big to keep in Git: the Kokoro voice network (Apache 2.0) and
# ONNX Runtime, the engine that runs it (MIT). Leaves them in out/voice and out/engine, where build.sh looks.
# Needs curl, unzip, javac and Python with numpy and onnx.
set -euo pipefail
cd "$(dirname "$0")/.."
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS || true
V=1.23.2 GET=out/get
KOKORO=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
mkdir -p $GET
fetch() { [ -s "$GET/$2" ] || { echo "- $2"; curl -fsSL --retry 3 -o "$GET/$2.part" "$1" && mv "$GET/$2.part" "$GET/$2"; }; }
fetch $KOKORO/kokoro-v1.0.onnx kokoro.onnx
fetch $KOKORO/voices-v1.0.bin voices.bin
fetch https://github.com/csukuangfj/onnxruntime-libs/releases/download/v$V/onnxruntime-android-$V.zip engine-android.zip
fetch https://github.com/microsoft/onnxruntime/archive/refs/tags/v$V.tar.gz engine-source.tar.gz
(cd $GET && sha256sum -c ../../voice/sums.txt)

[ -s out/voice/deus.onnx ] || python3 voice/model.py $GET/kokoro.onnx $GET/voices.bin out/voice

# The engine's Java part, compiled for Android's older tools: they don't know the short way of writing functions,
# which it uses in four places.
rm -rf out/engine; mkdir -p out/engine/src out/engine/classes out/engine/lib/arm64-v8a
tar -xzf $GET/engine-source.tar.gz -C out/engine/src --strip-components=5 onnxruntime-$V/java/src/main/java onnxruntime-$V/java/src/main/android
S=out/engine/src
python3 -I - $S <<'PY'
import pathlib, sys
root = pathlib.Path(sys.argv[1])
def edit(name, old, new):
    f = next(root.rglob(name)); s = f.read_text()
    assert s.count(old) == 1, name
    f.write_text(s.replace(old, new))
edit('TensorInfo.java', '''Arrays.stream(dimensionNames)
                  .map(
                      a -> {
                        if (a.isEmpty()) {
                          return "\\"\\"";
                        } else {
                          return a;
                        }
                      })
                  .collect(Collectors.joining(","))''', 'String.join(",", dimensionNames)')
edit('StringConfigProviderOptions.java', '''return options.entrySet().stream()
        .map(e -> e.getKey() + "=" + e.getValue())
        .collect(Collectors.joining(";", "", ";"));''', '''StringBuilder all = new StringBuilder();
    for (Map.Entry<String, String> e : options.entrySet()) {
      all.append(e.getKey()).append('=').append(e.getValue()).append(';');
    }
    return all.toString();''')
for name in ('OrtCUDAProviderOptions', 'OrtTensorRTProviderOptions'):
    edit(name + '.java', '() -> create(getApiHandle())', '''new OrtProviderSupplier() {
      @Override
      public long create() throws OrtException {
        return %s.create(getApiHandle());
      }
    }''' % name)
PY
javac --release 8 -Xlint:-options -nowarn -d out/engine/classes $(find $S -name "*.java" ! -name package-info.java) 2>&1 | grep -v "^Note:" || true
unzip -qo -j $GET/engine-android.zip "jni/arm64-v8a/*.so" -d out/engine/lib/arm64-v8a
echo "voice: $(du -sh out/voice | cut -f1), engine: $(du -sh out/engine/lib | cut -f1)"
