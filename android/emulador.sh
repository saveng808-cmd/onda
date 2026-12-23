#!/usr/bin/env bash
# Instala y arranca un móvil virtual sin pantalla. Uso: emulador.sh 34
set -euo pipefail
API=$1
# Con la gráfica por programa de siempre, Android 15 se congela al minuto en GitHub; con la automática, no.
[ "$API" -ge 35 ] && GPU=auto || GPU=swiftshader_indirect
IMAGE="system-images;android-$API;google_apis;x86_64"
BIN="$ANDROID_HOME/cmdline-tools/latest/bin"
# El que crea el móvil y el que lo arranca tienen que mirar en la misma carpeta.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
yes 2>/dev/null | "$BIN/sdkmanager" --install emulator platform-tools "$IMAGE" >/dev/null || true
echo no | "$BIN/avdmanager" create avd -n movil -k "$IMAGE" -d pixel_6 --force >/dev/null
nohup "$ANDROID_HOME/emulator/emulator" -avd movil -no-window -no-audio -no-boot-anim -no-snapshot -gpu $GPU -memory 4096 -cores 4 > emulador.log 2>&1 &
ADB="$ANDROID_HOME/platform-tools/adb"
trap "tail -30 emulador.log" ERR
timeout 90 "$ADB" wait-for-device
timeout 300 "$ADB" shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'
"$ADB" shell settings put global window_animation_scale 0
"$ADB" shell settings put global transition_animation_scale 0
"$ADB" shell getprop ro.build.version.release
