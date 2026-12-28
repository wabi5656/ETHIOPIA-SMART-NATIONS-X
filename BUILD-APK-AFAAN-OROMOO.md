# Qajeelfama Ijaarsa APK Android (Afaan Oromoo)
## ETHIOPIA SMART NATIONS X (ESN-X)

Appilikeeshinii kana bilbila Android irratti APK godhanii ijaaruuf karaalee sadii jiru:

### Karaa 1: GitHub Actions (Ofumaan — Computer hin barbaachisu)
1. Faayiloota project kanaa hunda gara GitHub repository kee **root** irratti ol-baasi.
2. GitHub keessatti tab **Actions** bani.
3. Workflow **"Build Android APK"** (`.github/workflows/android-apk.yml`) filadhuutii **Run workflow** cuqaasi.
4. Build xumuramuu eegii, kutaa **Artifacts** irraa `ethiopia-smart-nations-x-debug-apk` buufadhu.

### Karaa 2: Android Studio / Gradle (`mobile/android/`)
1. **Android Studio** keessatti folder `mobile/android/` bani.
2. SDK 35, JDK 17 fi Gradle sync xumuramuu eegi.
3. URL server kee ykn emulator base (`http://10.0.2.2:3000/api`) mirkaneessi.
4. Menu irraa **Build → Build Bundle(s) / APK(s) → Build APK(s)** cuqaasi.
5. APK qophaa'e `mobile/android/app/build/outputs/apk/debug/app-debug.apk` keessatti argama.

### Karaa 3: PWA irraa gara APK (TWA / Bubblewrap)
```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://<app-url>/manifest.webmanifest
bubblewrap build
```

### Of Eeggannoo Nageenyaa
- Faayila `.env` dhugaa, `DATABASE_URL`, password, API key, JWT secret, ykn folder `data/` GitHub irratti matumaa hin maxxansinaa.
- Faayila `.env.example` qofa maxxansaa.
