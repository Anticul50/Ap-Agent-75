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
ui() { adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml >&2; adb shell cat /sdcard/ui.xml; }
texte() { grep -oE '(text|content-desc)="[^"]+"' | sort -u | head -40; }
# Apasă pe primul element cu textul dat (expresie regulată).
apasa() { ui > ui.xml; XY=$(python3 - "$1" <<'PY'
import re,sys
import xml.etree.ElementTree as E
for n in E.parse('ui.xml').iter('node'):
    if re.fullmatch(sys.argv[1], n.get('text') or n.get('content-desc') or ''):
        a,b,c,d=map(int,re.findall(r'\d+',n.get('bounds'))); print((a+c)//2,(b+d)//2); break
PY
); [ -n "$XY" ] && adb shell input tap $XY; }
# Așteaptă un text pe ecran.
asteapta() { for _ in $(seq 12); do ui > ui.xml; grep -q "$1" ui.xml && return 0; sleep 3; done; return 1; }

adb shell "am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Text de proba' -n $PKG/.MainActivity"
asteapta "Text de proba"; DISTRIBUIE=$?
echo "== după trimiterea unui text către Aura"; texte < ui.xml

adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 3
adb shell cmd statusbar add-tile $PKG/.ScreenTileService; sleep 2
vede() { ui > ui2.xml 2>/dev/null; echo "## $1: $(grep -oE '<node' ui2.xml | wc -l) noduri; $(grep -oE '(text|content-desc)="[^"]*(nchide|Poza despre|treab|Scrie|Caut|rezultat)[^"]*"' ui2.xml | sort -u | tr '\n' ' ')"; }
intreaba() { adb shell cmd statusbar click-tile $PKG/.ScreenTileService; sleep 5; apasa "Start now|Start|Share screen"; sleep ${1:-8}; }
adb shell am force-stop $PKG; adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 2
intreaba 20; vede "la rece 1"; sleep 4; vede "la rece 2"; cp ui2.xml rece.xml
apasa "Închide"; sleep 3; vede "după Închide"
adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 2
intreaba 8; vede "la cald 1"; sleep 5; vede "la cald 2"; sleep 10; vede "la cald 3"
adb shell input tap 930 235; sleep 3; vede "după Închide la cald"
apasa "Caută"; sleep 4; vede "căutare după"
cp rece.xml ui.xml; grep -q "Întreabă despre ecran" ui.xml; ECRAN=$?
echo "== după „Întreabă Aura”"; texte < ui.xml
adb exec-out screencap -p > ecran.png
python3 -c "
import base64,io
from PIL import Image
i=Image.open('ecran.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=55); print('ECRAN2:'+base64.b64encode(b.getvalue()).decode())" || true

echo "== erori"; adb logcat -d -v brief | grep -E "FATAL EXCEPTION|AndroidRuntime|chromium.*(Uncaught|ERROR)|CONSOLE" | cut -c1-300 | head -30
adb shell pidof $PKG >/dev/null || { echo "::error::Aplicația s-a închis singură."; exit 1; }
echo "$TEXT" | grep -q "Ce facem" || { echo "::error::Ecranul principal nu a apărut."; exit 1; }
echo "$IME" | grep -q "DictationKeyboard" || { echo "::error::Tastatura de dictare nu s-a activat."; exit 1; }
ls -l ui.xml; adb shell dumpsys activity activities | grep -m1 topResumedActivity
[ $DISTRIBUIE = 0 ] || { echo "::error::Textul distribuit nu a ajuns la Aura."; exit 1; }
[ $ECRAN = 0 ] || { echo "::error::Ecranul nu a ajuns la Aura."; exit 1; }
echo "Proba a trecut."
