# TTMM design language: "Bill Stub"

Light only. Neobrutalist (thick black borders, hard offset shadows), built on the neobrutalism.dev components.

## What the research showed (26 sites, Dec 2026)

App-like references were the useful ones. The agency and portfolio sites were mostly
animation showpieces with little interface to learn from.

| Site | What to take | What to leave |
|---|---|---|
| neobrutalism.dev "Tally" dashboard | App frame of white panels with a 2px black rule, not floating cards. Sidebar groups, active item as a filled bordered pill, user chip pinned to the bottom. Stat card: label, big number, small delta badge. Tinted canvas behind white panels. | Sparkline clutter |
| neobrutalism.dev "Planly" SaaS | Product demo as the hero (a real board, not a stock picture). Small tilted "sticker" badge on the demo. Window frame with three dots. | Decorative stars and blobs everywhere; yellow highlight on one headline word |
| neobrutalism.com (ex-RetroUI) | Compact dense sidebars, square icon tiles, one dark "most popular" card for contrast | All-caps headlines (shouty on a phone) |
| neobrutalism.dev home and charts | Bordered charts with hard shadows | |
| Gumroad | One loud colour and a round coin-like logo mark that carries the brand | Black page |
| Duolingo | One primary action per screen, chunky "pressable" buttons, generous space, a friendly mark | Mascot |
| curry.cafe, Roze Bunker | Hand-made, local personality; a frame around the viewport | Marquees and vertical text (hurt usability) |
| Problem Studio, Even/Odd, Stefan Vitasović, Bruno Tomé, Lydia Amaruch, eloyb, oxyz3, DesignThinkers, mbrown, Magram, HEY, BoldKit, voidUI (down) | Confidence with big type | Loaders, splash screens and scroll-jacking: wrong for a money app |

## Tokens

| Token | Hex | Use |
|---|---|---|
| Canvas | `#EFEAFF` | page background (lilac); replaces the cream, which read as a generic template |
| Surface | `#FFFFFF` | panels, cards, inputs |
| Ink | `#000000` | text, borders, shadows |
| Saffron (main) | `#FFC93C` | brand, primary actions, the logo's "tera" half |
| Jamun (accent) | `#A88BFF` | trip and day tags, the logo's "mera" half, selected chips |
| Mint (owed) | `#3DDC97` | "you get back" |
| Chilli (owe) | `#FF6B6B` | "you owe" |
| Settled | `#E6E2F0` | all square |

Status is never shown by colour alone: always an icon and words.

**Type:**
- **Bricolage Grotesque** for headings, amounts and the wordmark. Its condensed, ink-trap feel suits receipts and sets this app apart from the usual Space Grotesk.
- **Figtree** for body text: friendly and very readable at small sizes.
- Both are bundled, so they work offline.
- Sentence case everywhere. No all-caps eyebrow labels, and no highlighting a single headline word.

**Shape:**
- 2px borders, 4px hard shadow, 12px radius on panels and 10px on controls.
- Coins (the Add button, the logo and avatars) are circles.

## The one bold thing: the bill stub

The overall-balance card, the public pay page and the bill preview are drawn as paper bill stubs, with a zig-zag torn bottom edge and a perforation line. Everything else stays quiet: white panels, black rules, a single saffron action.

## Logo: the split coin

A coin cut in two, with the halves pulled apart and offset: saffron ("tu tera", yours) and jamun ("main mera", mine). The halves have a black outline and a hard shadow. The wordmark is lowercase `ttmm` in Bricolage Grotesque, extra bold.

## Layout

```
phone (<640)                         laptop (>=1024)
┌──────────────────────┐             ┌────────┬──────────────────────────────┐
│ (coin) ttmm   avatar │  top bar    │ (coin) │ Page title          actions  │
├──────────────────────┤             │ ttmm   ├──────────────────────────────┤
│  canvas              │             │        │  canvas                      │
│  ┌ bill stub ──────┐ │             │ Home   │  ┌ bill stub ┐ ┌ panel ─────┐ │
│  │ ₹3,275 back     │ │             │ Groups │  └/\/\/\/\/\/┘ │            │ │
│  └/\/\/\/\/\/\/\/\/┘ │             │ ...    │  ┌ panel ─────────────────┐  │
│  ┌ panel ──────────┐ │             │        │  └────────────────────────┘  │
├──────────────────────┤             │ (user) │                              │
│ Home Groups (+) Act Me │ tab bar   └────────┴──────────────────────────────┘
```

- Content is left-aligned. Only empty states and the sign-in card are centred.
- Tablet (640–1023) uses a slim rail with icon and label.
