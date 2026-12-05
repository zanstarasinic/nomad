# NOMAD design: Retro arcade

Pixel-art, game-like theme chosen by the owner on 2026-12-04 ("Retro arcade" flavour). The previous "Money weather" design is saved in `design-snapshots/money-weather/` (see its RESTORE.md).

## Idea
NOMAD as an arcade cabinet screen: deep navy night with a slow pixel starfield and very faint CRT scanlines (7% opacity), chunky pixel panels, a coin counter for today's safe-to-spend and an HP bar for what is left of the monthly limit.

## Palette (`frontend/src/index.css`)
| Role | Value |
|---|---|
| Screen | `#0B0A1F`; panels `#15133A`; raised/hover `#221E5C`; sidebar `#100E2E` |
| Pixel borders | `#2C2870` (panels), `#4B45A8` (controls, frosted panels) |
| Text / secondary | `#F4F1E8` / `#A6A2D4` |
| Cyan (player, primary, nav active, data) | `#2CE8F5` |
| Yellow (money, coins, titles, focus) | `#FFD23F` |
| Green / yellow / magenta HP by status | `#3DFF7A` V REDU · `#FFD23F` POZOR · `#FF3DA8` PREKORAČENO |
| Magenta (to-review badge, over limit) | `#FF3DA8`; orange warnings `#FF8A1F` |
| Hard shadow | `#050414` |

Status logic: `frontend/src/lib/weather.ts` sets `data-weather` (clear / mixed / storm) on the app root; CSS maps it to `--hp`.

## Type
- **Press Start 2P** (self-hosted, SIL OFL, `frontend/public/fonts/`): page titles (yellow, hard shadow, blinking cyan cursor), card titles (12px uppercase cyan), buttons (10px uppercase), month name, status word, and the big hero figures (`.px.num`: today's amount, € left in the HP panel).
- **SF Pro** (system): all other text and every small number (`.num` = tabular figures, weight 600), so lists, tables and sentences stay easy to read. Toned down on 2026-12-05 after the owner found all-pixel text hard to read.

## Materials and motion
- Pixel panels (`.card`): 4px stepped border with notched corners and an 8×10px hard drop shadow. No rounded corners anywhere.
- Buttons (`.btn`, primary `.go` cyan): pixel border, hard shadow, press down 4px on click.
- Segmented meters: `.blocks-x` (category bars), `.blocks-y` (30-day columns), HP bar of 20 blocks.
- Icons: `pixelarticons` (MIT) via `frontend/src/lib/icons.tsx`, crisp edges.
- Motion uses `steps()`: starfield drift, blinking cursor/status dot, stepped bar growth. All off under reduced motion.

## Overview
Month switcher + SINHRONIZIRAJ; hero panel "VARNO ZA PORABO DANES" with status (● POZOR) and a big yellow coin amount; "TA MESEC" HP panel (heart, € left, 20-block bar, ▼ marks where it should be today); "ZADNJIH 30 DNI" stacked pixel columns (today yellow, dotted average line); PRIHAJA (next 3 bills, hide with confirm + undo) and KATEGORIJE (segmented bars, click opens Transakcije).

## Rules
Few elements per screen; hiding or deleting always asks first, states the effect, offers undo or a way back; Slovenian UI; money `€1.234,56` via `eur()`.
