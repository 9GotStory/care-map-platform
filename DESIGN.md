---
name: Care Map
description: A Thai health booklet for a district's vulnerable people. Every module wears its cover colour, and every recorded fact carries a dated stamp.
colors:
  registry: "#1f5a46"
  flood: "#1e4f86"
  haze: "#8a6416"
  haze-tint: "#f5efe2"
  flood-tint: "#e7eef7"
  flood-line: "#c6d5e8"
  flood-deep: "#173f6c"
  crit: "#b3261e"
  crit-tint: "#fbeceb"
  crit-ink: "#7d1a14"
  ok: "#1f5a46"
  ok-tint: "#edf4f1"
  ok-ink: "#173f32"
  dq: "#5b4b8a"
  dq-tint: "#f4f2f9"
  dq-line: "#d9d3e8"
  focus: "#1e4f86"
  paper: "#f6f8f6"
  card: "#ffffff"
  ink: "#1c2622"
  mute: "#53605b"
  faint: "#7a8681"
  line: "#dce3df"
  rule: "#e9eeeb"
  soft: "#eef2f0"
  ctl: "#7f8b86"
  row-hover: "#f9fbfa"
  bar-empty: "#d3dad7"
  map-boundary: "#a9b4af"
  rail-text: "#d4e0ee"
typography:
  wordmark:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  headline-phone:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.25
    fontFeature: "tnum"
  figure-phone:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.2
    fontFeature: "tnum"
  title:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  body-phone:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  control:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.5
  secondary:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.5
  caption:
    fontFamily: "Sarabun, 'Noto Sans Thai', sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  box: "3px"
  tag: "4px"
  control: "8px"
  panel: "12px"
  sheet: "16px"
  pill: "9999px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  xxl: "28px"
components:
  button:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "38px"
  button-disabled:
    backgroundColor: "{colors.card}"
    textColor: "{colors.faint}"
  button-primary:
    backgroundColor: "{colors.flood}"
    textColor: "{colors.card}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "38px"
  button-primary-hover:
    backgroundColor: "{colors.flood-deep}"
  button-phone:
    height: "44px"
  input-field:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "42px"
  filter-select:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 6px 0 12px"
    height: "38px"
  nav-rail:
    backgroundColor: "{colors.flood}"
    textColor: "{colors.card}"
    width: "200px"
  nav-item:
    textColor: "{colors.card}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "42px"
  nav-item-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.flood}"
  topbar-phone:
    backgroundColor: "{colors.flood}"
    textColor: "{colors.card}"
    height: "54px"
  event-strip:
    backgroundColor: "{colors.flood-tint}"
    textColor: "{colors.mute}"
    padding: "6px 28px"
    height: "46px"
  proposed-chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.haze}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 11px"
    height: "28px"
  synthetic-label:
    textColor: "{colors.mute}"
    typography: "{typography.caption}"
    rounded: "{rounded.tag}"
    padding: "1px 8px"
  count-group:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.figure}"
    padding: "9px 18px 10px"
  count-total:
    backgroundColor: "{colors.soft}"
  count-group-quality:
    backgroundColor: "{colors.card}"
    textColor: "{colors.dq}"
  table-header:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.mute}"
    typography: "{typography.label}"
    padding: "0 8px"
    height: "40px"
  list-row:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    padding: "9px 8px"
  list-row-hover:
    backgroundColor: "{colors.row-hover}"
  list-row-selected:
    backgroundColor: "{colors.flood-tint}"
  person-card-phone:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
    padding: "12px 14px"
  priority-high:
    textColor: "{colors.crit}"
  priority-mid:
    textColor: "{colors.ink}"
  priority-low:
    textColor: "{colors.mute}"
  quality-tag:
    backgroundColor: "{colors.dq-tint}"
    textColor: "{colors.dq}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    padding: "0 6px"
    height: "20px"
  status-stamp:
    backgroundColor: "{colors.card}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "5px 9px"
    height: "44px"
    width: "188px"
  status-stamp-evacuated:
    textColor: "{colors.ok}"
  status-stamp-awaiting:
    textColor: "{colors.flood}"
  status-stamp-not-contacted:
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
  status-stamp-unreachable:
    textColor: "{colors.ink}"
  status-stamp-staying:
    textColor: "{colors.ink}"
  follow-up-stamp:
    backgroundColor: "{colors.card}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "4px 9px"
    height: "36px"
    width: "164px"
  follow-up-stamp-not-followed-up:
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
  follow-up-stamp-referral-pending:
    textColor: "{colors.haze}"
  follow-up-stamp-followed-up:
    textColor: "{colors.haze}"
  follow-up-stamp-unreachable:
    textColor: "{colors.ink}"
  order-pin:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "28px"
  order-pin-selected:
    backgroundColor: "{colors.flood}"
    textColor: "{colors.card}"
  order-pin-no-coordinates:
    backgroundColor: "{colors.card}"
    textColor: "{colors.dq}"
  panel:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
  status-option:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "46px"
  status-option-checked:
    backgroundColor: "{colors.flood-tint}"
  bottom-sheet-phone:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.sheet}"
    padding: "18px 16px 22px"
  message-saved:
    backgroundColor: "{colors.ok-tint}"
    textColor: "{colors.ok-ink}"
    typography: "{typography.secondary}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
---

# Design System: Care Map

**Status: approved. The Product Owner gave the visual sign-off on 2026-12-09 (ADR-0027).** This record is taken from one built specimen, the Flood Event work list at `docs/design/specimen/flood-event.html` (desktop, tablet and phone), filled with Synthetic Data only. With the sign-off, this direction may be used to build real screens once implementation is unblocked; until then it governs specifications and design artifacts only. The registry and PM2.5 module shells are not built yet; where this document speaks for them, it extends the rules the Flood specimen proves.

## Overview

**Creative North Star: "The Thai Health Booklet"**

Care Map keeps every person the way a Thai health booklet does. Each module has its own cover colour, the pages are plain paper with ruled lines, and every fact written in it carries a dated stamp that says what happened, when, and who recorded it. The system is built for one district office (สสอ.สอง) and its service units, working at a desk and in the field on a phone, in rain or glare, during a declared hazard. Density is a form's density: compact rows, tabular figures, hairline rules, nothing floating.

