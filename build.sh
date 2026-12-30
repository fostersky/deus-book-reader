#!/bin/bash
# Builds, signs and checks the APK. Needs javac, aapt2, dalvik-exchange, zipalign and apksigner, with ANDROID_JAR set to an Android 34 android.jar.
# The voice and its engine have to be there already: voice/get.sh fetches them.
set -euo pipefail
cd "$(dirname "$0")"
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS || true
JAR=${ANDROID_JAR:?set it to the path of an Android 34 android.jar}
[ -s out/voice/deus.onnx ] && [ -d out/engine/classes ] || { echo "run voice/get.sh first"; exit 1; }
OUT=out/apk; rm -rf $OUT; mkdir -p $OUT/classes $OUT/assets
echo "- resources"
aapt2 compile --dir android/res -o $OUT/res.zip
rm -rf $OUT/assets/www; cp -r web $OUT/assets/www; rm -f $OUT/assets/www/lab.html
cp -r out/voice $OUT/assets/voice
aapt2 link -0 .onnx -o $OUT/base.apk -I "$JAR" --manifest android/AndroidManifest.xml -A $OUT/assets --min-sdk-version 26 --target-sdk-version 34 $OUT/res.zip
echo "- code"
javac -source 8 -target 8 -Xlint:-options -nowarn -bootclasspath "$JAR" -classpath "$JAR:out/engine/classes" -d $OUT/classes android/java/app/deus/reader/*.java 2>&1 | grep -v "^Note:" || true
dalvik-exchange --dex --min-sdk-version=26 --output=$OUT/classes.dex $OUT/classes out/engine/classes
mkdir -p $OUT/lib && cp -r out/engine/lib/. $OUT/lib/
(cd $OUT && python3 -I - <<'PY'
import glob, zipfile
with zipfile.ZipFile('base.apk','a') as z:
    for f in ['classes.dex', *sorted(glob.glob('lib/*/*.so'))]: z.write(f, f, zipfile.ZIP_DEFLATED, 9)
PY
)
echo "- align and sign"
zipalign -f 4 $OUT/base.apk $OUT/aligned.apk
KEY=android/deus-release.keystore; PASS=android/keystore.pass # both stay out of Git
if [ ! -f $KEY ]; then
  echo "  no signing key here, so making a new one: this build can't be installed over one signed with another key"
  (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > $PASS)
  keytool -genkeypair -keystore $KEY -storetype PKCS12 -storepass:file $PASS -alias deus -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Deus Book Reader" 2>/dev/null
fi
apksigner sign --ks $KEY --ks-pass file:$PASS --ks-key-alias deus --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out out/DeusBookReader.apk $OUT/aligned.apk
rm -f out/DeusBookReader.apk.idsig
echo "- check"
apksigner verify --verbose --min-sdk-version 26 out/DeusBookReader.apk | head -6
zipalign -c 4 out/DeusBookReader.apk && echo "aligned"
aapt2 dump badging out/DeusBookReader.apk | grep -E "^package|sdkVersion|targetSdk|application:|launchable|uses-permission|densities|native-code" || true
ls -la out/DeusBookReader.apk
