#!/usr/bin/env bash
# Compila la app con Gradle y la firma.
# Deja en android/build/ la APK para publicar (onda.apk) y otra para las pruebas (onda-prueba.apk).
# Necesita ANDROID_HOME, y ONDA_KEY (clave PKCS12 en base64) y ONDA_KEY_PASS para firmar la buena.
set -euo pipefail
cd "$(dirname "$0")"
env -u ONDA_KEY -u ONDA_KEY_PASS gradle --no-daemon -q assembleRelease assembleDebug -Pnumero="${1:-1}"
cp build/outputs/apk/debug/onda-debug.apk build/onda-prueba.apk
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9].* | grep -v rc | sort -V | head -1)
if [ -n "${ONDA_KEY:-}" ]; then
  trap 'rm -f build/onda.p12' EXIT
  base64 -d <<<"$ONDA_KEY" > build/onda.p12
  "$TOOLS/zipalign" -f -p 4 build/outputs/apk/release/onda-release-unsigned.apk build/onda.apk
  "$TOOLS/apksigner" sign --ks build/onda.p12 --ks-type PKCS12 --ks-pass env:ONDA_KEY_PASS build/onda.apk
  "$TOOLS/apksigner" verify --print-certs build/onda.apk | grep SHA
else
  echo "Sin ONDA_KEY: solo se prepara la APK de pruebas"
fi
ls -l build/*.apk