The world refuses the category's grey admin with coloured badges, where "not yet contacted" and "evacuated" are two pills of equal weight. Here state is carried by form first. A status stamp's ring is solid, dashed, dotted, struck or half-broken before it is coloured, so the page still reads in greyscale, under glare and for colour-blind staff. Three kinds of state that are easy to confuse each get their own visual language: priority is bars and a word, Evacuation Status is the stamp, and data-quality state is muted violet with dotted underlines and outlined tags. Unknown is never drawn as safe.

The surface is flat paper. Depth comes from tone (paper, card, soft header bands) and hairlines, never from shadows on content. Colour is spent on identity (the module cover owns the shell), on the few states that need it, and on nothing else. The only motion is the phone's update sheet rising into view.

**Key Characteristics:**
- Cool paper-white ground with green-black ink; module cover colour owns the shell.
- Sarabun throughout, self-hosted, with tabular figures everywhere numbers appear.
- The status stamp is the signature: form before colour, with effective time and recorder.
- Three separate state languages: priority, Evacuation Status, data quality.
- Flat and ruled: 8px corners, hairline borders, no content shadows.
- Dense desktop table; on a phone the same order becomes cards with 44px targets.

## Colors

A restrained booklet palette: neutral paper and ink carry almost everything, three module cover colours carry identity, and three state colours are rationed by rule.

### Primary
- **Registry Booklet Green** (registry): the cover colour of the `Vulnerable Person Registry` module. In the Flood specimen it appears only as the module swatch in the rail; it owns the registry shell once that is built.
- **River Blue** (flood): the cover colour of the Flood module. It fills the rail and the phone top bar, tints the open-event strip, fills the primary button, marks the selected person in the list and on the map, and colours the awaiting-evacuation stamp.
- **Haze Ochre** (haze): the cover colour of the PM2.5 module. In the specimen it is the module swatch and the dashed outline of a proposed PM2.5 episode waiting to be confirmed. On an episode's follow-up list it marks the selected person, in the list and on the map (The One Selection Mark Rule).

### Secondary
- **River Wash** (flood-tint): the open-event strip, the selected list row and the checked status option.
- **River Hairline** (flood-line): the strip's bottom rule and the text-selection highlight.
- **Deep River** (flood-deep): primary button hover only.
- **Haze Wash** (haze-tint): the checked option row in a PM2.5 panel, under a Haze Ochre outline, and the row of the selected person in an episode's follow-up list (Product Owner, 2026-12-21; 9GotStory/care-map#47). Haze Ochre reads 4.7:1 on it.

### Tertiary
- **Critical Red** (crit): high `Evacuation Priority`. It colours the priority word and all three priority bars, and nothing else in the list, the counts or the map.
- **Evacuated Green** (ok): the evacuated stamp and the saved confirmation. It shares its value with the registry cover on purpose: a person who is safe is back in the registry's keeping.
- **Saved Wash / Saved Ink** (ok-tint, ok-ink): background and text of the "saved" message in the update panel.
- **Data-Quality Violet** (dq): every data-quality state: outlined tags, dotted underlines, the data-quality count group, the dotted pin of a dwelling with no coordinates.
- **Violet Wash / Violet Hairline** (dq-tint, dq-line): tag fill and the data-quality count group border.
- **Critical Wash / Critical Ink** (crit-tint, crit-ink): the save-failure message, the one use of red outside the list, the counts and the map: a save that did not happen must not be missed (decided at sign-off review, 2026-12-09).
- **Focus Blue** (focus): the 2px focus outline. In the specimen it equals River Blue; whether focus follows each module's cover colour is not yet decided.

### Neutral
- **Booklet Paper** (paper): the page ground, and the active rail tab that "opens" into the page.
- **Card White** (card): tables, panels, cards, controls and stamps.
- **Green-Black Ink** (ink): body text, figures, unreachable and staying stamps, pin outlines.
- **Pencil Grey** (mute): secondary text, labels, column headers, the low-priority word.
- **Faint Grey** (faint): disabled text, the stamp's edit icon and empty-value dashes. Non-essential glyphs only.
- **Ruled Line** (line): panel and card borders, count dividers.
- **Row Rule** (rule): the rule between table rows.
- **Header Band** (soft): table and map headers, the total count cell, the map ground.
- **Control Hairline** (ctl): the border of buttons, selects and fields; also the scrollbar thumb.
- **Row Hover** (row-hover): table row hover.
- **Empty Bar** (bar-empty): unfilled priority bars.
- **Map Boundary** (map-boundary): sub-district outlines on the map.
- **Rail Pencil** (rail-text): secondary text on the River Blue rail and top bar (6.2:1).

### Mapping to the implementation foundation
Tokens are named so they map one-to-one onto Tailwind CSS v4 theme variables (`--color-paper`, `--color-ink`, `--radius-control` and so on) and onto shadcn/ui's semantic slots: background is paper, card is card, foreground is ink, muted-foreground is mute, border is line, input is ctl, ring is focus, and primary is the active module's cover colour. The destructive slot stays unassigned until the red question below is decided.

### Named Rules
**The Cover Colour Rule.** A module's cover colour owns its shell (rail, phone top bar, event strip, primary action, selection, focus). Other modules' cover colours appear only as identification swatches, never as decoration.

**The Red Means High Rule.** In the list, the counts and the map, Critical Red means high `Evacuation Priority` and nothing else. Unreachable is ink, not red; an alarming colour on a contact failure would read as a priority.

**The Third Language Rule.** Data-quality state is always violet, dotted and outlined. It never borrows a priority bar or a status stamp, and a priority or status never borrows violet.

## Typography

**Display Font:** Sarabun 700 (with "Noto Sans Thai", sans-serif)
**Body Font:** Sarabun 400, 500 and 600 (same fallback)

