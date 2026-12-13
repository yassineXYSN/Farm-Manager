# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users
Farmers who keep their own books. The first user is a Tunisian farmer moving
off loose Excel workbooks; the app is meant to serve any farmer running the
same kind of operation (several activities, cash ledgers, sales on credit,
supplier purchases). He uses it mostly **outdoors, in the field, in bright
sunlight**, for quick entries between tasks; review happens on the same phone.
Not a technical user, but no special vision or age accommodation was asked for.

## Product Purpose
Firemti replaces the farm's Excel bookkeeping on the phone: caisses (cash
ledgers per activity), ventes with customer credit, approvisionnement
(purchases, with invoice scanning), a unified crédits view (who owes / who we
owe, due dates, partial payments, reminders) and statistics. Success: an entry
takes seconds in the field, and he always knows his soldes and who owes what.

## Positioning
Free, offline, private: 100% on the phone, no account, no cloud, no per-scan
cost. Credit (à crédit) is a first-class concept, not an edge case.

## Operating Context
Samsung Galaxy A34 (Android), edge-to-edge. Quick-add from three home-screen
widgets (Caisse, Vente, Achat). Invoice/bon de livraison scanning with
on-device OCR always lands on an editable review form. Backups (JSON) and
Excel export/import are manual flows in Paramètres.

## Capabilities and Constraints
- React Native + Expo (SDK 57) custom dev client, TypeScript strict, local APK builds.
- expo-sqlite only; screens never write SQL.
- UI in French using standard farm bookkeeping vocabulary (Caisse, Rubrique,
  Désignation, Entrée, Dépense, Solde, Bon de livraison, Approvisionnement,
  À crédit, Fournisseur, Client). Copy, examples and icons must stay
  general to any farm (not vineyard-specific).
- Light theme only (decided 2026-10-12): tuned for sunlight.
- Every existing function must keep working through any redesign.

## Brand Commitments
Name: Firemti. Previous look (green on cream) carries no binding commitment.

## Product Principles
1. Seconds in the field: the most frequent entry is always one tap away.
2. Money is legible at a glance, in sunlight: soldes, signs and credit states never rely on color alone.
3. Never lose data: scans land on editable forms, backups are visible and easy.
4. General, not personal: anything shown should make sense to any farmer.

## Accessibility & Inclusion
High outdoor contrast (WCAG AA minimum, aim higher for amounts), 48dp targets,
TalkBack labels on every icon control.
