I'm building a mobile app called "Gestion Ferme" for my father, a farmer in
Tunisia, to replace the Excel workbooks he currently uses to track farm
spending, sales, and supplier invoices. The project folder already has all
the planning docs — read them first, in this order:

1. `CLAUDE.md` — durable context, locked technical decisions, domain
   glossary (the app is in French, using specific farm-bookkeeping
   vocabulary — don't translate these terms to generic English equivalents).
2. `ARCHITECTURE.md` — tech stack, full data model, OCR pipeline design,
   backup/export design, screen map.
3. `TASKS.md` — the phased build plan. Work through it phase by phase,
   in order, keeping the app runnable after each phase.

There are also two real Excel files in `reference/`, on his computer only (his actual 2025-2026
bookkeeping). Inspect them yourself (openpyxl or a Node xlsx reader) before
building the data layer — they're the ground truth for field names, category
values, and how running balances are tracked, not just a nice-to-have.

Key constraints, already decided, not up for debate:
- React Native + Expo, TypeScript, using an Expo custom dev client (not plain
  Expo Go — needed for on-device OCR later).
- 100% local storage on the phone via expo-sqlite. No backend, no accounts,
  no cloud sync. Multi-device is handled later via manual JSON backup/restore,
  not live sync.
- On-device OCR only (e.g. ML Kit text recognition) for scanning invoices —
  free, offline, imperfect. Every scan must land on an editable review form,
  never auto-save silently.
- UI text in French, matching the glossary in CLAUDE.md exactly.
- Android now (Samsung phone), written so an iOS build later is close to a
  recompile, not a rewrite.

Start with Phase 0 in `TASKS.md`: scaffold the Expo TypeScript project, set
up the custom dev client, navigation shell, and a basic SQLite round-trip,
and confirm it runs on a device/emulator before moving to Phase 1. Ask me if
anything in the reference Excel files contradicts an assumption in
`ARCHITECTURE.md` — flag it and keep going rather than blocking, per the
"Open questions" section there.
