#!/usr/bin/env bash
# Compila la app con las herramientas del SDK de Android, sin Gradle.
# Deja en android/build/ la APK para publicar (onda.apk) y otra para las pruebas (onda-prueba.apk).
# Necesita ANDROID_HOME, y ONDA_KEY (clave PKCS12 en base64) y ONDA_KEY_PASS para firmar la buena.
set -euo pipefail
cd "$(dirname "$0")"
CODE=${1:-1}
API=35
PLATFORM="$ANDROID_HOME/platforms/android-$API/android.jar"
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9].* | grep -v -- - | sort -V | head -1)
echo "Herramientas: $TOOLS"
rm -rf build && mkdir -p build/gen build/classes

"$TOOLS/aapt2" compile --dir res -o build/res.zip
link() { # nombre, opciones
  local name=$1; shift
  "$TOOLS/aapt2" link -o "build/$name-base.apk" -I "$PLATFORM" --manifest AndroidManifest.xml -A assets --java build/gen \
    --min-sdk-version 26 --target-sdk-version $API --version-code "$CODE" --version-name "1.$CODE" "$@" build/res.zip
}
link onda
link onda-prueba --debug-mode

javac -Xlint:all -Xlint:-options -Xlint:-deprecation -Werror -encoding UTF-8 -source 11 -target 11 -classpath "$PLATFORM" -d build/classes \
  $(find src build/gen -name '*.java')
"$TOOLS/d8" --release --min-api 26 --lib "$PLATFORM" --output build $(find build/classes -name '*.class')

pack() { # nombre, clave, variable con la contraseña
  (cd build && zip -q "$1-base.apk" classes.dex)
  "$TOOLS/zipalign" -f -p 4 "build/$1-base.apk" "build/$1.apk"
  "$TOOLS/apksigner" sign --ks "$2" --ks-type PKCS12 --ks-pass "env:$3" "build/$1.apk"
  "$TOOLS/apksigner" verify --min-sdk-version 26 --print-certs "build/$1.apk" | grep SHA-256
  rm "build/$1-base.apk"
}
export TEST_PASS=pruebas
keytool -genkeypair -keystore build/prueba.p12 -storetype PKCS12 -storepass "$TEST_PASS" -alias prueba -keyalg RSA -keysize 2048 -dname CN=Prueba -validity 30 2>/dev/null
pack onda-prueba build/prueba.p12 TEST_PASS
if [ -n "${ONDA_KEY:-}" ]; then
  trap 'rm -f build/onda.p12' EXIT
  base64 -d <<<"$ONDA_KEY" > build/onda.p12
  pack onda build/onda.p12 ONDA_KEY_PASS
else
  echo "Sin ONDA_KEY: solo se firma la APK de pruebas"
fi
ls -l build/*.apk
