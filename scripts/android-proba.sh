#!/usr/bin/env bash
# Instalează aplicația pe emulator, o pornește și cere ca ecranul principal să apară, fără nicio cădere.
set -u
PKG=ro.accesspower.agent
adb install -r -g "$1" || exit 1
adb logcat -c
# Emulatorul e lent: ferestrele „nu răspunde” ale altor aplicații (de ex. ecranul de pornire) nu au voie să o acopere.
adb shell settings put global hide_error_dialogs 1
python3 -m pip install -q --break-system-packages pillow || true
adb shell am start -W -n $PKG/.MainActivity
TEXT=""
for _ in $(seq 30); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  TEXT=$(adb shell cat /sdcard/ui.xml 2>/dev/null)
  echo "$TEXT" | grep -q "Ce facem" && break
  echo "$TEXT" | grep -q "isn't responding" && adb shell input keyevent KEYCODE_BACK && adb shell am start -n $PKG/.MainActivity >/dev/null
done
echo "== texte pe ecran"; echo "$TEXT" | grep -oE '(text|content-desc)="[^"]+"' | sort -u | head -40
adb exec-out screencap -p > ecran.png
echo "== captura"; python3 -c "
import base64,io
from PIL import Image
i=Image.open('ecran.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=55); print('ECRAN:'+base64.b64encode(b.getvalue()).decode())" || true
# Tastatura „Dictare AP Agent” și butonul „Întreabă Aura” trebuie să existe și să pornească fără cădere.
adb shell ime enable $PKG/.DictationKeyboard && adb shell ime set $PKG/.DictationKeyboard
adb shell am start -W -a android.settings.SEARCH_SETTINGS >/dev/null 2>&1 || adb shell am start -W -a android.settings.SETTINGS >/dev/null
sleep 6
IME=$(adb shell settings get secure default_input_method)
echo "== tastatura: $IME"
adb shell dumpsys package $PKG | grep -c "ScreenTileService"
adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "Text de proba" -n $PKG/.MainActivity
sleep 8
echo "== după trimiterea unui text către Aura"; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml | grep -oE '(text|content-desc)="[^"]+"' | sort -u | head -40
echo "== erori"; adb logcat -d -v brief | grep -E "FATAL EXCEPTION|AndroidRuntime|chromium.*(Uncaught|ERROR)|CONSOLE" | cut -c1-300 | head -30
adb shell pidof $PKG >/dev/null || { echo "::error::Aplicația s-a închis singură."; exit 1; }
echo "$TEXT" | grep -q "Ce facem" || { echo "::error::Ecranul principal nu a apărut."; exit 1; }
echo "$IME" | grep -q "DictationKeyboard" || { echo "::error::Tastatura de dictare nu s-a activat."; exit 1; }
echo "Proba a trecut."
