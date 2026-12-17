# Trash Tabs — Totally Accurate Raccoon Battles

A TABS-style 3D battle sim where every unit is a wobbly raccoon. Built with Three.js, Vite, and a CC0 rigged raccoon model by Quaternius.

**Play online:** https://blog.wytamma.com/trash-tabs/ (GitHub Pages; the `wytamma.github.io/trash-tabs/` URL redirects here)

## Run

```bash
git clone https://github.com/Wytamma/trash-tabs.git
cd trash-tabs
bun install
bun run dev      # http://127.0.0.1:5173
```

Production build: `bun run build` → `dist/` (preview with `bun run preview`).

## Deploy

Pushes to `main` build and deploy the site to GitHub Pages via `.github/workflows/deploy.yml`. To deploy manually, open the repository's **Actions → Deploy to GitHub Pages → Run workflow**.

## Play

- **Campaign**: 6 stages (Backyard → Junkyard) on the Trash Trail, with budgets, enemy intel, unlockable raccoon classes, and saved progress in `localStorage`. Early stages are forgiving; later ones require counter-picks and a proper formation (keep Slingers behind a Tank/Bruiser frontline, spread out against Tumblers, and bring heavy anchors against the Trash King). `Auto-Fill` gives a baseline army but is not tuned to win every stage.
- **Sandbox**: unlimited budget, both teams, both sides of the field. `Randomize` fills a mixed scrap, or pick Blue/Red and place anywhere on that side.
- **Placement**: click a unit card, then click the highlighted ground. Placed units stay selected and can be dragged; click an empty spot to move, or use `Sell`. Right-click cancels the active card; `Esc` deselects.
- **Battle**: `Start Battle`, then watch physics do the rest. `Pause / Esc` offers resume, restart, quit to map, or quit to menu.
- **Camera**: left-drag to orbit, wheel to zoom, right-drag to pan during placement.
- **Team builder**: `Auto-Fill` spends the budget and lays out a spread formation for you; `Clear` resets your side. You can drag any auto-placed unit to fine-tune the matchup.

Unit roster: Scrapper, Bruiser, Slinger, Tumbler, Trash Tank, Trash King.

## Controls

| Action | Input |
| --- | --- |
| Orbit camera | Left-drag on ground |
| Zoom | Mouse wheel |
| Pan camera | Right-drag (placement phase) |
| Place / select unit | Left-click |
| Move placed unit | Drag it |
| Cancel card | Right-click / `Esc` |
| Pause / back | `Esc` / `P` |

## Credits

- Raccoon model: [Quaternius](https://poly.pizza/m/xMmx6VQP3r) via Poly Pizza, CC0.
- Fonts: Lilita One, Nunito (Google Fonts, OFL).
- Engine: Three.js. Everything else (environment, UI, procedural props, audio, physics) is original in this repo.
