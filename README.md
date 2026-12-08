# UK Energy Map

**▶ Run it in your browser: https://bounds94.github.io/UK-Energy/** (once GitHub Pages is switched on: see *Publishing* below)

An interactive map of where the UK's electricity comes from: every power station, a live picture of how green or fossil-heavy each region is right now, live output figures, carbon intensity and air pollution.

## Guided tour

A short tour starts every time the page loads. The page is softly blurred and dimmed, and each control is unblurred in turn with a card explaining what it does. Use **Next**/**Back** (or the arrow keys); **Skip tour** or Esc closes it. Replay it with the **?** button in the header, or **Take the tour again** at the bottom of the filters (on phones). Add `?notour` to the address to load without it.

## Two views

- **Overview**: the whole UK at a glance. A hexagon heat map shows each region's live **green vs fossil** generation share. Click a region for its full mix. Scroll or pinch to zoom in a little (up to about 3x) and drag to move around; **Whole UK** puts it back. Try to zoom further and a tip offers to open **Explore** at the same spot.
- **Explore map**: pan and zoom from the whole country down to street level. It shows about 2,750 power stations, sized by capacity and coloured by type. Click any site for its details and an estimate of its output right now.

## Search

The search box in the header finds:

- **Postcodes**, such as `LS1 4DY`, including partial ones as you type
- **Postcode districts**, such as `M1` or `SW1A`
- **Cities, towns and villages**
- **Power stations** by name

Place and postcode lookups use [postcodes.io](https://postcodes.io), which is free and needs no API key. Picking a result switches to the explore map, drops a pin and opens a card showing:

- the live electricity mix and carbon intensity for that area's grid region, looked up by postcode so it's exact
- the current air quality
- the power stations within 25 km

Press `/` anywhere to jump to the search box.

## Panels

Everything starts tucked away so the map gets the whole screen. Each floating panel has an arrow handle on its inner edge:

- **Filters (left)** tuck into a slim column with one coloured icon per energy type. Click an icon to turn that type on or off. The top two buttons switch the heat map on or off and show every type again.
- **Overview (right)** tucks away completely, leaving a labelled "Overview" handle at the screen edge.
- **Key:** the colour key sits behind a small **Key** button at the bottom left.

On phones, see "On a phone" below.

## On a phone

The phone layout keeps the map clear and puts everything else one tap away:

- **Top:** a floating search bar. The ☰ button opens filters and layers in a drawer.
- **Bottom:** a sheet showing "% renewable · g/kWh" and the Overview / Explore switch. Tap or swipe it up for the full panel; tapping the map drops it back down.
- **Top right:** the compact heat-map button and a **key** button that shows the legend only when you want it.
- The zoom buttons are hidden (pinch to zoom). Region labels show only the percentage.

## Heat map modes

The heat map starts switched off. While it's off, the Overview shows every power station as a dot in its type's colour, sized by capacity. Above the map is a compact **Heat map** control: the main button turns it on or off, and the small dropdown next to it chooses what it shows. Picking a type also switches the heat map on. The layers button at the top of the tucked icon column toggles it too. Opacity and "count nuclear as green" are under *Heat map settings* in the filters panel.


| Mode | Source | What it shows |
|---|---|---|
| Live: green vs fossil | NESO Carbon Intensity API (regional) | green ÷ (green + fossil) for each of the 14 GB regions, every 30 min |
| What's built (installed capacity) | Power station data | Capacity-weighted share of green vs fossil plants nearby (Gaussian smoothing, about 18 km) |
| Live: carbon intensity | NESO Carbon Intensity API | gCO₂/kWh by region |
| Live: air pollution | Open-Meteo (CAMS model) | NO₂, PM2.5, PM10, ozone, SO₂ or the European AQI, interpolated across the map |

The energy-type filters apply to everything: the plants, the installed-capacity heat map and the live regional share. For example, untick gas to see the share without it.

## Colours

The green energy types are shades of green: offshore wind, onshore wind, solar, biomass, and wave & tidal. **Hydro is blue.** Nuclear is yellow, coal is black, and the other fossil fuels are shades of red: gas, oil, gas CHP, and energy from waste. Storage uses light blue and purple.

## Live insights panel

- Renewable share and carbon intensity right now
- A donut chart of the national generation mix (hover over a slice or a legend row to highlight it)
- Auto-generated insights: biggest source, renewables vs fossil, cleanest and dirtiest region, the last 24 h compared with now, and interconnector flows
- Live output in MW by fuel (Elexon), plus energy over the last 24 h in GWh
- Charts of the last 24 h: generation by fuel, and carbon intensity
- A regional ranking you can click
- In the Explore view: the capacity in the area you're looking at, and the largest plants in it

## Running it

It's a static site with no build step and no API keys. Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

It needs internet access for the map tiles and live APIs. If a live source is unavailable, the app says so and keeps working with the rest (the heat map falls back to installed capacity).

## Publishing (GitHub Pages)

`.github/workflows/pages.yml` publishes the site on every push. Switch it on once:

1. Go to **Settings → Pages** in this repo.
2. Under *Build and deployment*, set **Source** to **GitHub Actions**.
3. Go to the **Actions** tab, open *Deploy to GitHub Pages*, and click **Run workflow** (or just push a commit).

The site goes live at https://bounds94.github.io/UK-Energy/. On a free GitHub plan, Pages only works for **public** repositories. A private repo needs GitHub Pro.

## Data and caveats

- **Power stations:** [WRI Global Power Plant Database](https://datasets.wri.org/dataset/globalpowerplantdatabase) v1.3 (CC BY 4.0). It is current to about 2021. `scripts/source/corrections.json` marks closures (all coal, Dungeness B, Hinkley Point B, Hunterston B), converts Drax to biomass, and adds major newer sites (Hornsea 2, Moray East/West, Seagreen, Triton Knoll, Neart na Gaoithe, Dogger Bank A, Viking, Keadby 2 and others) at approximate positions. Small and rooftop solar is largely missing.
- **Region borders** are approximate. Each map cell is assigned to the nearest of a set of seed points per DNO licence area (`REGION_SEEDS` in the build script).
- **Live output (MW)** from Elexon only covers transmission-metered generation, so most solar and small wind is missing. The per-plant "output now" is an estimate: the plant's capacity × its fleet's current load factor.
- **Northern Ireland** is on the map but isn't covered by the GB live regional data.
- Air quality figures are modelled (CAMS European forecast), not station measurements.

## Rebuilding the data

```sh
python3 scripts/build_data.py
```

This regenerates `data/plants.js`, `data/land.js` and `data/hexes.js` from `scripts/source/`.

## Project layout

```
index.html          page layout
css/style.css
js/config.js        energy types, colours, regions, API endpoints
js/live.js          live data fetchers (Carbon Intensity, Elexon, Open-Meteo)
js/charts.js        small SVG charts with hover tooltips
js/app.js           maps, heat maps, filters, panels
js/search.js        header search (postcodes, places, power stations)
js/tour.js          guided tour shown on each load
data/               generated data (do not edit by hand)
scripts/            data build script and source data
vendor/leaflet/     Leaflet 1.9.4 (BSD-2-Clause)
```
