# UK Data Centre Map

An interactive map of where the UK's data centres are, and roughly how much **electricity** and **water** each one uses.

Built from the [UK Energy Map](https://github.com/bounds94/UK-Energy): same layout, panels, search and tour, with power stations swapped for data centres. It has a single overview map (no street-level Explore view). Scroll or pinch to zoom in on clusters such as London and Slough.

## What it shows

- **About 40 of the UK's larger and better-known data centres**: hyperscale & cloud, colocation, and AI & supercomputing sites. Each is a circle sized by its estimated electricity (or water) use.
- **What each type is for**, in a "Types of data centre" section of the panel, in each site's pop-up and when you hover the type icons:
  - **Hyperscale & cloud:** huge sites run by, or built for, one big tech company to power its online services and cloud.
  - **Colocation:** shared sites where many companies rent space for their own servers.
  - **AI & supercomputing:** sites for training and running AI models, and for scientific research.
- **Planned and under-construction sites** (switch them on in the filters): Google Waltham Cross, the North East and Teesside AI Growth Zones, Culham, Nscale's AI sites and others. They're drawn as faint dashed circles.
- **Heat map** with four modes: electricity use, water use, totals by region, and the live carbon intensity of each region's grid.
- **Overview panel**: total electricity and water a year (compared with homes and Olympic swimming pools), the biggest users, a league table of regions, insights, and exactly how the estimates are worked out.
- **About the data** button in the top bar (ⓘ on phones): a quick summary of where each kind of figure comes from, with the full detail below it.
- **Search** for a postcode, town, operator or data centre. A place zooms the map there and shows the data centres within 25 km and how clean the local grid is right now.

## The numbers are estimates

UK data centres don't have to publish their energy or water use, so every figure is worked out from the site's IT (server) capacity:

- **Electricity** = IT capacity × average load × PUE × 8,760 hours
- **Water** = IT capacity × average load × 8,760 hours × litres per kWh for the cooling type

| Type | Average load | PUE | Default cooling |
|---|---|---|---|
| Hyperscale & cloud | 70% | 1.25 | adiabatic |
| Colocation | 55% | 1.45 | adiabatic |
| AI & supercomputing | 80% | 1.20 | direct liquid |

Water per kWh of server energy: air / dry coolers 0.05 L, liquid 0.1 L, adiabatic 0.25 L, evaporative towers 1.8 L.

Where an operator publishes a site's PUE or cooling type, that is used instead. In the sidebar you can switch between **typical**, **worst-case (all evaporative)** and **best-case (all dry)** cooling, and change the average server load, to see how much the answer moves.

## Editing the data

All sites are in [`data/datacentres.js`](data/datacentres.js), one row per site:

```
[name, operator, type, itMW, lat, lon, status, town, cooling, pue, mwBasis, note]
```

- `mwBasis` is `"reported"` for a published figure or `"assumed"` for a placeholder where nothing is published.
- Positions are approximate.
- Add a row to add a site. No build step is needed.

The figures were compiled by hand and are worth checking against operators' own pages before you rely on them.

## Running it

It's a static site: open `index.html`, or serve the folder (for example `python3 -m http.server`). The included GitHub Actions workflow publishes it to GitHub Pages on every push to `main`. Turn it on under Settings → Pages → Source: **GitHub Actions**.

## Data sources

- Live grid carbon intensity: [NESO Carbon Intensity API](https://carbonintensity.org.uk)
- Places and postcodes: [postcodes.io](https://postcodes.io)
- Coastline: Natural Earth. Region borders are approximate.
