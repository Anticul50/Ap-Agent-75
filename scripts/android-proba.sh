#!/usr/bin/env bash
# Instalează aplicația pe emulator, o pornește și cere ca ecranul principal să apară, fără nicio cădere.
set -u
PKG=ro.accesspower.agent
adb install -r -g "$1" || exit 1
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity
TEXT=""
for _ in $(seq 30); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  TEXT=$(adb shell cat /sdcard/ui.xml 2>/dev/null)
  echo "$TEXT" | grep -q "Ce facem" && break
done
echo "== texte pe ecran"; echo "$TEXT" | grep -oE '(text|content-desc)="[^"]+"' | sort -u | head -40
adb exec-out screencap -p > ecran.png
echo "== captura"; python3 -c "
import base64,io,subprocess,sys
subprocess.run([sys.executable,'-m','pip','install','-q','--break-system-packages','pillow'],check=False)
from PIL import Image
i=Image.open('ecran.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=55); print('ECRAN:'+base64.b64encode(b.getvalue()).decode())" || true
echo "== erori"; adb logcat -d -v brief | grep -E "FATAL EXCEPTION|AndroidRuntime|chromium.*(Uncaught|ERROR)|CONSOLE" | cut -c1-300 | head -30
adb shell pidof $PKG >/dev/null || { echo "::error::Aplicația s-a închis singură."; exit 1; }
echo "$TEXT" | grep -q "Ce facem" || { echo "::error::Ecranul principal nu a apărut."; exit 1; }
echo "Proba a trecut."
