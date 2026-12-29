#!/bin/bash
# Runs the app's real Android classes on stand-ins for Android itself: run.sh <android.jar>
set -e
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS || true
cd "$(dirname "$0")"; JAR=${1:-$ANDROID_JAR}; O=/tmp/shell; rm -rf $O/app $O/fake $O/test $O/gen; mkdir -p $O/{gen,app,fake,test}
X="--add-exports java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED"
javac -nowarn $X -d $O/gen gen/Mockable.java 2>/dev/null; [ -s $O/mock.jar ] || java $X -cp $O/gen Mockable "$JAR" $O/mock.jar
javac -source 8 -target 8 -Xlint:-options -nowarn -bootclasspath "$JAR" -classpath "$JAR" -d $O/app ../../android/java/app/deus/reader/*.java 2>&1 | grep -v "^Note" || true
javac -nowarn -cp $O/mock.jar -d $O/fake $(find fake -name "*.java") 2>&1 | grep -v "^Note" || true
javac -nowarn -cp $O/fake:$O/app:$O/mock.jar -d $O/test test/app/deus/reader/ShellTest.java 2>&1 | grep -v "^Note" || true
java -cp $O/test:$O/fake:$O/app:$O/mock.jar app.deus.reader.ShellTest
