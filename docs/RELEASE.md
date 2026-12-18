# Construire, semnare, publicare, revenire

## Web / server (Aura)
1. Codul intră în `main` doar cu CI verde.
2. În Google AI Studio: „Pull changes” → Publish. (Serverul e Express standard; poate rula și pe orice găzduire Node: `npm ci && npx vite build && npm start`.)
3. Revenire: în GitHub, `git revert` al commit-ului problemă → Pull → Publish.

## Android
- Fiecare push pe `android-build` construiește APK-ul (interfața inclusă) și îl publică la linkul permanent:
  https://github.com/Anticul50/Ap-Agent-75/releases/latest/download/ap-agent.apk
- Ramura `audit` construiește APK-ul doar pentru verificare (nu îl publică).
- Revenire: rulează din nou workflow-ul „Android APK” pe commit-ul bun (Actions → Run workflow).

### Semnare stabilă (actualizare fără dezinstalare)
Fără cheie stabilă, fiecare construcție are altă semnătură și Android cere dezinstalarea versiunii vechi (se pierd datele locale).
**Varianta simplă (de pe telefon, recomandată):** GitHub → repo → Settings → Secrets and variables → Actions → New repository secret:
`ANDROID_KEY_SEED` = o frază lungă, greu de ghicit (6+ cuvinte întâmplătoare). Din ea se derivă de fiecare dată aceeași cheie
(`scripts/derive-keystore.py`). Păstreaz-o (ex. în managerul de parole): fără ea nu mai poți publica actualizări peste aplicația instalată.

**Varianta clasică:** o singură dată, pe un calculator cu Java (sau în Android Studio → Build → Generate Signed Bundle/APK → Create new):

```bash
keytool -genkeypair -v -keystore ap-agent.keystore -alias ap-agent -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 ap-agent.keystore > keystore.b64   # pe Windows: certutil -encode ap-agent.keystore keystore.b64
```

Apoi în GitHub → Settings → Secrets and variables → Actions → New repository secret:
`ANDROID_KEYSTORE_BASE64` (conținutul keystore.b64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`ap-agent`), `ANDROID_KEY_PASSWORD`.
Păstrează fișierul `ap-agent.keystore` și parolele în siguranță: fără ele nu mai poți publica actualizări.
