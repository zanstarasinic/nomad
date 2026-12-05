# Restore "Money weather" design (saved 2026-12-04)

From the project root:

```
rm -rf frontend/src && cp -R design-snapshots/money-weather/src frontend/src
cp design-snapshots/money-weather/tailwind.config.js design-snapshots/money-weather/index.html frontend/
cp design-snapshots/money-weather/DESIGN.md DESIGN.md
cd frontend && npm install && npm run build
```

Then restart `npm run dev` (Vite caches the Tailwind config).
