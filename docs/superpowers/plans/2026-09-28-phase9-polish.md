# Phase 9 — Polish, and the on-device pass of Phases 6–9

> Steps use checkbox (`- [x]`) syntax for tracking. Tasks 1–5 were done in a
> cloud session (no USB access to the phone, no hardware-accelerated
> emulator, `dl.google.com` blocked so no Android SDK or Gradle build).
> Task 6 is the one phone session that closes Phases 6, 7, 8 and 9 together.

**Goal:** The app ready to hand over: every list says what to do when it is empty, every word is his, "Firemti" and its icon show correctly on the Galaxy A34, and everything built since Phase 6 — scan, statistics, backup — proven on the phone itself with real data.

**Tech Stack:** Expo SDK 57, RN 0.86. **New native module:** `expo-splash-screen` ~57.0.9 (SDK 57's), part of the same dev-client rebuild as Phases 6–8's (scanner, ML Kit, PDF pages, document picker, SVG, linear gradient, sharing).

## Global constraints

- **His data first.** Snapshot before anything; test data named "Test …" and removed afterwards; every table compared at the end. The fresh-install restore is done on an **emulator, never by clearing his phone**. Never uninstall the app on his phone: its database goes with it.
- UI text in French, the CLAUDE.md glossary unchanged.
- `npm test` + `npm run typecheck` (from `app/`) before every commit.

---

### Task 1: Repair what the rename commit cut short
- [x] `app/app.json` was truncated mid-plugin (invalid JSON: prebuild, the rebuild and Jest all failed) and `TASKS.md` mid-sentence in Phase 6 (Phases 6–9 lost), both with CRLF endings. Restored from the commit before, rename kept (name "Firemti", slug "firemti"; package `com.gestionferme.app`, scheme, database file and backup format keep the old name so his data stays where it is).

### Task 2: Icon, notification icon, launch screen
- [x] Measured: the rename's adaptive foreground reached 0.332 of the canvas from its centre (safe zone 0.306, circle mask 0.333) → a round mask cut the wallet tile and the phone's corner; the monochrome layer was a filled blob; the notification icon was that blob; the launch screen was Expo's placeholder (splash never configured); `icon.png` 57 px off-centre.
- [x] `scripts/icon/make_icons.py` rebuilds all of them from `scripts/icon/logo.png` (radius 0.29, centred on the smallest enclosing circle; a monochrome glyph from the dark strokes; a 96 px notification icon; `icon.png` at 0.38 on white) and renders them under circle / squircle / rounded-square / teardrop masks. `expo-splash-screen` configured with the logo on white.
- [x] `expo prebuild` (scratch copy): `app_name` "Firemti", adaptive icon with monochrome layer, `notification_icon`, Android 12 SplashScreen theme with the logo, location permissions still removed. `npx expo export --platform android` bundles and compiles to Hermes.

### Task 3: Empty states
- [x] Every list reviewed. Fixed: Rubriques showed "Aucune rubrique" under a load error (now the error); an empty "Fusionner dans…" sheet; a caisse filter matching nothing; the filtered Crédits list; Statistiques with no caisse / site now offers "Créer une caisse" / "Créer un site". Screen tests on real SQLite.

### Task 4: French copy review
- [x] About 750 strings read against the glossary. Fixed: "Tapez un site" → "Touchez", "une autre dette" on a list of both sides, "vérification(s) enregistrée(s)"; the backup refusals and the Excel author say "Firemti".

### Task 5: Tooling for the phone session
- [x] `scripts/device_check/device_check.sh` (`signature`, `snapshot`, `pull-backup`, `pull-excel`, `consolidate`, `compare`, `stats`, `backup`, `excel`) and its `selftest.sh` (a stand-in phone: passes, and fails on spoiled copies).
- [x] `app/src/utils/ocr/__fixtures__/telephone/` — each real invoice's ML Kit text becomes a regression case (`LISEZMOI.md`).

---

### Task 6: The phone session (Galaxy A34, from the son's computer)

Below, `dc` = `scripts/device_check/device_check.sh` (run from the repository root) and `~/firemti/` any folder outside the repository. Each command prints ✓ / ✗ lines and exits 1 on any ✗.

**Setup**
- [ ] `git checkout claude/eager-fermat-cpct97 && cd app && npm ci && cd ..`; phone on USB with debugging on, `adb devices -l` lists `SM_A346E`.
- [ ] `dc snapshot ~/firemti/avant` — closes the app, pulls the database with its `-wal`, lists photos / backups. Also a full photo copy: `adb exec-out run-as com.gestionferme.app tar c files/photos > ~/firemti/avant/photos.tar`. Keep `~/firemti/avant/` safe: it is his data.
- [ ] `cd app && npm run prebuild -- --clean` — **required**: `expo run:android` does not regenerate an existing `android/`, so without it the new name, icons, splash, notification icon and blocked permissions never reach the APK.
- [ ] `dc signature` → "✓ same key" (the standard React Native debug key, SHA-1 5E:8F:16:…:F6:25). On ✗: stop — do not install, never uninstall.
- [ ] `npx expo run:android --device SM_A346E` (installs over the old dev client, data kept; the first build downloads Gradle dependencies). Metro in watch mode, `adb reverse tcp:8081 tcp:8081`.

**A — Firemti on the phone (Phase 9)**
- [ ] Home screen and app drawer: "Firemti" under the new icon, whole (the phone's top corner and the wallet tile not cut), with One UI's icon frames on and off; `adb exec-out screencap -p > ~/firemti/accueil.png`. Recent apps shows "Firemti". If One UI offers themed icons (Fond d'écran et style → Palette de couleurs → apply to app icons): the glyph is readable.
- [ ] Cold start (swipe it away, open): the logo on white, then the Accueil — no grey grid.
- [ ] Paramètres → "Vérifier la base de données": **12/12** (Phase 6's 9, plus the statistics, the Excel export and the backup round trip added by Phases 7–8; also passes in Jest on real SQLite), schema v5.
- [ ] `dc snapshot ~/firemti/installe` → `dc compare ~/firemti/avant/ferme.db ~/firemti/installe/ferme.db`: only `diagnostic_ping` grows.

**B — Phase 6: scanning real invoices** (`2026-09-28-phase6-scan.md`, Task 9, steps 2–7)
- [ ] First scan with Wi-Fi and data off (open question 8: does Play services need to download the scanner?), then with internet.
- [ ] At least three real Tunisian invoices: a facture TTC with timbre, a fuel ticket, a handwritten carnet bon de livraison — camera, "Depuis la galerie" and a PDF. For each field (date, valeur, n° BL, fournisseur): right / wrong / missing. Correct, save as "Test scan N".
- [ ] For each: reopen → "Texte lu sur la facture" → "Partager le texte" → `app/src/utils/ocr/__fixtures__/telephone/<name>.txt` + `attendus.json` (`LISEZMOI.md`). `npx jest src/utils/ocr`; tune `extractFields.ts` until they pass; `npm test`; Metro reloads the phone — rescan the one that failed.
- [ ] Edge cases of step 7 (two pages, remove the document, back without saving, "Scanner une autre", no text).
- [ ] Step 8: delete the "Test scan" purchases once their text is shared (photo files gone from `files/photos`, suppliers created only by them gone — R7).

**C — Phase 7: statistics** (`2026-09-28-phase7-statistiques.md`, Task 7, steps 3–8)
- [ ] With B's "Test scan" purchases deleted (its step 8): `dc snapshot ~/firemti/stats` then `dc stats ~/firemti/stats/ferme.db` prints every number the Accueil and Statistiques must show (its own SQL = the app's functions); compare each screen with it — Accueil cards, each caisse's view, Ventes, Appro. (filters), "Qui nous doit le plus", "À qui nous devons".
- [ ] "Test caisse vide" / "Test site vide": no crash, no chart, the empty messages; add a 1 000 DT dépense → everything moves at once; `dc snapshot` + `dc stats` again = the screens; delete it. Quick add buttons.

**D — Phase 8: backup, restore, Excel** (`2026-09-28-phase8-sauvegarde.md`, Task 7)
- [ ] "Exporter une sauvegarde" → share to Drive (the real off-phone copy). `dc pull-backup ferme-backup-<date>.json ~/firemti/backup.json`; `dc snapshot ~/firemti/export`; `dc backup ~/firemti/backup.json ~/firemti/export/ferme.db` — every table, contrôle, counters, and the restore replayed into a fresh and into the same database.
- [ ] Restore into the same database on the phone (preview equal, red button, dialog, copy kept) → `dc snapshot ~/firemti/restauree` → `dc compare ~/firemti/export/ferme.db ~/firemti/restauree/ferme.db`: only `diagnostic_ping`. Cancel and a non-backup file: "Rien n'a été modifié".
- [ ] **Fresh install on an emulator** (Android Studio, a Google APIs image, started): `npx expo run:android --device <its name>` (a new install there, with its seeded rubriques). **First, while it is empty (Phase 9's empty states):** every list — Caisses, a caisse and its filter, Ventes, a site, Appro. both sides, Crédits and its switches, Statistiques' "Créer une caisse" / "Créer un site", then Rubriques (delete them all there, "Fusionner" with one left). Then `adb -e push ~/firemti/backup.json /sdcard/Download/`, Restaurer → Choisir un fichier… → Remplacer. `ANDROID_SERIAL=emulator-5554 dc snapshot ~/firemti/emulateur` → `dc compare ~/firemti/export/ferme.db ~/firemti/emulateur/ferme.db`: identical but `diagnostic_ping`. An entry with a photo: "Photo absente de ce téléphone"; a new opération gets the next id.
- [ ] "Exporter en Excel" → Toutes les caisses → `dc pull-excel caisses-<date>.xlsx ~/firemti/caisses.xlsx` → `dc excel ~/firemti/caisses.xlsx ~/firemti/export/ferme.db` (every Solde, the Total rows, the whole file = the app's export, LibreOffice recomputes it). Open it on the computer and in the phone's viewer; change a Dépenses cell: the Soldes below follow. Same with one caisse alone.

**E — Phase 9: full pass**
- [ ] The empty lists: done on the emulator's empty install in D, before its restore.
- [ ] On the phone, end to end with "Test …" data: a caisse and an opération with a camera photo; a vente à crédit with a due date; an approvisionnement **scanned** (OCR) and à crédit; a payment on it; a standalone crédit with a reminder in a few minutes (the notification's small icon is the Firemti glyph, tapping it opens the crédit); the statistics and the Accueil follow; a backup and an Excel export. Read every screen's words (Android's own dialogs follow the phone's language). Then delete all of it.

**F — After**
- [ ] "Vérifier la base de données" 12/12. `dc snapshot ~/firemti/apres` → `dc compare ~/firemti/avant/ferme.db ~/firemti/apres/ferme.db`: only `diagnostic_ping` grows (and the AUTOINCREMENT counters of the test entries); `diff ~/firemti/avant/photos.txt ~/firemti/apres/photos.txt` empty.
- [ ] Record in TASKS.md (Phases 6, 7, 8, 9 on-device items, with the numbers and fields compared), commit the invoice fixtures and any tuning, answer open questions 8 and 1 with the son / the farmer. Commit — "Complete Phases 6–9 on the Galaxy A34".
