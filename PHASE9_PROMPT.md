You're picking up an existing project called "Firemti" (recently renamed from
"Gestion Ferme") — a mobile app (React Native + Expo, TypeScript) replacing a
Tunisian farmer's Excel-based bookkeeping. You have no memory of prior work;
everything you need is in this repo. Read, in order: `CLAUDE.md` (locked
decisions, French glossary), `ARCHITECTURE.md` (data model, resolved
decisions R1–R18), `TASKS.md` (phased build log).

**Important — this phase needs a phone with USB access.** Phases 6, 7 and 8
were built in cloud sessions with no USB access to the user's Samsung Galaxy
A34, so their code, heuristics and logic are written and tested by
simulation/scripts, but **none of it has ever run on the actual phone**. This
phase is that missing on-device pass, plus the remaining Phase 9 polish. Do
not skip straight to Phase 9's items without first completing the on-device
checks below — they're the priority, since they're what could still reveal a
real bug (rebuilds have surfaced issues in every earlier phase).

## 1. One dev-client rebuild covers everything

Phases 6, 7 and 8 each added native modules that need a single dev-client
rebuild (`expo prebuild` + reinstall on device) — the scanner and ML Kit text
recognition and PDF/document picker (Phase 6), the chart library (Phase 7),
and `expo-sharing` (Phase 8). This is also the rebuild that will make the new
name ("Firemti") and icon — already changed in `app.json` and
`app/assets/` — actually show up on the phone's home screen. Do this rebuild
once, up front, rather than per-phase.

## 2. Phase 6 — finish the OCR on-device work

- Real invoice testing: heuristics have been tuned against the son's
  `reference/factures/` dataset and synthetic invoices with good results, but
  **real Tunisian invoices scanned with ML Kit directly on the phone** are
  still untested. Use "Partager le texte" from the review screen to capture
  what ML Kit actually reads off a handful of his real invoices/bons de
  livraison, and tune `utils/ocr/extractFields.ts` against that real
  messiness if needed.
- Full on-device check: scan with the camera, from the gallery, and from a
  PDF; confirm the review form is pre-filled correctly with the source
  document visible; correct a wrong guess and save; verify the saved row,
  document file and raw OCR text in the phone's database; run the database
  self-check (expect 9/9); compare every table before/after and remove test
  data. Exact steps: `docs/superpowers/plans/2026-09-28-phase6-scan.md`,
  Task 9.

## 3. Phase 7 — finish the Statistiques on-device check

Open each statistics view against the data already on the phone; cross-check
the numbers shown against SQL run directly on a pulled copy of the database;
check an empty caisse and an empty site render without crashing; confirm the
Accueil dashboard matches the module screens and updates immediately after a
change; try the quick-add shortcuts. Run the database self-check (expect
10/10); compare every table before/after, remove test data. Exact steps:
`docs/superpowers/plans/2026-09-28-phase7-statistiques.md`, Task 7.

## 4. Phase 8 — finish the Backup/export on-device check

This is the most important check in the whole phase — per `CLAUDE.md`, the
backup/restore flow is **the safety net for the entire "local only, no
cloud" decision**, and it must be proven to actually round-trip real data
before this app can be considered safe to hand over.

- Run the database self-check (expect 12/12) before and after.
- Export a backup, share it (e.g. to Drive), and compare the exported JSON
  against SQL run on a pulled copy of the database.
- Restore that backup into the same database (nothing should change).
- Restore it into a **fresh install on an emulator** (never by wiping the
  real phone) and compare every table and AUTOINCREMENT counter against the
  original.
- Export the Excel file and open it both on a computer and on the phone:
  confirm the layout, the running Solde, and that changing a cell recomputes
  correctly.
- Compare every table before/after, remove test data. Exact steps:
  `docs/superpowers/plans/2026-09-28-phase8-sauvegarde.md`, Task 7.

## 5. Phase 9 — Polish

- Empty states for every list (no caisses yet, no ventes yet, etc.) with a
  clear call to action — the farmer is not a technical user.
- French copy review against the glossary in `CLAUDE.md` — check every
  screen for literal-translation phrasing instead of his actual vocabulary.
  Remember Android's own system dialogs (calendar, camera permission,
  confirmation OK/Cancel) follow the phone's system language, not the app's,
  so don't try to "fix" those.
- Confirm the app now shows as **"Firemti"** with the new icon on the home
  screen after the rebuild in step 1; flag anything that looks clipped or
  wrong (the launcher may mask the icon into a circle or rounded square
  depending on the phone's launcher).
- Full pass on the real Samsung device via the custom dev client, exercising
  every module end to end including the complete OCR flow.
- The Phase 8 backup/restore on-device check above **is** this phase's
  "confirm backup/restore round-trips real data" item — don't duplicate it,
  just make sure it actually happened.

## Reporting back

Use the same report format as every previous phase: what was checked, exact
on-device results (database check counts, before/after table comparisons),
anything found and fixed, and anything still open. If a real bug turns up in
the OCR, statistics or backup flow during this pass, fix it before reporting
this phase as complete — this is the phase where "should work" gets replaced
by "confirmed working on the actual phone."
