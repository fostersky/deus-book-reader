#!/bin/bash
# Runs the app's real Android classes on stand-ins for Android itself, with the files that are in the built app:
#   run.sh <android.jar> [app.apk] [address of dev/gutenberg.mjs] [folder with sound files]
# Needs out/engine and out/engine-linux (voice/get.sh, dev/engine.sh).
set -e
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS || true
APK=$(realpath "${2:-$(dirname "$0")/../../out/DeusBookReader.apk}"); cd "$(dirname "$0")"; JAR=${1:-$ANDROID_JAR}; O=/tmp/shell; rm -rf $O/app $O/fake $O/test $O/gen; mkdir -p $O/{gen,app,fake,test}
X="--add-exports java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED"
javac -nowarn $X -d $O/gen gen/Mockable.java 2>/dev/null; [ -s $O/mock.jar ] || java $X -cp $O/gen Mockable "$JAR" $O/mock.jar
javac -source 8 -target 8 -Xlint:-options -nowarn -bootclasspath "$JAR" -classpath "$JAR:../../out/engine/classes" -d $O/app ../../android/java/app/deus/reader/*.java 2>&1 | grep -v "^Note" || true
javac -nowarn -cp $O/mock.jar -d $O/fake $(find fake -name "*.java") 2>&1 | grep -v "^Note" || true
javac -nowarn -cp $O/fake:$O/app:../../out/engine/classes:$O/mock.jar -d $O/test test/app/deus/reader/ShellTest.java 2>&1 | grep -v "^Note" || true
java -Dapk="$APK" -Dgutenberg="${3:-}" -Dsounds="${4:-}" -Donnxruntime.native.path=../../out/engine-linux/lib -cp $O/test:$O/fake:$O/app:../../out/engine/classes:$O/mock.jar app.deus.reader.ShellTest
