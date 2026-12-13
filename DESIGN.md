---
name: Firemti
description: Farm bookkeeping on the phone, printed like a seed sack — legible in full sun.
colors:
  ground: "#F1F0EB"
  sack-paper: "#FFFFFF"
  sunken: "#F6F5F1"
  pressed: "#EBE9E2"
  hairline: "#DEDBD2"
  outline: "#8E8A7F"
  ink: "#15140F"
  ink-muted: "#55524A"
  ink-pressed: "#34322B"
  sack-yellow: "#FFC629"
  sack-yellow-pressed: "#EDB100"
  selected-tint: "#FFF3C4"
  money-in: "#0A7438"
  money-in-soft: "#E2F2E7"
  money-out: "#C02A1B"
  money-out-soft: "#FBE7E4"
  due: "#9A4F00"
  due-soft: "#FFF0D6"
  band-blue: "#1F5FBF"
  band-orange: "#E08A00"
  band-teal: "#0E7C66"
  band-purple: "#6B3FA0"
  band-yellow: "#FFC629"
  band-brown: "#8A5A2B"
  band-rose: "#C2366E"
  band-olive: "#4C7A1C"
typography:
  display:
    fontFamily: "Barlow Condensed ExtraBold"
    fontSize: "44px"
    lineHeight: "48px"
    fontFeature: "tnum"
  headline:
    fontFamily: "Barlow Condensed Bold"
    fontSize: "30px"
    lineHeight: "34px"
  title:
    fontFamily: "Barlow Condensed Bold"
    fontSize: "22px"
    lineHeight: "26px"
  section:
    fontFamily: "Barlow Condensed Bold"
    fontSize: "19px"
    lineHeight: "24px"
    letterSpacing: "0.6px"
  amount:
    fontFamily: "Barlow Condensed Bold"
    fontSize: "20px"
    lineHeight: "24px"
    fontFeature: "tnum"
  body:
    fontFamily: "Barlow"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: "24px"
  body-strong:
    fontFamily: "Barlow SemiBold"
    fontSize: "17px"
    lineHeight: "24px"
  label:
    fontFamily: "Barlow Medium"
    fontSize: "15px"
    lineHeight: "20px"
  caption:
    fontFamily: "Barlow Medium"
    fontSize: "13px"
    lineHeight: "18px"
rounded:
  sm: "6px"
  md: "10px"
  lg: "16px"
  xl: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.sack-yellow}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "56px"
    padding: "0 24px"
  button-primary-pressed:
    backgroundColor: "{colors.sack-yellow-pressed}"
  button-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sack-paper}"
    rounded: "{rounded.md}"
    height: "56px"
  button-secondary:
    backgroundColor: "{colors.sack-paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "56px"
  button-danger:
    backgroundColor: "{colors.sack-paper}"
    textColor: "{colors.money-out}"
    rounded: "{rounded.md}"
    height: "56px"
  chip:
    backgroundColor: "{colors.sack-paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sack-paper}"
  field:
    backgroundColor: "{colors.sack-paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "56px"
  panel:
    backgroundColor: "{colors.sack-paper}"
    rounded: "{rounded.lg}"
    padding: "16px"
  nav-indicator:
    backgroundColor: "{colors.sack-yellow}"
    rounded: "{rounded.pill}"
    width: "60px"
    height: "32px"
---

# Design System: Firemti

## Overview

**Creative North Star: "The Seed Sack Label"**

Firemti prints a farm's books the way seed and fertilizer sacks are printed: a bright paper ground, near-black ink, heavy condensed figures you can read at arm's length, and a bold color band that tells one sack from another across a shed. It is built for a farmer recording an entry outdoors, in full sun, between two jobs, so contrast and figure size come before everything else.

The interface is an ordinary, trustworthy Android app — bottom navigation, top bars, standard lists, sheets and fields — and the world only lends it type, palette, density and one signature move: **every caisse and every site wears its own color band**, on the Accueil stack, the list cards, and the detail header. Copy, icons and examples stay general to any farm.

