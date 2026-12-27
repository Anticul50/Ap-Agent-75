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
# Ecranul de pornire al emulatorului se blochează uneori și își pune fereastra peste tot: îl închidem, fereastra pleacă cu el.
linisteste() { adb shell am force-stop com.google.android.apps.nexuslauncher; sleep 2; }
TEXT=""
for _ in $(seq 30); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  TEXT=$(adb shell cat /sdcard/ui.xml 2>/dev/null)
  echo "$TEXT" | grep -q "Ce facem" && break
  echo "$TEXT" | grep -q "isn't responding" && linisteste && adb shell am start -n $PKG/.MainActivity >/dev/null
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
# Așteaptă un text pe ecran, citit din captură: arborele uiautomator al WebView-ului îngheață uneori după ce aplicația revine în față.
sudo apt-get install -y -q tesseract-ocr >/dev/null 2>&1
asteapta() { for _ in $(seq 12); do adb exec-out screencap -p > ecran.png; tesseract ecran.png - 2>/dev/null > ocr.txt; grep -qi "$1" ocr.txt && return 0; sleep 3; done; return 1; }

adb shell "am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Text de proba' -n $PKG/.MainActivity"
asteapta "Text de proba"; DISTRIBUIE=$?
echo "== după trimiterea unui text către Aura"; grep . ocr.txt

adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 3
adb shell cmd statusbar add-tile $PKG/.ScreenTileService; sleep 2
adb shell cmd statusbar click-tile $PKG/.ScreenTileService; sleep 5
echo "== permisiunea pentru ecran"; ui | texte
apasa "Start now|Start|Share screen"
asteapta "despre ecran"; ECRAN=$?
echo "== după „Întreabă Aura”"; grep . ocr.txt
adb exec-out screencap -p > ecran.png
python3 -c "
import base64,io
from PIL import Image
i=Image.open('ecran.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=55); print('ECRAN2:'+base64.b64encode(b.getvalue()).decode())" || true

# Răspunsurile din notificări: „Da”, text scris, „Amână”, „Gata” și răspunsul la mesajul altei aplicații.
adb install -r -g proba-test.apk && RASP=$(adb shell am instrument -w ro.accesspower.agent.test/ro.accesspower.agent.ProbaRaspunsuri)
echo "== răspunsuri din notificări: $RASP"

# Mâinile Aurei (serviciul de accesibilitate) în Setările telefonului, căutarea în poze și starea telefonului.
curl -fsSL -o caine.jpg https://raw.githubusercontent.com/pytorch/hub/master/images/dog.jpg && adb push caine.jpg /sdcard/Pictures/caine.jpg >/dev/null && adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/caine.jpg >/dev/null
linisteste
(adb shell am instrument -w -e proba maini ro.accesspower.agent.test/ro.accesspower.agent.ProbaRaspunsuri > maini.txt 2>&1) & PROBA=$!
sleep 6
adb shell settings put secure enabled_accessibility_services $PKG/$PKG.HandsService; adb shell settings put secure accessibility_enabled 1
for _ in $(seq 60); do adb logcat -d -s ProbaMaini 2>/dev/null | grep -q INTREB && break; sleep 2; done
sleep 1; adb exec-out screencap -p > ecran.png
python3 -c "
import base64,io
from PIL import Image
i=Image.open('ecran.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=55); print('ECRAN3:'+base64.b64encode(b.getvalue()).decode())" || true
wait $PROBA; MAINI=$(cat maini.txt)
echo "== mâinile, pozele și starea: $MAINI"; adb logcat -d -s ProbaMaini | tail -40
adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 5
echo "== erori"; adb logcat -d -v brief | grep -E "FATAL EXCEPTION|AndroidRuntime|chromium.*(Uncaught|ERROR)|CONSOLE" | cut -c1-300 | head -30
adb shell pidof $PKG >/dev/null || { echo "::error::Aplicația s-a închis singură."; exit 1; }
echo "$TEXT" | grep -q "Ce facem" || { echo "::error::Ecranul principal nu a apărut."; exit 1; }
echo "$IME" | grep -q "DictationKeyboard" || { echo "::error::Tastatura de dictare nu s-a activat."; exit 1; }
adb shell dumpsys activity activities | grep -m1 topResumedActivity
[ $DISTRIBUIE = 0 ] || { echo "::error::Textul distribuit nu a ajuns la Aura."; exit 1; }
[ $ECRAN = 0 ] || { echo "::error::Ecranul nu a ajuns la Aura."; exit 1; }
echo "$RASP" | grep -q "RASPUNSURI-OK" || { echo "::error::Răspunsurile din notificări: $RASP"; exit 1; }
echo "$MAINI" | grep -q "MAINI-OK" || { echo "::error::Lucrul în alte aplicații, pozele sau starea: $MAINI"; exit 1; }
echo "Proba a trecut."
