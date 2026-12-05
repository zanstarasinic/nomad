# NOMAD design: Money weather

Chosen by the owner on 2026-12-04 from a direction round (after rejecting dark slate as too busy and plain white as too generic).

## Idea
The month is weather. A sky gradient sits behind every page and changes with the month's state, so the mood of the money is visible before reading a number. Inspired by Apple Weather; clean like Apple, ChatGPT, Claude and Notion.

| State | When | Label | Sky (top → bottom) | Accent |
|---|---|---|---|---|
| clear | spending within plan | Jasno ☀ | `#1557C8 → #2C74E2 → #5C9BEC → #9CC4F3` | `#1F6FE0` |
| mixed | current month more than 5% over plan by today | Spremenljivo ⛅ | `#3D2F7E → #7C3F86 → #C2587A → #EE9363` | `#B4507A` |
| storm | monthly limit passed | Nevihta ⛈ | `#161C2A → #2A3245 → #475069 → #7A8299` | `#4B5670` |

Logic: `frontend/src/lib/weather.ts`. CSS: `[data-weather]` on the app root in `App.tsx`, tokens in `frontend/src/index.css`.

## Materials
- **Sky**: absolute band behind content (`.sky`, 360px; `.sky-tall` on Overview 800px desktop / 1120px phone), masked to fade into the page ground `#F2F4F7`. Two soft glows drift slowly (off under reduced motion).
- **Frost**: tiles that sit on the sky (`.frost`): white 14% (8% in storm), 22px blur, 1px white 22% border, white text (`.on-sky`, secondary `.soft` = white 78%).
- **Cards**: below the sky, white, radius 22px, soft shadow, dark text `#0D0D0D` / `#6B6B6B`.
- **Sidebar**: frosted white 75% with blur, so the sky shows through at the top.
- Data bars on white cards use the weather accent (`var(--accent)`); on frost they are white.

## Type
SF Pro (system) everywhere, tabular figures via `.num`, never monospace. Hero amount 112px / 84px phone, weight 200 (extralight), tracking -0.05em, like a temperature. Page titles 34/600 white on the sky. Card titles 15–17/600.

## Overview
Month switcher and frosted Sinhroniziraj on the sky; weather icon + label; giant safe-to-spend; one-line state ("Porabljaš hitreje od plana. Še 28 dni."). Frosted tiles: "Ta mesec" (spent of limit, white progress line, tick = plan by today) and "Zadnjih 30 dni" (`DailyBars.tsx`, white bars, today solid). White cards below: Prihaja (next 3 bills, hide with confirm + undo) and Kategorije (top 5, accent bars, click opens Transakcije).

## Rules
- Few elements per screen; details live on their own pages.
- Hiding or deleting always asks first, states the effect, and offers undo or a way back.
- All UI text Slovenian; money `€1.234,56` via `eur()`.
- No monospace, no multi-colour category palettes, no gridlines or chart legends, no equations on screen, no dark-slate dashboard look.
