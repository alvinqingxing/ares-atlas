# Ares Atlas

**Live site:** [ares-atlas.com](https://ares-atlas.com)

An interactive 3D terraforming atlas of Mars chronicling Kim Stanley Robinson's *Mars* trilogy (*Red Mars*, *Green Mars*, and *Blue Mars*) from **2027 to 2212**.

Built as a fast, self-contained static web app using **React 19**, **TypeScript**, **Tailwind CSS v4**, and **vanilla Three.js**—with procedurally generated MOLA-inspired topography, custom GLSL planetary shaders, and procedural 3D orbital megastructures. No backend or API keys required.

## Features

- **185-Year Canonical Timeline (2027–2212):** Scrub or play (`0.5×` / `1×` / `2×`) across 16 curated milestones—6 *Red Mars*, 5 *Green Mars*, and 5 *Blue Mars*—with diamond markers and aligned timeline anchors highlighting key political watersheds (`2027 Landing`, `2061 Rev I`, `2107 Dorsa Brevia`, `2127 Rev II`, `2212 Rev III`).
- **Real-Time Procedural Terraforming Shaders:** Watch oceans fill Hellas, Argyre, Valles Marineris, and Vastitas Borealis; pioneer lichens evolve into tundra and alpine forests; polar ice caps retreat; the 2061 equatorial cable scar and Kasei/Ares aquifer floods erupt; night-side city lights spread; and the sky shift from burnt amber to azure blue.
- **3D Orbital Megastructures & Telemetry:** Inspect Phobos (with Stickney crater, UNTA garrison, and 2061 breakup debris ring), Deimos, the Clarke and New Clarke space elevators (with animated climber cars and spinning counterweight stations), and the 12-petal Soletta solar mirror, complete with era-aware mechanical status panels.
- **Map Overlays & Lighting Modes:**
  - **Overlays:** Switch between **Natural**, **MOLA Elevation** (hypsometric relief + contour lines), **Surface Temperature** (with `0°C` freezing isotherm), and **Water & Biosphere**.
  - **Lighting:** Toggle **Sun (Terminator)**, **Daylight** (shadow-free landmark inspection), and **Night** (global city lights, glowing moholes, and cable scar).
- **Interactive Telemetry & Searchable Index:** Explore live settlement shoreline/submersion status (*Dry*, *Coastal*, *Submerged*), scrub interactive 2027–2212 SVG trajectory charts for pressure, temperature, and water coverage, and search or filter all landmarks and milestones.
- **Shareable Deep Links:** Copy URLs capturing exact year, focused landmark, overlay mode, and lighting state.

## Deep-Link Query Parameters

| Parameter | Values | Example |
| :--- | :--- | :--- |
| `year` | `2027`–`2212` | `?year=2061` |
| `focus` | Any marker or milestone ID (e.g. `underhill`, `phobos`, `soletta`, `burroughs`, `valles-marineris`) | `?year=2061&focus=phobos` |
| `mode` | `natural`, `elevation`, `temperature`, `water` | `?year=2168&mode=elevation` |
| `light` | `terminator`, `daylight`, `night` | `?year=2212&light=night` |

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Play / pause timeline |
| `←` / `→` | Step to previous / next milestone |
| `H` | Hide / show bottom timeline dock |
| `Esc` | Close active detail, index, stats, or about sheet |

## Getting Started

**Prerequisites:** Node.js 18+

```bash
# Install dependencies
npm install

# Start the local dev server (http://localhost:3000)
npm run dev
```

### Build & Type-Check

```bash
# Run TypeScript type-checking
npm run lint

# Build static production bundle into dist/
npm run build

# Preview the production build locally
npm run preview
```

Because Ares Atlas is a pure static frontend, the built `dist/` folder can be deployed directly to GitHub Pages, Cloudflare Pages, Netlify, Vercel, or any static host.

## Project Structure

```text
├── index.html                    # Entry HTML & Google Fonts
├── src/
│   ├── App.tsx                   # Viewport layout, URL sync, 60fps labels & timeline dock
│   ├── index.css                 # Tailwind v4 theme & custom range slider styles
│   ├── components/
│   │   ├── AboutSheet.tsx        # Welcome / project overview modal
│   │   ├── AtlasSheet.tsx        # Searchable & filterable milestone/marker index
│   │   ├── DetailSheet.tsx       # Landmark, milestone, hydro & orbital status sheet
│   │   ├── StatsSheet.tsx        # Interactive SVG terraforming trajectory charts
│   │   └── useDialogA11y.ts      # Escape close, Tab focus trap & focus restoration
│   └── mars/
│       ├── data.ts               # Canonical timeline, markers, orbital status & atmosphere model
│       ├── terrain.ts            # Procedural MOLA-inspired heightmap & custom GLSL shaders
│       ├── orbital.ts            # Procedural 3D models (Phobos, Deimos, elevators, Soletta)
│       └── engine.ts             # Three.js scene, spherical fly-to, raycasting & occlusion
├── LICENSE                       # MIT License
└── package.json
```

## Credits

Created by [Alvin Cheng-Hin Lim](https://alvinlim.dev). Inspired by Kim Stanley Robinson's *Mars* trilogy (*Red Mars*, *Green Mars*, *Blue Mars*).

## License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.