**Character:** One Thai humanist sans in four weights does every job, the way a printed government form uses one face. Hierarchy comes from weight and size, never from a second family. Sarabun is self-hosted from the project's own files (OFL); no font is loaded from an external CDN (ADR-0031).

### Hierarchy
- **Wordmark** (700, 20px, -0.01em; 18px on a phone): the plain text "Care Map" in the rail, with the owner line "สสอ.สอง" beneath in 13px Rail Pencil. It is set type, not a logo.
- **Headline** (700, 24px, 1.3, -0.01em; 20px on a phone): the page title, balanced across lines. One per page.
- **Figure** (700, 26px, 1.25, tabular; 19px on a phone): counts in the summary groups, with the unit (คน, หลัง) in 14px/500 Pencil Grey beside it.
- **Title** (700, 17px): panel headings such as the update sheet, and the person's name on a phone card.
- **Body** (400, 15px, 1.5, tabular; 16px on a phone): table cells and running text.
- **Control** (600, 15px): button labels, selected filter values, status options. Rail links use 500, the current one 700.
- **Secondary** (400, 14px): meta lines, the line under a name (age · village), phone numbers, panel text.
- **Label** (600, 13px): column headers, count labels, data-quality tags, the stamp's time-and-recorder line (at 500).
- **Caption** (600, 12px): the Synthetic Data label.

### Named Rules
**The Tabular Figures Rule.** All figures are tabular (`tnum`), everywhere: counts, times, ages, order numbers, phone numbers. Columns of numbers must align.

**The Thai Case Rule.** No uppercase transforms and no tracking on labels. Thai has no case, and letter-spacing breaks Thai vowel and tone-mark stacking. Only the wordmark and headline take a slight negative tracking (-0.01em).

## Layout

The desktop shell is a two-column grid: a 200px rail in the module cover colour, sticky at full height, and the main column. The main column opens with the open-event strip (46px, River Wash, hairline below), then the page at 22px top and 28px side padding, stacking its blocks with a 16px gap: title and actions, count groups, filters, then the work area.