**Key Characteristics:**
- Light only, tuned for sunlight: warm grey ground, white panels, no grey body text.
- One sack-yellow action per screen; everything else is ink, outline or white.
- Money in Barlow Condensed, tabular, always signed (+ / −); color never carries meaning alone.
- Per-caisse/site color bands as the identity system.

## Colors

A restrained ink-on-paper base with one committed yellow and eight saturated band colors that do identity work.

### Primary
- **Sack Yellow** (#FFC629): the main action on a screen (the "Nouvelle opération" block, footer buttons), the active tab pill, the empty-state tag. Ink text on it (13:1).

### Neutral
- **Ink** (#15140F): all text and icons; selected chips, the active segment, emphasis rules (2px), the wordmark tag.
- **Ink Muted** (#55524A): secondary text; still 7:1 on white.
- **Ground** (#F1F0EB): screen background and headers.
- **Sack Paper** (#FFFFFF): panels, rows, inputs, sheets.
- **Sunken** (#F6F5F1), **Pressed** (#EBE9E2), **Hairline** (#DEDBD2): recessed strips, pressed rows, separators.
- **Outline** (#8E8A7F): input and chip outlines (3:1 non-text contrast).

### Semantic
- **Money In** (#0A7438 / soft #E2F2E7): entrées, ventes, what is owed to us, success messages.
- **Money Out** (#C02A1B / soft #FBE7E4): dépenses, what we owe, overdue, errors, delete.
- **Due** (#9A4F00 / soft #FFF0D6): à crédit, partly paid.

### Bands
Eight sack bands, assigned by id (`bandFor(id)` in `app/src/theme.ts`): blue #1F5FBF, orange #E08A00, teal #0E7C66, purple #6B3FA0, yellow #FFC629, brown #8A5A2B, rose #C2366E, olive #4C7A1C. Each carries its own `on` color (white or ink) at ≥4.5:1.

### Named Rules
**The One Yellow Rule.** One sack-yellow action per screen. A second important action is `ink` or `secondary`.
**The Band Is Identity Rule.** Bands identify a caisse or a site; they never encode money direction. Amounts printed on a band sit on a white tag, so red/green keep their meaning and contrast.
**The Sign Not Color Rule.** Every amount writes its sign (+1 500,000 DT / −1 500,000 DT); overdue, paid and à crédit carry an icon or a word.

## Typography

**Display / Figures Font:** Barlow Condensed (ExtraBold, Bold, SemiBold)
**Body Font:** Barlow (Regular, Medium, SemiBold, Bold)

**Character:** A highway-sign grotesque in two widths: the condensed cut prints amounts and titles like stenciled sack figures; the regular width keeps words calm and legible. On Android each weight is its own family (`fonts` in `theme.ts`); `fontWeight` is never relied on.

### Hierarchy
- **Display** (Condensed ExtraBold, 44/48, tabular): a screen's one big figure (solde actuel, total ventes, reste à payer).
- **Headline** (Condensed Bold, 30/34): large totals; the Accueil action label (27).
- **Title** (Condensed Bold, 22/26): dialog and sheet titles, header titles (23–26).
- **Section** (Condensed Bold, 19/24, uppercase, +0.6): headings inside a screen and on bands.
- **Amount** (Condensed Bold, 20/24, tabular): every amount in rows and lines (19–22).
- **Body** (Regular 17/24) and **Body Strong** (SemiBold 17/24): text, field values, row titles.
- **Label** (Medium 15/20): field labels (SemiBold), chips, secondary lines.
- **Caption** (Medium 13/18): dates, small totals, tags.

### Named Rules
**The Figures Stand Up Rule.** Money is always condensed and tabular; words never are, except titles and band names.

## Layout

Phone-first, single column, 16px gutters, 8pt rhythm (4/8/16/24/32/48). Lists are full-width white rows with hairline separators under a header block (totals, filters) padded 16. Primary actions live in a white footer bar above the tab bar (`ScreenFooter`), lifted by the system nav inset on stacked screens. Touch targets are ≥48dp (buttons 56, fields 56, chips 44 + hit slop).

## Elevation & Depth

Flat and tonal: depth comes from white panels on the grey ground, hairlines, and the 2px ink rule under totals. One soft offset shadow (`elevation` in `theme.ts`: 0 4 12, 12% ink) is reserved for floating dialogs. Sheets rely on the backdrop scrim (ink at 55%).

## Shapes

Square-ish corners: 10px for controls and rows, 16px for panels and cards, 24px for sheet tops and dialogs, pill for chips, tab indicator and tags (6px). Bands are full-bleed inside their card (`overflow: hidden`). A slight −2°/−4° tilt is used only on the wordmark tag and the empty-state tag, like a label stuck on by hand.

## Components

### Buttons
- **Shape:** 10px radius, 56dp tall, full width.
- **Primary:** sack yellow, ink label (Barlow SemiBold 17), icon 22.
- **Ink:** ink fill, white label — strong but not the main action.
- **Secondary:** white with a 2px ink outline. **Danger:** white with a 2px red outline, red label.
- **Press:** sinks to 0.97 scale (120ms strong ease-out, back in 200ms) and darkens; no movement under the system's Remove-animations setting. Disabled at 45% opacity; busy swaps the icon for a spinner.

### Chips
- **Style:** white, 1.5px outline (#8E8A7F), pill, label 15.
- **Selected:** ink fill, white label — reads in sun without relying on a tint.

### Panels / Cards
- White, 16px radius, 1px hairline, 16px padding. Never nested.
- **Sack card** (caisse, site): a band header with the name in uppercase condensed + an arrow, then a white body with count and the solde in Condensed ExtraBold 30.

### Inputs / Fields
- White, 1.5px outline, 10px radius, 56dp; label above in SemiBold 15.
- **Focus:** 2px ink outline. **Error:** 2px red outline + red message with an alert icon.
- **Amount fields** (suffix DT): 68dp tall, figures in Condensed Bold 32.

### Segmented switch
- White track with 1.5px outline and 4px inset; the chosen segment fills (ink, or green/red for Entrée/Dépense) and shows a check.

### Navigation
- **Tab bar:** white, hairline top, 72dp + inset; icon on a 60×32 yellow pill when active (filled glyph), labels Barlow SemiBold 12.5.
- **Headers:** ground color, no shadow, left-aligned Condensed Bold title; the Accueil header shows the FIREMTI wordmark (yellow on an ink tag).

### Sack Band (signature)
- `Band` / `bandFor(id)` / `BandSwatch` in `app/src/components/ui.tsx`. On Accueil, caisses stack as bands (name left in band ink, solde on a white tag right) closed by a 2px ink rule and the total in Condensed ExtraBold 32.

### Home-screen widgets
- Three sack labels: Caisse (yellow, ink), Vente (ink, yellow tag), Achat (white, 2px ink edge). Ink icon tag 48dp, "+ CAISSE" in Barlow Condensed ExtraBold 26, a one-line detail. Previews are drawn by `app/scripts/widget-previews.py`.

## Do's and Don'ts

### Do:
- **Do** use `type.*`, `colors.*`, `radii.*` from `app/src/theme.ts`; set fonts by family, never by `fontWeight`.
- **Do** give every new caisse-or-site surface its band via `bandFor(id)`.
- **Do** write signs on amounts and pair every state color with an icon or word.
- **Do** wrap new tappable cards and big buttons in `PressableScale`.

### Don't:
- **Don't** use grey for body text or put red/green amounts directly on a band color.
- **Don't** add a second yellow button to a screen.
- **Don't** use colored side stripes (left/right borders) to flag rows; use a `Tag`.
- **Don't** reintroduce vineyard- or farm-specific names in copy, placeholders or icons.
