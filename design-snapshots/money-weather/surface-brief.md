---
version: 1
slug: "frontend-src-pages-overview-tsx"
primary_target: "frontend/src/pages/Overview.tsx"
related_targets: ["frontend/src/App.tsx"]
---

Scope: Pregled (Overview) and the app shell; all pages share the sky. Mode: Operate.

Audience/job: the owner, daily glance: safe to spend today, month state, last 30 days, next bills, where money went.

## Direction contract

THESIS: The month as weather: a live sky (clear, changeable, storm) behind the app tells the money's mood before any number. Refuses the generic white dashboard and the dense dark telemetry board.

OWN-WORLD: State-driven sky gradients (blue / violet-rose sunset / slate storm) fading into #F2F4F7, frosted glass tiles with white text on the sky, white 22px cards below, SF Pro with an extralight 112px hero figure, one accent per weather.

STORY: Owner sees the weather and today's safe amount, checks the month tile and 30-day bars, then reads upcoming bills and categories, drilling down or hiding a false bill with confirm and undo.

FIRST VIEWPORT: Sky fills the top. Month switcher left, frosted Sinhroniziraj right. Centered weather icon + label, hero amount, "varno za porabo danes", one state line. Two frosted tiles: Ta mesec (1 part) and Zadnjih 30 dni (1.6 parts). White cards Prihaja and Kategorije start just below.

FORM: Seed 9fe1f934 (operate). Owner chose Impeccable's pick "Money weather" over the assigned "Prihodi" bus-board direction and the colour-coded-sections challenger, via the structured question tool.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