The work area puts the priority list and the map side by side: the list takes the remaining width and the map a fixed 288px column, 16px apart, with the map sticky 16px from the top. The table fills its panel width; the status stamp column sits at the far right. A page with a map may be wider than the others, up to 1312px where the others stop at 1024px, and the shell widens with it (Product Owner, 2026-12-21; 9GotStory/care-map#32).

Spacing is a dense form rhythm, not a strict 4/8 grid. The structural steps are 2, 4, 8, 12, 16, 22 and 28px; inside controls 6, 10 and 14px also occur. Control heights carry the touch contract: 38px on desktop, 42px for fields and rail links, 44px minimum for every target on a phone, 46px for status options and the sheet's buttons.

Responsive behaviour:
- **Below 1240px** (it was 1200px; the list's columns need 888px, Product Owner, 2026-12-21; 9GotStory/care-map#32): list and map stop sitting side by side. A List / Map toggle (segmented, in the module's cover colour when pressed) (รายการ / แผนที่) shows one at a time, and the map stops being sticky.
- **At 760px and below (phone):** the rail is replaced by a sticky 54px top bar in the cover colour with a 44px menu button. Body text rises to 16px. Page padding is 14px top, 16px sides and 96px bottom. Count groups become two-column grids. The table becomes a stack of person cards (10px apart): a 36px order-pin column on the left, then name, stamp and the rest of the row as labelled lines ("จุดอพยพ:", "อุปกรณ์:"). Header actions collapse to one full-width export button at the foot of the page; area changes and closing the event are desktop jobs. The update panel becomes a bottom sheet.

## Elevation & Depth

The system is flat. Depth is tonal: Booklet Paper ground, Card White panels, Header Band strips for table and map headers, and 1px hairlines (Ruled Line, Row Rule) separate everything. Content never casts a shadow.

`box-shadow` appears in two ways only. It draws rings, which are geometry rather than depth: the selected order pin's double ring, the evacuated stamp's inner rule, and the halo around the live-event dot. And it lifts the one true overlay, the phone's bottom sheet.

### Shadow Vocabulary
- **Sheet lift** (`box-shadow: 0 -8px 28px rgba(28,38,34,.18)`): the phone bottom sheet only, the single element that sits above the page.
- **Selection ring** (`box-shadow: 0 0 0 2px #fff, 0 0 0 4px` in the module's cover colour, `#1e4f86` in Flood): the selected order pin in the list, and the pin or group that holds the selected person on the map (The One Selection Mark Rule).
- **Evacuated inner rule** (`box-shadow: inset 0 0 0 2px #fff, inset 0 0 0 3px rgba(31,90,70,.4)`): the second ring inside the evacuated stamp.
- **Live halo** (`box-shadow: 0 0 0 3px rgba(30,79,134,.2)`): the dot that marks the open event in the strip.

### Named Rules
**The Paper Lies Flat Rule.** Nothing on the page casts a shadow. A shadow is allowed only on an element that physically covers the page (the phone sheet), and a ring drawn with `box-shadow` must read as a ring, never as lift.

## Shapes

Corners are gently rounded and consistent: 8px on controls, stamps and status options; 12px on panels, the map and phone person cards; 4px on small outlined tags, the Synthetic Data label and the focus outline; 16px on the bottom sheet's top corners. Fully round shapes are kept for things that are round in the world: order pins, the live-event dot, the proposed-episode chip and the Episode Capsule. The rail's current tab is squared on its right edge (8px on the left only), so it reads as a page tab opening into the paper.

Borders do the work shadows do elsewhere. Hairlines are 1px. State outlines are 1.5px (stamps, pins, the proposed chip, the outlined destructive action, messages), and the line style itself carries meaning: solid is settled, dashed is pending, dotted is missing or not yet done. The not-contacted stamp is the one squared form (3px): an empty box, not a ring.

Icons are inline SVG line drawings: round caps and joins, 1.6 to 2px stroke on a 16px or 18px box, drawn in currentColor. No icon fonts, no external icon packages.

**The Dashed Means Pending Rule.** A dashed outline always means "waiting for something": an awaiting-evacuation stamp, a proposed episode waiting for confirmation. Never use a dashed border decoratively.

## Components

### Status Stamp (signature)
The stamp is how Evacuation Status is recorded and read. It is a button, a fixed 188px wide on desktop so the column keeps one edge, and at least 44px tall (full width on a phone card); a long note truncates with an ellipsis and keeps its full text in a title, with a 1.5px outline in currentColor, 8px corners and a Card White fill. Inside, left to right: the 16px state glyph, the state word in bold, the effective time and recorder (or note) on a 13px Pencil Grey line beneath it, and an edit pencil in Faint Grey at the far right that darkens to ink on hover. The accessible name states the person and the current state ("อัปเดตสถานะของ … ตอนนี้: …"; without brackets, so that it still holds the words on the stamp. Product Owner, 2026-12-22, 9GotStory/care-map#32).

The state is carried by form before colour:
- **อพยพแล้ว (evacuated):** solid ring with a check; solid outline plus a second inner rule; Evacuated Green.
- **รออพยพ (awaiting evacuation):** dashed ring; dashed outline; River Blue.
- **ยังไม่ได้ติดต่อ (not yet contacted):** dotted empty box; dotted outline, squared 3px corners, no fill; ink. With nothing recorded, the second line reads "ยังไม่มีบันทึก" in italic.
- **ติดต่อไม่ได้ (unreachable):** struck ring (a ring with a diagonal stroke); solid outline; ink, never red.
- **อยู่ที่เดิม (staying in place):** half-solid, half-dashed ring with a short tick; solid outline with a dotted right edge; ink. Choosing it requires a reason.

The same five glyphs label the status count group and the options in the update panel, so a state looks the same wherever it appears.

**The Stamp Before Colour Rule.** Every Evacuation Status must be identifiable in greyscale by its glyph and outline style alone. Colour is a second signal, never the first.

**The Dated Stamp Rule.** A recorded status always shows when it took effect and who recorded it (for example "10:12 · รพ.สต.ห้วยหม้าย"). The effective time is entered by the person recording, separately from the time of saving.

### Follow-up Stamp
Where following one Person up stands in a PM2.5 Episode, on its follow-up list (9GotStory/care-map#45; Product Owner, 2026-12-17). It is a Status Stamp in form: the same glyphs, 1.5px outline and bold word. It is the button that records the next follow-up (Product Owner, 2026-12-21; 9GotStory/care-map#47): at least 44px tall, 188px wide on desktop and the full width of a phone card, with the edit pencil in Faint Grey at the far right that darkens to ink on hover. What dates it stands in the column beside it: the channel and result, the effective time and the recorder's organisation. The accessible name states the person and the state ("บันทึกการติดตามของ… ตอนนี้: ติดตามแล้ว"; without brackets, as on the Status Stamp. Product Owner, 2026-12-22, 9GotStory/care-map#273). A saved follow-up says so beneath it in the saved message, and the keyboard returns to it.
- **ยังไม่ได้ติดตาม (not yet followed up):** dotted empty box; dotted outline, squared 3px corners, no fill; ink.
- **ส่งต่อแล้ว รอผล (referred, outcome pending):** dashed ring; dashed outline; Haze Ochre.
- **ติดตามแล้ว (followed up):** solid ring with a check; solid outline; Haze Ochre. Never green, which means evacuated to safety: a follow-up does not say that the person is safe.
- **ติดต่อไม่ได้ (unreachable):** struck ring; solid outline; ink, never red.

**The Nobody Is Due Rule.** No stamp, count or order says that a follow-up is due or overdue. The list is in order of place and says so; sorting by the last follow-up is an order the reader asks for. The health officer's guidance is shown as text only. Sorting is a desktop job: on a phone or a tablet the column's heading is not a button.

### Follow-up Panel
Recording one follow-up (Product Owner, 2026-12-21; 9GotStory/care-map#47). It is the Update Panel, a bottom sheet on a phone and a centred dialog on desktop, in the PM2.5 cover colour: a checked option row takes a Haze Ochre outline over Haze Wash, and บันทึก is Haze Ochre. From the top:
- The title บันทึกการติดตาม with the Synthetic Data label, the line naming the person (name · village), and how they stand now ("ตอนนี้: …" with the last channel, result, time and unit). Someone whose referral waits for its outcome is told it is recorded in their history on the person page.
- ช่องทาง (โทรศัพท์, เยี่ยมบ้าน) and ผล (ติดต่อได้, ติดต่อไม่ได้), each two option rows side by side.
- Only once ติดต่อได้ is chosen: คำแนะนำที่ให้ and สิ่งที่มอบให้ as checkbox option rows from the declared lists, none chosen allowed, marked made up while the lists are synthetic; คัดกรองสัญญาณเตือน, which says that no item is approved while none is, and otherwise asks every approved item as a ใช่ / ไม่ใช่ pair; and ส่งต่อ as three rows (ไม่ส่งต่อ, หน่วยบริการหรือโรงพยาบาล with a select of master data, ที่อื่น with the one text field, up to 200 characters). Where no lists are in force it says so, and the channel and result are still recorded.
- วันที่ติดตามจริง and เวลา: left unchanged, it is the moment of saving; never later than now nor before the episode was confirmed.
- A save that got no answer says that saving again records it once.

### Follow-up History
Every follow-up of a Person, the latest first, in the PM2.5 section of their page (Product Owner, 2026-12-21; 9GotStory/care-map#47). Each is a card on Card White with a Ruled Line outline: the episode's name in Pencil Grey; the channel and result in bold; the advice, measures and screening in words; the dated stamp (effective time · unit · recorder); then any referral. A referral waiting for its outcome shows a dashed Haze Ochre "รอผลการส่งต่อ" beside a "บันทึกผลการส่งต่อ…" button; once recorded it reads "ผล: …" with its own stamp, and "(บันทึกหลังปิดเหตุการณ์)" when it came after the episode closed. Corrections fold under "แก้ไขแล้ว N ครั้ง", each with its reason, its stamp and every value it replaced. "แก้ไข…" is offered only while the episode is open.
- **บันทึกผลการส่งต่อ:** a panel like the Follow-up Panel: where and when the referral went, the outcomes as option rows, and when it happened, never before the referral.
- **แก้ไขบันทึกการติดตาม:** the Follow-up Panel's fields, filled with what stands, then a required เหตุผลที่แก้ไข (up to 200 characters) and the line "บันทึกเดิมจะถูกเก็บไว้ในประวัติ". A referral whose outcome is recorded is not offered for change: it says so in its place, and keeps its destination.

### Area-based Protection
What was done for the public in a PM2.5 Episode (Product Owner, 2026-12-21; 9GotStory/care-map#49). It stands on the open episode's page after the follow-up list and before how the episode began, and a link under the episode's area leads to it, past a list that may be long. Under its title one line says that it is for the public and is not counted with the people followed up. The same section is shown to a Service Unit and to the District Health Office.
- **Totals:** a table by subdistrict, measure and recording organisation, each quantity in bold with its own unit ("1,500 ชิ้น"). There is never a total across measures. On a phone, each subdistrict is a card. With nothing recorded it says ยังไม่มีการบันทึกมาตรการ, never a nought.
- **ดูทีละรายการ:** every action, the latest first, folded, each with its dated stamp.
- **บันทึกมาตรการ…:** the section's primary button, in Haze Ochre, beside the title and the full width of a phone. It opens a panel like the Follow-up Panel. From the top: for which organisation it is recorded; ตำบล, a select with none chosen and the episode's area first; มาตรการ, option rows two by two; จำนวน with the unit of the chosen measure beside it; วันที่ทำจริง and เวลา. The last line repeats what is about to be saved and says บันทึกแล้วแก้ไขไม่ได้, until 9GotStory/care-map#262 settles how a mistake is put right.
- A saved action closes the panel and says what was saved under the button, where the keyboard returns to. A save that got no answer says that pressing again unchanged records it once; pressed again with other values, it says that the first press was recorded and to check the totals before recording another.

### Reading History
One subdistrict's PM2.5 readings over time, on a page of its own opened by ดูย้อนหลัง in the watch view (Product Owner, 2026-12-25; 9GotStory/care-map#42). A segmented switch chooses 24 ชั่วโมง, 7 วัน (first) or 30 วัน, in Haze Ochre; the address keeps the choice. Under it stand the line saying that no health criteria are approved, then the source and nature.
- **One card for each averaging period,** never two on one chart, and all on the same scale: the period, the latest value with its freshness and time, the chart, then how many gaps there are and how long in all.
- **The line** is ink, 2px, over Ruled Line gridlines and a scale that starts at nought. The latest reading has a dot. A reading alone between two gaps has a smaller one, since no line shows it.
- **A gap** breaks the line, and is a Third Language band with dotted edges, saying ไม่มีข้อมูล where it has the room; one too narrow for two edges has one. It says that data is missing and never why. A period with no reading in the span says so in words, with no empty chart.
- **The pointer** reads out the nearest reading, or the gap, with its time. ดูเป็นตาราง folds out the same readings and gaps, the latest first, for the keyboard, a screen reader or an exact figure.

**The Line Does Not Judge Rule.** While no Level Bands are approved, no colour, band, threshold line or word on the chart says that the air is good or bad.

### Reading Status Tile
Every subdistrict's reading status on the District Health Office's home, after the work queues (Product Owner, 2026-12-25; 9GotStory/care-map#42). One tile, all of it one link to the PM2.5 section, with the subdistricts in order of code: a grid on desktop, a list on a phone. Each says ปัจจุบัน in Pencil Grey, or ข้อมูลไม่เป็นปัจจุบัน with the time of its data, or ไม่มีข้อมูล, in the Third Language. Where the averaging periods differ, each is stated by name. The tile's head says ยังไม่มีเกณฑ์ while no Level Bands are approved, and that the status does not tell good air from bad. It shows no PM2.5 figure. When the readings cannot be read, the tile says ไม่ทราบสถานะ and names no subdistrict.

### Episode Capsule
Where a PM2.5 Episode stands, beside its name on its own page and on the watch view (Product Owner, 2026-12-16). A fully round capsule, at least 28px tall, 13px/600 text and a 1.5px outline, in Haze Ochre while the episode is live. It is never a button. Its form says the state before its colour:
- **รอยืนยัน (proposed):** dashed outline, as the strip's proposed chip.
- **ยืนยันแล้ว (confirmed):** solid outline with a filled dot before the word.
- **ไม่ยืนยัน (dismissed):** solid Control Hairline outline, a struck ring before the Pencil Grey word. The word itself is never struck: a line across Thai letters hides their marks.
- **ปิดแล้ว (closed):** no outline, Header Band fill, Pencil Grey word.

It looks like neither a reading, which is a figure with violet data-quality tags, nor a follow-up's stamp. It is never red, and no state of it says that the air is good.

### Priority Mark
Priority is three ascending bars (7, 11 and 15px tall, 4px wide, 2px apart) followed by the Thai word. High fills all three bars and the word in Critical Red; mid fills two bars in ink with an ink word; low fills one bar in Pencil Grey with a Pencil Grey word at 600. Unfilled bars are Empty Bar. A district override shows as a 13px Pencil Grey line beneath ("ปรับโดย สสอ."). When priority cannot be calculated, no bars are drawn at all: the cell shows a data-quality tag ("ยังคำนวณไม่ได้") and the reason with a dotted underline. It never falls back to low.

**Priority Override (approved by the Product Owner, 2026-12-20; 9GotStory/care-map#31; refined the same day after the design check).**
- **In the cell:** with an override in force, the bars and the word show the level in force, which is the level the list is ordered by. The 13px Pencil Grey line beneath names who made it and keeps the calculated value: "ปรับโดย สสอ.สอง · คำนวณได้ กลาง", or "คำนวณได้: ยังคำนวณไม่ได้". It breaks only after the "·", never inside the calculated value.
- **The control:** only someone who holds the permission sees it, and only while criteria are in force. It is a small "ปรับ…" button under the mark, at least 44px tall on a phone. It opens a panel like the Update Panel: a centred dialog on desktop and a bottom sheet on a phone.
- **The panel:** a Title (ปรับความสำคัญ), the line naming the person (order · name · village), then the override in force with its reason, time and maker, if there is one. Next come the calculated value with its criteria version, the three levels as 46px option rows each with its Priority Mark, a required reason (up to 200 characters), and then ยกเลิก and บันทึก. A level that is already something says so at the row's end in Pencil Grey: "ระดับตอนนี้" for the level in force (the calculated one while nothing overrides it), "ค่าที่คำนวณได้" for the calculated one.
- **Withdrawing:** with an override in force, "ถอนการปรับ…" stands apart after a separator. It is an Irreversible action, ink-outlined. It turns the panel, retitled "ถอนการปรับความสำคัญ", to a line saying what the priority goes back to ("ความสำคัญจะกลับเป็น กลาง ตามที่คำนวณได้ และลำดับอาจเปลี่ยน", or that it cannot be worked out, and why), a "กลับไปปรับระดับ" text link back to the levels, a required reason and a "ถอนการปรับ" button. Once the override is withdrawn, the calculated value stands alone.
- **Sorting:** on a desktop, the ลำดับ, ชื่อ and สถานะ headings sort the list. ความสำคัญ is not a sort of its own, because ลำดับ is already the priority order. The line above the table names the sort and leads back to the default order; while the criteria await approval it says the numbers, not the sort, are provisional ("เรียงตามชื่อ · เลขลำดับยังเป็นลำดับชั่วคราว (เกณฑ์ยังรออนุมัติ)"). Every person keeps their order number under any sort. The order-pin column is there only while criteria are in force.

### Data-Quality Marks
- **Tag:** 13px/600 Data-Quality Violet text on Violet Wash, 1px violet outline, 4px corners, 20px tall. Used for states such as "ไม่มีหน่วยรับผิดชอบ" and "ไม่มีพิกัด". A flag for a Data Quality Review item still waiting for its decision has the same tag with a dotted outline.
- **Dotted underline:** a 1.5px dotted violet underline on inline text that names something missing ("ผู้ดูแลยังไม่บันทึก", "จุดอพยพยังไม่บันทึก").
- **No-coordinates pin:** the order pin with a dotted violet outline and violet number. The person stays in the list; the map footer says how many dwellings could not be placed.

### Possible-Duplicate Warning
A registration stopped because the Person may already be registered (9GotStory/care-map#14; Product Owner, 2026-12-16) is a question about the data, not a failure, so it is violet: a solid 1.5px Data-Quality Violet outline on Violet Wash, 8px corners, the first line 700 in violet, rows divided by Violet Hairline. It says that nothing was saved, takes the focus, and stands in the place of the save button until who is compared changes. The Person registered anyway carries the dotted "อาจซ้ำกัน" tag until the office decides. A save that failed keeps Critical Wash.

### Side-by-Side Comparison
Two records that may be one Person, compared fact by fact (9GotStory/care-map#60; Product Owner, 2026-12-16). It takes the list's place at full width: one Card White table, the name of the fact in Pencil Grey, then a column for each Person, whose head stays in view while the facts scroll. The sections are the person page's own, on Header Band rows. Values are in ink, with their Dated Stamp on a quiet line beneath so the two can be read across. A fact on which the records disagree carries the data-quality tag "ต่างกัน" on a Violet Wash row. A fact only one of them holds carries "มีข้างเดียว", and one with several values of which some are shared carries "ตรงกันบางส่วน", both with no wash: neither contradicts the other. Neither record is ever said to be the right one. On a phone the two values stand one above the other under the name of the fact, each beginning with whose it is.

### Count Groups
Counts sit in white grouped strips with hairline dividers, each cell a label (glyph plus word, 14px/600 Pencil Grey) over a Figure. On a PM2.5 Episode's follow-up list the group is not yet followed up, referred, followed up, unreachable, then the total; the District Health Office also sees it unit by unit in a table, with the people nobody is responsible for last. The status group always begins with not yet contacted, then awaiting, evacuated, staying and unreachable, then the total on a Header Band cell. Data-quality counts are a separate group with a Violet Hairline border, violet labels and dotted underlines. On a phone each group becomes a two-column grid.

The status counts follow the chosen unit and no other filter. On a phone, not yet contacted takes the first row to itself, and a last cell with nothing beside it fills its row. A cell that opens a list shows its figure in River Blue, underlined.

**District overview (approved by the Product Owner, 2026-12-17).** On a Flood Event's page the District Health Office sees, below the counts and above the filters, one table with a segmented switch, by unit (first) or by village. Its columns keep the order of the status counts, then the total and, by unit, when that unit last saved a status. Every figure opens the list behind it: River Blue and underlined, a nought in Pencil Grey. The Unassigned stand last, with a link to the queue where a unit is assigned. A unit that has saved nothing and a unit or village with nobody listed say so in the Third Language, never as a row of noughts. The overview always covers the whole area, whatever the list is kept to. On a phone the whole waits behind a button and each row is a card; a tablet (below 1024px), too narrow for the table, does the same.

While another unit's figures are being read, each shows an ellipsis: the figure before it is never left standing under the new choice.

**The Unknown Is Counted Rule.** "Not yet contacted" is always counted on its own and shown first. It is never folded into a total, a safe count or a progress figure.

### Buttons
- **Shape:** gently rounded (8px), 38px tall on desktop, 44px on a phone, 14px side padding, 600 weight, optional 18px line icon.
- **Default:** Card White with a Control Hairline outline and ink text; the outline darkens to Pencil Grey on hover.
- **Primary:** River Blue fill, white text; Deep River on hover. One per panel at most (the sheet's บันทึก).
- **Disabled:** Faint Grey text with a Ruled Line outline and a not-allowed cursor.
- **Text link button:** River Blue 600 text without a box (ล้างตัวกรอง).
- **Irreversible action:** the close-event action sits apart from the other actions, after a 1px by 30px Ruled Line separator with 22px space before it, as the last item. It is outlined only (1.5px) in ink, never filled at rest, its label ends with an ellipsis ("ปิดเหตุการณ์…") because a confirmation follows, and it fills with ink on hover or focus. Its weight comes from isolation and the confirmation, not from red.
- **Focus:** every interactive element shows a 2px Focus Blue outline offset 2px with 4px corners. Where its container clips what falls outside, as a Count Group does, the outline is drawn 2px inside instead.

### Inputs / Fields
- **Filter select:** a Card White box with a Control Hairline outline and 8px corners, 38px tall, holding a 14px Pencil Grey label and the 600-weight value inline.
- **Checkbox filter:** the same box with a 17px native checkbox tinted River Blue.
- **Field:** 42px tall, 10px side padding, Card White, Control Hairline outline, 8px corners, with its 14px Pencil Grey label above.
- **Status option:** a 46px row (8px corners, Ruled Line outline) holding a radio, the state glyph and the word. Checked, it takes its Module's cover colour: a River Blue outline and River Wash fill in Flood, a Haze Ochre outline and Haze Wash in PM2.5. Where several may be chosen, the same row holds a checkbox instead.
- **Messages:** saved is Saved Wash with a 1.5px Evacuated Green outline and Saved Ink text; it names the state and the time saved. A failure message says what failed and that the status kept its old value.

### Navigation
- **Rail (desktop):** River Blue, 200px, the wordmark and owner line at the top, the role and office at the foot. Each module link carries a 9 by 18px cover-colour swatch with a white hairline. Links are 42px tall, white 500 text, a faint white wash on hover. The current link becomes a Booklet Paper tab with River Blue 700 text, squared on the right so it joins the page.
- **Top bar (phone):** sticky, 54px, cover colour, "Care Map · น้ำท่วม" and a 44px menu button.
- **Open-event strip:** under the shell on every page while an event is open: the live dot, the event name in River Blue 700, when it was declared and for how long. A proposed episode in another module shows as a dashed chip in that module's cover colour with "รอยืนยัน". The Synthetic Data label sits at the far right.

### Priority List and Person Cards
A white panel with 12px corners. The header band is 40px of 13px/600 Pencil Grey labels; sortable headers carry a small sort glyph that strengthens when that column is sorted. Rows have 9px vertical padding, a Row Rule between them, Row Hover on hover and River Wash when selected. The first column is the order pin: a 28px white circle with a 1.5px ink outline and the order number in 14px/700. Missing values show a Faint Grey dash. People who are listed though a fact the list goes by is not recorded, such as a Primary Residence, stand last as a group of their own, under a Violet Wash band that counts them and says why they are there. On a phone each row becomes a card (12px corners, 12px by 14px padding) with a River Blue outline when selected.

**The people list (approved by the Product Owner, 2026-12-17; 9GotStory/care-map#19).** The registry's working list is the same panel without order pins: name with its flags, age, village and subdistrict, Dependency Level, medical device and, for the District Health Office, the Primary Responsible Unit. Name, age, village and Dependency Level can be sorted by; whoever it is not known of stands last either way, and the line above the table says so. Below 1024px the rows are cards and nothing is sorted from them.
- **Figures:** people and those on a device in one Count Group; Not Assessed, device not recorded and incomplete in the violet group beside it. They follow every filter.
- **Left out unasked:** a filter that asks for what is not recorded of everyone says in violet how many it leaves out for that reason ("อีก 20 คนยังไม่บันทึกผู้ดูแล จึงไม่อยู่ในรายชื่อนี้").
- **Due for review:** until an interval is set, the filter says so in words and shows no figures, never a nought.
- **Name search:** the filter box with "ค้น" at its end. The name is never in the address and is forgotten when the list is left.
- **On a phone** every filter but the name waits behind a "ตัวกรอง" button that says how many are in use, so that the list stays near the top.

### Map Companion
A white panel with a Header Band header ("แผนที่ · 7 จาก 8 หลัง") and 30px zoom buttons. The map shows sub-districts as white shapes on Header Band ground with Map Boundary outlines, the river in River Blue at low opacity, and place names in Sarabun. Pins repeat the list's order numbers. The map provider is not yet decided (ADR-0031); the specimen's map is a schematic drawing. Until it is, the sub-districts are the whole basemap, and no river is drawn.

As built (Product Owner, 2026-12-21; 9GotStory/care-map#32):
- **A pin is a Dwelling.** A white capsule with a 1.5px ink outline holds, for each person on the list who lives there, their status glyph and order number, three to a row. While no criteria are in force there is no number, only the glyph. Each person is a button of their own.
- **Pins that would cover each other** stand as one marker, "18 หลัง", with 8px corners. Pressing it goes closer until they part, and says to a screen reader what is then in sight ("แสดง 1 หลัง และ 2 กลุ่ม"; 9GotStory/care-map#274). Dwellings at one position are set side by side at the closest zoom.
- **Selecting.** "ดูบนแผนที่" stands beside the coordinates in the row; pressing the row still opens the person page. The map goes closer until the chosen pin and its name stand clear. Choosing a pin turns the list to that person's page and brings their row into view; it never filters the list. Pressing again lets go. A group that holds the chosen person takes the selection mark.
- **Moving.** The zoom buttons (44px on a phone), dragging, and the arrow keys when the map has the keyboard. Beside the list, "ข้ามไปแผนที่" before the table appears when the keyboard reaches it and takes the keyboard to the map. Until it is brought closer the map does not catch a finger, so the page scrolls.
- **Out of sight.** While any placed Dwelling is outside the frame, a line under the map says how many ("อีก 27 หลังอยู่นอกกรอบ"), with "ดูทั้งหมด" back to where the map opened.
- **Under the map**, in violet: "3 หลังไม่มีพิกัด", their order numbers when there are any, and that they are still on the list.
- **Below 1240px** "ดู <ชื่อ> ในรายชื่อ" under the map leads back to the row, and the keyboard goes with it. Beside the list it is there only while the row is on another page. The toggle brings the list back at the chosen row, or where it was left.
- **When it cannot be shown:** "แสดงแผนที่ไม่ได้ตอนนี้", "รายชื่อยังใช้งานได้ตามปกติ" and ลองอีกครั้ง, in the map's place. The list is untouched.

Beside a PM2.5 Episode's follow-up list (Product Owner, 2026-12-22; 9GotStory/care-map#46) it is the same panel, with these differences:
- **No numbers.** A pin holds only the follow-up glyph of each person who lives there, because the list is in no order of urgency (The Nobody Is Due Rule).
- **In the row,** "ดูบนแผนที่" stands under the address with no coordinates beside it: the list does not need them. A position nobody confirmed carries the tag "พิกัดยังไม่ยืนยัน", and a Dwelling without one "ไม่มีพิกัด".
- **Under the map,** Dwellings with no coordinates and people with no recorded address are counted on lines of their own ("3 หลังไม่มีพิกัด", "2 คนไม่ได้บันทึกที่อยู่หลัก"), since nobody knows how many Dwellings the latter are.
- **While nobody is recorded as living in the area** there is no map.

**The One Selection Mark Rule.** The selected person carries the same mark in the list and on the map: a pin filled in the module's cover colour, with an outer ring. The map pin adds a white name label outlined in that colour, and the list row takes its wash. In Flood that is River Blue and River Wash, in PM2.5 Haze Ochre and Haze Wash (The Cover Colour Rule; Product Owner, 2026-12-22; 9GotStory/care-map#46). The name comes from the list, never from the map's data. The row's "ดูบนแผนที่" is filled in the cover colour too, which is the mark in a list with no order pins. No other colour or shape means "selected".

### Update Panel / Bottom Sheet
On desktop the panel is a centred dialog, a white 12px panel with 16px padding: a Title, a line naming the person (order · name · village), the five status options, the effective-time field, then ยกเลิก and บันทึก side by side, 46px tall. On a phone it is a bottom sheet: fixed to the bottom, 16px top corners, Sheet lift, up to 86% of the viewport height, rising 24px into place over 0.32s (`cubic-bezier(.16,1,.3,1)`) only when the user has not asked for reduced motion.

The dialog is up to 460px wide, with a 1px Ruled Line outline and no shadow, over the page dimmed with Green-Black Ink at 40% (9GotStory/care-map#29). It stays a dialog now that there is a map, and does not move under it (Product Owner, 2026-12-21; 9GotStory/care-map#32). On every width:
- The line naming the person is name · village, with no order number until the list is ordered by priority. Under it stands how the person is now: the state with its detail, the effective time, the unit and who recorded it.
- What the chosen state needs comes between the options and the time: the Evacuation Location (or "ที่อื่นนอกรายการ" with a note), the reason for staying, or what was tried.
- The time comes with its day, since an event lasts for days. Left unchanged, it is the moment of saving.
- The two buttons stay at the foot of the panel while its fields scroll, and the Synthetic Data label is repeated in it, because the sheet covers the one in the strip.
- A failure is said in the panel with the choice kept. A saved status closes the panel, and the saved message stands under the stamp it changed, where the keyboard returns to.

### Synthetic Data Label
Every artifact carries "ข้อมูลสมมติ" as a small outlined label (12px/600 Pencil Grey, 1px Pencil Grey outline, 4px corners) in the event strip (ADR-0018).

**The Synthetic Label Rule.** No design artifact, specimen or demo may show a person's data without the Synthetic Data label in view. Names, phone numbers and places are invented ("สมมุติ", "ทดสอบ", "ตัวอย่าง", 081-000-xxxx). In the running application the label stays in view everywhere except a production deployment past the Real-Data Gate (ADR-0039).

### Resolved at the sign-off review (2026-12-09)
- Irreversible actions, such as closing an event, are ink, isolated by space and confirmed; they are never red.
- A failed save keeps Critical Wash, a 1.5px red outline and Critical Ink text, so a change that was not recorded cannot be missed. This is the only red outside the list, the counts and the map.
- The Control Hairline was darkened to #7f8b86, 3.5:1 on white and 3.3:1 on Booklet Paper, so every field and button boundary meets WCAG 2.2 AA.
- One-off radii were folded into the scale: count groups use the 12px panel radius and the map zoom buttons the 8px control radius.

## Do's and Don'ts

### Do:
- **Do** give every Evacuation Status its stamp form first (solid ring with check, dashed ring, dotted empty box, struck ring, half-dashed ring) and its colour second.
- **Do** show effective time and recorder on every recorded status.
- **Do** count "not yet contacted" separately and place it first in the status counts.
- **Do** keep the three state languages apart: bars and a word for priority, the stamp for Evacuation Status, violet with dotted underlines and outlined tags for data quality.
- **Do** let the active module's cover colour own the shell: registry #1f5a46, Flood #1e4f86, PM2.5 #8a6416.
- **Do** set everything in self-hosted Sarabun with tabular figures.
- **Do** keep phone targets at 44px or more and keep the person list leading on a phone, with the map one tap away.
- **Do** isolate irreversible actions behind a separator, outlined, last in the row, with an ellipsis label and a confirmation step.
- **Do** show the Synthetic Data label ("ข้อมูลสมมติ") on every design artifact and demo.
- **Do** write the "Care Map" wordmark as plain Sarabun 700 text with the owner line "สสอ.สอง".

### Don't:
- **Don't** use Critical Red for unreachable, overdue, alerts or decoration in the list, the counts or the map; it means high priority there.
- **Don't** render statuses as equal-weight coloured pills; two states that differ only by hue fail this system.
- **Don't** show a missing, stale or uncalculable value as low, zero, safe or blank: use the data-quality language.
- **Don't** put shadows on content; only the phone sheet lifts.
- **Don't** use a dashed outline for anything that is not pending.
- **Don't** create or imply a logo, emblem or mark for Care Map.
- **Don't** load fonts, icons or scripts from an external CDN (ADR-0031).
- **Don't** set Thai labels in uppercase transforms or add letter-spacing to them.
- **Don't** use Faint Grey for text that carries meaning; it is for disabled states and non-essential glyphs.
- **Don't** lighten the Control Hairline below 3:1 against its ground; it is the only thing that shows where an empty field is.
