# UI review: TTMM against other split apps (2026-12-21)

## What was looked at

**Viewed directly** (live sites, in a browser):
- Split apps: Splitwise, Tricount, Settle Up, Splid, Spliit (its demo group no longer loads data), Kittysplit, Splitser (its English page is a 404).
- Neobrutalist references: Gumroad, neobrutalism.dev, neobrutalism.com (formerly RetroUI).

**From published reviews and case studies:**
- Splitwise-alternative roundups (AlternativeTo, Finny, Tricount's India comparison), covering Splid, SplitMyExpenses, Cino, Splitty and others.
- PhonePe's design write-up on its split-expenses feature, and Google Pay's split flow.
- A Pratt critique of the Splitwise mobile app (Feb 2026), and a university Splitwise usability study.
- Nielsen Norman Group, "Neobrutalism: Definition and Best Practices" (2025).

Most of these apps are native and sit behind accounts, so their in-app screens were judged from store screenshots, case studies and general knowledge, not hands-on use.

## Patterns worth taking

| Pattern | Seen in | TTMM before | Change |
|---|---|---|---|
| A category icon on every expense row, guessed from the description | Splitwise, Tricount, Settle Up, Splid | Every row had a date box, repeating the day header above it | Category tile on rows, guessed as you type, changeable in the editor |
| Adding an expense is its own focused screen | Splitwise, Tricount, Splid | The editor sat under the full group header and tabs (≈270 px on phones) | Expense pages show only a compact "← Group" bar |
| Settle-up shows payer → arrow → payee | Splitwise (praised by Pratt) | Already done | Kept |
| Status shown by colour *and* words | Splitwise, NN/g | Already done | Kept. The settled/balance chip lost its button-like shadow: it isn't clickable (Pratt: things that look tappable must be) |
| Section tabs all visible on phones | Spliit (icon tabs), Settle Up | "Settings" tab hidden off-screen, with no hint to scroll | Four equal tabs that fit at 320 px |
| A balance summary beside the list on wide screens | Splitwise web (3 columns) | Big empty margins at 1440–1920 px | Balances panel next to expenses from 1280 px |
| Activity grouped by day | Splitwise, Settle Up | One long list | "Today", "Yesterday", dates |
| NN/g: whitespace, tap targets, 2–3 strong colours | – | Mostly done | Fixed under-sized links on People |

## Problems found, by screen size

**320–412 px (phones)**
- **Bug:** Home, the editor, expense details, Balances and People were wider than the screen at 320–375 px, so cards were cut off on the right. Cause: grids with columns set only for wider screens let their automatic column grow to fit the widest content. Fixed once in `index.css`: a grid is one shrinkable column unless it sets its own columns.
- The group header put "Invite" alone on its own line, and the Settings tab off-screen.
- Expense rows cut "Rohan paid ₹8,000 · 1 per…" short. Details now wrap to a second line.
- People: "Add yours", "Change" and "Add UPI ID" were 17–20 px tall text links. They're now 44 px targets.

**768 px (tablet, nav rail)**
- "Add expense" under the rail's coin was left-aligned while everything else in the rail is centred.
- The header buttons wrapped onto their own line.

**1024 px (small laptop)**
- Balances split into two columns too early: names were cut ("R…", "Kaustubh (y…"), and "Aditi pays → Rohan" broke across lines. It now uses two columns only from 1280 px.

**1440–1920 px (desktop)**
- Group pages were a narrow 896 px column in a wide window. Expenses now get a balances panel beside them.

## Kept as is
- The "Bill Stub" look: lilac canvas, saffron, a torn-edge stub for the one bold element, hard shadows only on things you can press.
- Two type families, Bricolage Grotesque for headings and Figtree for text, as NN/g recommends: a bold display face plus a neutral body face.
