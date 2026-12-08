/* UK Energy Map - main application. */
(function () {
  const { TYPES, TYPE_BY_KEY, GROUPS, CI_FUELS, ELEXON_FUELS, REGIONS, AIR, live, charts, typeIcon } = window.UKE;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const fmt = (v, d = 0) => (v == null || isNaN(v) ? "–" : Number(v).toLocaleString("en-GB", { maximumFractionDigits: d, minimumFractionDigits: d }));
  const fmtMW = (mw) => (mw >= 1000 ? fmt(mw / 1000, 1) + " GW" : fmt(mw, mw < 10 ? 1 : 0) + " MW");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ------------------------------------------------------------------ static data
  const HEX = window.UKE_HEXES;
  const KX = 111.32 * Math.cos((HEX.lat0 * Math.PI) / 180), KY = 110.57;
  const hexes = HEX.cells.map(([lat, lon, region, land], i) => {
    const ring = [];
    for (let k = 0; k < 6; k++) {
      const a = ((60 * k + 30) * Math.PI) / 180;
      ring.push([lat + (HEX.r_km * 1.06 * Math.sin(a)) / KY, lon + (HEX.r_km * 1.06 * Math.cos(a)) / KX]);
    }
    return { i, lat, lon, region, land: !!land, x: lon * KX, y: lat * KY, ring };
  });
  const nearestHex = (lat, lon) => {
    const x = lon * KX, y = lat * KY;
    let best = null, bd = Infinity;
    for (const h of hexes) {
      const d = (h.x - x) ** 2 + (h.y - y) ** 2;
      if (d < bd) { bd = d; best = h; }
    }
    return { hex: best, km: Math.sqrt(bd) };
  };

  const plants = window.UKE_PLANTS.map(([name, type, mw, lat, lon, year, status, note], id) => {
    const p = { id, name, type, mw, lat, lon, year, status, note, x: lon * KX, y: lat * KY };
    p.region = nearestHex(lat, lon).hex.region;
    return p;
  });

  // region centroids (from land cells) and bounds
  const regionInfo = {};
  for (const h of hexes) {
    const r = (regionInfo[h.region] = regionInfo[h.region] || { n: 0, lat: 0, lon: 0, bounds: L.latLngBounds([]) });
    r.bounds.extend([h.lat, h.lon]);
    if (!h.land) continue;
    r.n++; r.lat += h.lat; r.lon += h.lon;
  }
  for (const r of Object.values(regionInfo)) { r.lat /= r.n; r.lon /= r.n; }
  regionInfo[1].lat = 57.3; regionInfo[1].lon = -4.3; // keep the label on the mainland, not pulled toward Shetland

  // ------------------------------------------------------------------ state
  const MIN_MW_STEPS = [0, 1, 5, 10, 50, 100, 500, 1000];
  const state = {
    view: "overview",
    types: new Set(TYPES.map((t) => t.key)),
    minMW: 0,
    showClosed: false,
    nuclearGreen: false,
    heatOn: false, // off by default; switch on from the sidebar or the rail
    heatMode: "live_green",
    airVar: "nitrogen_dioxide",
    opacity: 0.75,
    regionSort: "green",
    data: {},
  };
  const plantVisible = (p) => state.types.has(p.type) && p.mw >= state.minMW && (state.showClosed || p.status !== "closed");
  const isGreen = (type) => {
    const g = TYPE_BY_KEY[type].group;
    return g === "renewable" || (state.nuclearGreen && g === "lowcarbon");
  };
  const isFossil = (type) => TYPE_BY_KEY[type].group === "fossil";

  // ------------------------------------------------------------------ colour scales
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgb2hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  function ramp(stops) {
    const s = stops.map(([v, c]) => [v, hex2rgb(c)]);
    const f = (v) => {
      if (v == null || isNaN(v)) return null;
      if (v <= s[0][0]) return rgb2hex(s[0][1]);
      for (let i = 1; i < s.length; i++) {
        if (v <= s[i][0]) {
          const t = (v - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
          return rgb2hex(s[i - 1][1].map((a, k) => a + (s[i][1][k] - a) * t));
        }
      }
      return rgb2hex(s[s.length - 1][1]);
    };
    f.css = () => `linear-gradient(90deg, ${stops.map(([v, c]) => `${c} ${((v - stops[0][0]) / (stops[stops.length - 1][0] - stops[0][0])) * 100}%`).join(", ")})`;
    return f;
  }
  // diverging: fossil red <- neutral grey -> green
  const greenScale = ramp([[0, "#991b1b"], [0.25, "#dc6b5a"], [0.5, "#d4d4d0"], [0.75, "#5fae6e"], [1, "#14532d"]]);
  // sequential single hue (brown-red) for carbon intensity
  const ciScale = ramp([[0, "#fbeee6"], [100, "#f0b48f"], [200, "#c9603a"], [300, "#8a2c12"], [400, "#4a1406"]]);
  // sequential single hue (purple) for air pollution
  const airScale = (v) => ramp(AIR[state.airVar].stops.map((s, i, a) => [s, ["#f4f1fb", "#d8cdf2", "#b29ae4", "#8462cf", "#5b33a8", "#371a6e"][Math.round((i / (a.length - 1)) * 5)]]))(v);
  const NO_DATA = "#c9ccc9";

  // ------------------------------------------------------------------ heat values
  const CI_TO_TYPES = {
    wind: ["wind_onshore", "wind_offshore"], solar: ["solar"], hydro: ["hydro"], biomass: ["biomass"],
    nuclear: ["nuclear"], gas: ["gas", "chp"], coal: ["coal"], oil: ["oil"],
  };
  const fuelEnabled = (fuel) => (CI_TO_TYPES[fuel] || []).some((t) => state.types.has(t));

  /** green share from a Carbon Intensity mix {fuel: perc}, honouring filters */
  function mixGreenShare(mix, respectFilters = true) {
    let g = 0, f = 0;
    for (const [fuel, perc] of Object.entries(mix)) {
      if (respectFilters && !fuelEnabled(fuel)) continue;
      const grp = CI_FUELS[fuel] && CI_FUELS[fuel].group;
      if (grp === "renewable" || (grp === "lowcarbon" && state.nuclearGreen)) g += perc;
      else if (grp === "fossil") f += perc;
    }
    return g + f > 0 ? g / (g + f) : null;
  }

  function capacityField() {
    // Gaussian kernel (sigma 18 km) of filtered, operating capacity onto each hex
    const sigma = 18, cut2 = (3 * sigma) ** 2, k = -1 / (2 * sigma * sigma);
    const vis = plants.filter((p) => plantVisible(p) && p.status !== "closed" && (isGreen(p.type) || isFossil(p.type)));
    return hexes.map((h) => {
      let g = 0, f = 0;
      for (const p of vis) {
        const d2 = (p.x - h.x) ** 2 + (p.y - h.y) ** 2;
        if (d2 > cut2) continue;
        const w = p.mw * Math.exp(d2 * k);
        if (isGreen(p.type)) g += w; else f += w;
      }
      return { g, f };
    });
  }

  function airField() {
    const pts = (state.data.air || []).filter((p) => p.values[state.airVar] != null);
    if (!pts.length) return null;
    const P = pts.map((p) => ({ x: p.lon * KX, y: p.lat * KY, v: p.values[state.airVar] }));
    return hexes.map((h) => {
      let ws = 0, vs = 0;
      for (const p of P) {
        const d2 = (p.x - h.x) ** 2 + (p.y - h.y) ** 2 + 25;
        const w = 1 / d2;
        ws += w; vs += w * p.v;
      }
      return vs / ws;
    });
  }

  /** -> [{fill, alpha, text}] per hex for the current heat mode */
  function heatStyles() {
    const reg = state.data.regional && state.data.regional.regions;
    switch (state.heatMode) {
      case "live_green":
        return hexes.map((h) => {
          const r = reg && reg[h.region];
          const s = r ? mixGreenShare(r.mix) : null;
          return { fill: s == null ? NO_DATA : greenScale(s), alpha: s == null ? 0.35 : 1,
            text: r ? `${REGIONS[h.region]}: <b>${s == null ? "–" : fmt(s * 100)}%</b> green vs fossil` : `${REGIONS[h.region]}: no live regional data` };
        });
      case "intensity":
        return hexes.map((h) => {
          const r = reg && reg[h.region];
          return { fill: r ? ciScale(r.intensity) : NO_DATA, alpha: r ? 1 : 0.35,
            text: r ? `${REGIONS[h.region]}: <b>${r.intensity} g/kWh</b> (${r.index})` : `${REGIONS[h.region]}: no live regional data` };
        });
      case "air": {
        const field = airField();
        return hexes.map((h, i) => {
          const v = field && field[i];
          return { fill: v == null ? NO_DATA : airScale(v), alpha: v == null ? 0.35 : 1,
            text: v == null ? "Air quality loading…" : `${AIR[state.airVar].label}: <b>${fmt(v, 1)} ${AIR[state.airVar].unit}</b> (interpolated)` };
        });
      }
      case "capacity_green":
      default: {
        const field = capacityField();
        return field.map(({ g, f }, i) => {
          const tot = g + f;
          const s = tot > 0 ? g / tot : null;
          const alpha = tot > 0 ? Math.min(1, 0.25 + Math.log10(1 + tot) / Math.log10(1 + 800)) : 0;
          return { fill: s == null ? NO_DATA : greenScale(s), alpha,
            text: tot > 0 ? `Nearby capacity: <b>${fmt(s * 100)}% green</b><br>${fmtMW(g)} green · ${fmtMW(f)} fossil (weighted)` : "No nearby generation" };
        });
      }
    }
  }

  // ------------------------------------------------------------------ maps
  const UK_BOUNDS = L.latLngBounds([49.85, -8.3], [60.9, 1.9]);

  function makeHexLayer(map, pane, interactive) {
    const renderer = L.canvas({ pane, padding: 0.3 });
    const group = L.layerGroup();
    const polys = hexes.map((h) => {
      const poly = L.polygon(h.ring, { renderer, stroke: false, fillOpacity: 0, interactive, smoothFactor: 0 });
      poly._hex = h;
      group.addLayer(poly);
      return poly;
    });
    let styles = [];
    if (interactive) {
      group.eachLayer((poly) => {
        poly.on("mousemove", (e) => {
          const s = styles[poly._hex.i];
          if (s) charts.showTip(s.text, e.originalEvent);
        });
        poly.on("mouseout", charts.hideTip);
        poly.on("click", (e) => { charts.hideTip(); openRegionPopup(map, poly._hex.region, e.latlng); });
      });
    }
    return {
      group,
      update() {
        styles = heatStyles();
        polys.forEach((poly, i) => {
          const s = styles[i];
          poly.setStyle({ fillColor: s.fill, fillOpacity: state.heatOn ? s.alpha * state.opacity : 0 });
        });
      },
      styleAt: (i) => styles[i],
    };
  }

  // --- overview map: whole UK, fixed, no tiles
  const ov = L.map("map-overview", {
    // a little movement allowed: zoom up to ~1.5 levels (about 3x) in and drag around the UK (limits set in fitOverview)
    zoomControl: false, dragging: true, scrollWheelZoom: true, doubleClickZoom: true, boxZoom: false,
    keyboard: true, touchZoom: true, inertia: false, zoomSnap: 0.05, zoomDelta: 0.5, wheelPxPerZoomLevel: 140, attributionControl: true,
  });
  ov.attributionControl.setPrefix(false).addAttribution("Coastline: Natural Earth");
  ov.createPane("land").style.zIndex = 300;
  ov.createPane("hex").style.zIndex = 350;
  ov.createPane("ovplants").style.zIndex = 450;
  ov.createPane("labels").style.zIndex = 650;
  L.geoJSON(window.UKE_LAND, { pane: "land", interactive: false, style: { color: "#8d9a93", weight: 0.8, fillColor: "#ffffff", fillOpacity: 0.7 } }).addTo(ov);
  const ovHex = makeHexLayer(ov, "hex", true);
  ovHex.group.addTo(ov);
  L.geoJSON(window.UKE_LAND, { pane: "labels", interactive: false, style: { color: "#4f5c55", weight: 0.9, fill: false } }).addTo(ov);
  const ovLabels = L.layerGroup().addTo(ov);
  // keep fitted content clear of the floating glass panels
  function mapPad(extra = 16) {
    const cs = getComputedStyle(document.documentElement);
    const gap = parseFloat(cs.getPropertyValue("--gap")) || 14;
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    const b = document.body.classList;
    if (narrow) {
      const top = $(".topbar").offsetHeight + $("#heatbar .heatbar-inner").offsetHeight + gap * 3;
      const bottom = ($("#sheet-peek").offsetHeight || 80) + gap;
      return { paddingTopLeft: [gap + extra / 2, top + extra / 2], paddingBottomRight: [gap + extra / 2, bottom + extra / 2] };
    }
    const left = !narrow ? $("#sidebar").offsetWidth + gap * 2 : gap;
    const right = !narrow && !b.contains("hide-panel") ? $("#panel").offsetWidth + gap * 2 : gap;
    const top = $(".topbar").offsetHeight + $("#heatbar .heatbar-inner").offsetHeight + gap * 3;
    return { paddingTopLeft: [left + extra, top + extra], paddingBottomRight: [right + extra, gap + extra] };
  }
  function popupOpts() {
    const p = mapPad(10);
    return { maxWidth: 300, autoPanPaddingTopLeft: L.point(p.paddingTopLeft), autoPanPaddingBottomRight: L.point(p.paddingBottomRight) };
  }
  // fit the UK into the space between the panels; the fitted zoom becomes the floor, with a little room to zoom in.
  // If someone has zoomed or panned, leave their view alone unless they ask to reset.
  let ovFit = null, ovMoved = false;
  function fitOverview(force) {
    if (ovMoved && !force) return;
    const pad = mapPad(8);
    const z = ov.getBoundsZoom(UK_BOUNDS, false, L.point(pad.paddingTopLeft).add(pad.paddingBottomRight));
    ov.setMinZoom(z - 0.25);
    ov.setMaxZoom(z + 1.5);
    ov.fitBounds(UK_BOUNDS, { ...pad, animate: !!force, duration: 0.5 });
    ovFit = { z: ov.getZoom(), pad };
    ovMoved = false;
    syncOvReset();
  }
  function syncOvReset() { const r = $("#ov-reset"); if (r) r.hidden = !ovMoved; }
  ov.on("moveend", () => {
    if (!ovFit) return;
    // keep the middle of the view over the UK so it can't be dragged off into the sea
    const c = ov.getCenter(), lim = UK_BOUNDS.pad(-0.12);
    if (!lim.contains(c)) {
      ov.panTo([Math.min(lim.getNorth(), Math.max(lim.getSouth(), c.lat)), Math.min(lim.getEast(), Math.max(lim.getWest(), c.lng))]);
      return;
    }
    const fitted = ov.getBoundsZoom(UK_BOUNDS, false, L.point(ovFit.pad.paddingTopLeft).add(ovFit.pad.paddingBottomRight));
    ovMoved = ov.getZoom() > fitted + 0.1 || !ov.getBounds().pad(0.02).contains(UK_BOUNDS);
    syncOvReset();
  });
  fitOverview();

  // --- explore map: pan & zoom to street level
  const ex = L.map("map-explore", { zoomControl: true, minZoom: 4, maxZoom: 19, worldCopyJump: false, preferCanvas: true });
  ex.fitBounds(UK_BOUNDS);
  ex.createPane("hex").style.zIndex = 350;
  ex.createPane("plants").style.zIndex = 450;
  ex.getPane("hex").style.pointerEvents = "none";
  const BASEMAPS = {
    light: L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' }),
    dark: L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' }),
    osm: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }),
    satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" }),
  };
  let basemap = BASEMAPS.light.addTo(ex);
  const exHex = makeHexLayer(ex, "hex", false);
  exHex.group.addTo(ex);
  const plantRenderer = L.canvas({ pane: "plants", padding: 0.3, tolerance: 3 });
  const plantLayer = L.layerGroup().addTo(ex);
  const regionLabelLayer = L.layerGroup();
  const airLayer = L.layerGroup();

  // heat map fades as you zoom in, so plants and streets stay readable
  const heatZoomFade = () => {
    const z = ex.getZoom();
    ex.getPane("hex").style.opacity = z <= 8 ? 1 : z >= 12 ? 0.25 : 1 - ((z - 8) / 4) * 0.75;
  };
  ex.on("zoomend", heatZoomFade);

  // ------------------------------------------------------------------ plants layer
  const markers = new Map();
  const plantRadius = (p, z) => {
    const base = 1.6 + Math.sqrt(p.mw) * 0.42;
    return Math.max(2.5, Math.min(48, base * Math.pow(1.25, z - 6)));
  };
  function markerFor(p) {
    let m = markers.get(p.id);
    if (m) return m;
    const t = TYPE_BY_KEY[p.type];
    const closed = p.status === "closed";
    m = L.circleMarker([p.lat, p.lon], {
      renderer: plantRenderer, radius: plantRadius(p, ex.getZoom()), bubblingMouseEvents: false,
      fillColor: t.color, fillOpacity: closed ? 0.25 : 0.88, color: closed ? t.color : "#ffffff",
      weight: closed ? 1.5 : 1, dashArray: closed ? "3 3" : null,
    });
    m.bindTooltip(() => `<b>${esc(p.name)}</b><br>${t.label} · ${fmtMW(p.mw)}${closed ? " · closed" : ""}`, { direction: "top", offset: [0, -4] });
    m.bindPopup(() => plantPopup(p), popupOpts());
    m._plant = p;
    markers.set(p.id, m);
    return m;
  }
  // overview: when the heat map is off, every plant is a dot in its type colour, sized by capacity
  const ovPlantRenderer = L.canvas({ pane: "ovplants", padding: 0.2, tolerance: 2 });
  const ovPlantLayer = L.layerGroup().addTo(ov);
  const ovMarkers = new Map();
  function ovMarkerFor(p) {
    let m = ovMarkers.get(p.id);
    if (m) return m;
    const t = TYPE_BY_KEY[p.type];
    const closed = p.status === "closed";
    m = L.circleMarker([p.lat, p.lon], {
      renderer: ovPlantRenderer, radius: Math.max(1.8, Math.min(13, 1.2 + Math.sqrt(p.mw) * 0.27)),
      fillColor: t.color, fillOpacity: closed ? 0.2 : 0.9, color: closed ? t.color : "rgba(255,255,255,.85)",
      weight: closed ? 1 : 0.6, dashArray: closed ? "2 2" : null, bubblingMouseEvents: false,
    });
    m.bindTooltip(() => `${typeIcon(p.type, 16)} <b>${esc(p.name)}</b><br>${t.label} · ${fmtMW(p.mw)}${closed ? " · closed" : ""}`, { direction: "top", offset: [0, -3] });
    m.bindPopup(() => plantPopup(p, `<button class="btn" data-fly-plant="${p.id}">Show on the explore map →</button>`), popupOpts());
    ovMarkers.set(p.id, m);
    return m;
  }
  function refreshOverviewPlants() {
    ovPlantLayer.clearLayers();
    if (state.heatOn) return;
    plants.filter(plantVisible).sort((a, b) => b.mw - a.mw).forEach((p) => ovPlantLayer.addLayer(ovMarkerFor(p)));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fly-plant]");
    if (!b) return;
    ov.closePopup();
    flyToPlant(plants[+b.dataset.flyPlant]);
  });

  function refreshPlants() {
    plantLayer.clearLayers();
    if (!$("#lyr-plants").checked) return;
    // big plants first so small ones draw on top and stay clickable
    plants.filter(plantVisible).sort((a, b) => b.mw - a.mw).forEach((p) => plantLayer.addLayer(markerFor(p)));
  }
  ex.on("zoomend", () => {
    const z = ex.getZoom();
    plantLayer.eachLayer((m) => m.setRadius(plantRadius(m._plant, z)));
  });

  // fleet load factors for a rough "output now" estimate per plant
  function fleetLoadFactors() {
    const e = state.data.elexon;
    if (!e) return {};
    const cap = {};
    for (const p of plants) {
      if (p.status === "closed") continue;
      // Elexon wind only counts transmission-connected farms, so compare against larger sites
      if ((p.type === "wind_onshore" || p.type === "wind_offshore") && p.mw < 30) continue;
      cap[p.type] = (cap[p.type] || 0) + p.mw;
    }
    const lf = {};
    const add = (codes, types) => {
      const mw = codes.reduce((a, c) => a + (e.latest.mw[c] || 0), 0);
      const c = types.reduce((a, t) => a + (cap[t] || 0), 0);
      if (c > 0) types.forEach((t) => (lf[t] = { lf: Math.min(1, Math.max(0, mw / c)), mw, cap: c }));
    };
    add(["WIND"], ["wind_onshore", "wind_offshore"]);
    add(["NUCLEAR"], ["nuclear"]);
    add(["CCGT", "OCGT"], ["gas", "chp"]);
    add(["BIOMASS"], ["biomass"]);
    add(["NPSHYD"], ["hydro"]);
    add(["PS"], ["pumped_storage"]);
    add(["OIL"], ["oil"]);
    return lf;
  }

  function plantPopup(p, extra = "") {
    const t = TYPE_BY_KEY[p.type];
    const closed = p.status === "closed";
    const lf = fleetLoadFactors()[p.type];
    const reg = state.data.regional && state.data.regional.regions[p.region];
    let aq = "";
    if (state.data.air) {
      let best = null, bd = Infinity;
      for (const a of state.data.air) {
        const d = (a.lat - p.lat) ** 2 + ((a.lon - p.lon) * 0.58) ** 2;
        if (d < bd) { bd = d; best = a; }
      }
      if (best) aq = `<tr><td>Air nearby</td><td>NO₂ ${fmt(best.values.nitrogen_dioxide, 0)} · PM2.5 ${fmt(best.values.pm2_5, 1)} µg/m³</td></tr>`;
    }
    return `<div class="pop">
      <h3>${esc(p.name)}</h3>
      <div class="t">${typeIcon(p.type, 22)}${t.label}${closed ? ' · <span class="closed">Closed</span>' : ""}</div>
      <table>
        <tr><td>Capacity</td><td><b>${fmtMW(p.mw)}</b></td></tr>
        ${p.year ? `<tr><td>Opened</td><td>${p.year}</td></tr>` : ""}
        ${!closed && lf ? `<tr><td>Output now</td><td>~${fmtMW(p.mw * lf.lf)} <span class="muted">(estimate: the GB ${t.label.toLowerCase()} fleet is at ${fmt(lf.lf * 100)}% of capacity)</span></td></tr>` : ""}
        <tr><td>Region</td><td>${REGIONS[p.region]}${reg ? ` · ${reg.intensity} g/kWh` : ""}</td></tr>
        ${aq}
        <tr><td>Location</td><td>${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}</td></tr>
      </table>
      ${p.note ? `<div class="note">${esc(p.note)}</div>` : ""}
      ${extra}
    </div>`;
  }

  // ------------------------------------------------------------------ region popups & labels
  function regionHtml(id) {
    const r = state.data.regional && state.data.regional.regions[id];
    const inRegion = plants.filter((p) => p.region === id && p.status !== "closed");
    const capBy = {};
    inRegion.forEach((p) => (capBy[TYPE_BY_KEY[p.type].group] = (capBy[TYPE_BY_KEY[p.type].group] || 0) + p.mw));
    const totalCap = Object.values(capBy).reduce((a, b) => a + b, 0);
    let mixHtml = '<p class="muted">No live regional data for this area.</p>';
    if (r) {
      const entries = Object.entries(r.mix).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      mixHtml = `<div class="mini">${entries.map(([f, v]) => `<div title="${CI_FUELS[f].label} ${v}%" style="flex:${v};background:${CI_FUELS[f].color}"></div>`).join("")}</div>
        <table>${entries.map(([f, v]) => `<tr><td><span class="swatch" style="display:inline-block;background:${CI_FUELS[f].color}"></span> ${CI_FUELS[f].label}</td><td>${fmt(v, 1)}%</td></tr>`).join("")}</table>
        <table><tr><td>Carbon intensity</td><td><b>${r.intensity} g/kWh</b> (${r.index})</td></tr></table>`;
    }
    return `<div class="pop"><h3>${REGIONS[id]}</h3>${mixHtml}
      <table><tr><td>Installed (in map data)</td><td>${fmtMW(totalCap)} across ${inRegion.length} sites<br>
      ${GROUPS.filter((g) => capBy[g.key]).map((g) => `${g.label}: ${fmtMW(capBy[g.key])}`).join("<br>")}</td></tr></table>
      ${state.view === "overview" ? `<button class="btn" data-zoom-region="${id}">Explore this region →</button>` : ""}</div>`;
  }
  function openRegionPopup(map, id, latlng) {
    L.popup(popupOpts()).setLatLng(latlng).setContent(regionHtml(id)).openOn(map);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-zoom-region]");
    if (!b) return;
    const id = +b.dataset.zoomRegion;
    ov.closePopup();
    setView("explore");
    ex.fitBounds(regionInfo[id].bounds, mapPad(20));
  });
  ex.on("click", (e) => {
    const { hex, km } = nearestHex(e.latlng.lat, e.latlng.lng);
    if (km < HEX.r_km * 1.5) openRegionPopup(ex, hex.region, e.latlng);
  });

  function refreshRegionLabels() {
    const reg = state.data.regional && state.data.regional.regions;
    ovLabels.clearLayers();
    regionLabelLayer.clearLayers();
    for (const [id, info] of Object.entries(regionInfo)) {
      const r = reg && reg[id];
      let val = "";
      if (state.heatMode === "intensity") val = r ? `${r.intensity} g` : "";
      else if (state.heatMode === "live_green") { const s = r && mixGreenShare(r.mix); val = s != null ? fmt(s * 100) + "%" : ""; }
      const short = REGIONS[id].replace(" England", "").replace("North Wales & Merseyside", "N Wales & Mersey");
      if (val) {
        ovLabels.addLayer(L.marker([info.lat, info.lon], {
          pane: "labels", interactive: false,
          icon: L.divIcon({ className: "region-label overview-label", html: `<span class="rl-name">${short}<br></span><b>${val}</b>`, iconSize: [110, 30], iconAnchor: [55, 15] }),
        }));
      }
      const s = r && mixGreenShare(r.mix, false);
      regionLabelLayer.addLayer(L.marker([info.lat, info.lon], {
        interactive: false,
        icon: L.divIcon({ className: "region-label", html: `<b>${REGIONS[id]}</b><br>${r ? `${fmt(s * 100)}% green · ${r.intensity} g/kWh` : "no live data"}`, iconSize: null, iconAnchor: [60, 14] }),
      }));
    }
  }

  function refreshAirLayer() {
    airLayer.clearLayers();
    for (const a of state.data.air || []) {
      const v = a.values[state.airVar];
      if (v == null) continue;
      airLayer.addLayer(L.circleMarker([a.lat, a.lon], {
        radius: 9, fillColor: airScale(v), fillOpacity: 0.95, color: "#fff", weight: 2, bubblingMouseEvents: false,
      }).bindTooltip(`<b>${AIR[state.airVar].label}</b>: ${fmt(v, 1)} ${AIR[state.airVar].unit}<br>` +
        Object.entries(AIR).filter(([k]) => k !== state.airVar && a.values[k] != null).map(([k, d]) => `${d.label}: ${fmt(a.values[k], 1)} ${d.unit}`).join("<br>")));
    }
  }

  // ------------------------------------------------------------------ legend
  function refreshLegend() {
    const parts = [];
    if (state.heatOn) {
      if (state.heatMode === "live_green" || state.heatMode === "capacity_green") {
        parts.push(`<h3>${state.heatMode === "live_green" ? "Live generation: green vs fossil" : "What's built: green vs fossil capacity"}</h3>
          <div class="ramp" style="background:${greenScale.css()}"></div>
          <div class="ends"><span>All fossil</span><span>50/50</span><span>All green</span></div>
          <div class="note">Green ÷ (green + fossil)${state.nuclearGreen ? ", nuclear counted as green" : ", nuclear, imports and storage excluded"}.${state.heatMode === "capacity_green" ? " Capacity is the most plants could produce, not what they're making now. Fainter = less built nearby." : " Grey = no live data."}</div>`);
      } else if (state.heatMode === "intensity") {
        parts.push(`<h3>Carbon intensity of generation</h3><div class="ramp" style="background:${ciScale.css()}"></div>
          <div class="ends"><span>0</span><span>200</span><span>400+ gCO₂/kWh</span></div>`);
      } else {
        const a = AIR[state.airVar];
        parts.push(`<h3>${a.label}</h3><div class="ramp" style="background:linear-gradient(90deg,#f4f1fb,#d8cdf2,#b29ae4,#8462cf,#5b33a8,#371a6e)"></div>
          <div class="ends"><span>${a.stops[0]}</span><span>${a.stops[a.stops.length - 1]}+ ${a.unit}</span></div><div class="note">Modelled (CAMS), interpolated between points.</div>`);
      }
    }
    if ((state.view === "explore" && $("#lyr-plants").checked) || (state.view === "overview" && !state.heatOn)) {
      const shown = TYPES.filter((t) => state.types.has(t.key));
      parts.push(`<h3 style="margin-top:8px">Power stations <span class="muted">(size = capacity)</span></h3><div class="types">${shown.map((t) => `<span>${typeIcon(t.key, 18)}${t.label}</span>`).join("")}</div>`);
    }
    $("#legend").innerHTML = parts.join("");
    $("#legend").hidden = !parts.length;
  }

  // ------------------------------------------------------------------ filter UI
  function buildFilters() {
    const cap = {};
    plants.forEach((p) => { if (p.status !== "closed") cap[p.type] = (cap[p.type] || 0) + p.mw; });
    $("#type-filters").innerHTML = GROUPS.map((g) => {
      const types = TYPES.filter((t) => t.group === g.key);
      return `<div class="type-group"><label class="switch"><input type="checkbox" data-grp="${g.key}" checked /> ${g.label}</label>
        ${types.map((t) => `<label class="type-row"><input type="checkbox" data-type="${t.key}" checked />${typeIcon(t.key, 24)}<span class="l">${t.label}</span><span class="cap">${cap[t.key] ? fmtMW(cap[t.key]) : ""}</span></label>`).join("")}</div>`;
    }).join("");
    $("#type-filters").addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.grp) {
        TYPES.filter((x) => x.group === t.dataset.grp).forEach((x) => (t.checked ? state.types.add(x.key) : state.types.delete(x.key)));
      } else if (t.dataset.type) {
        t.checked ? state.types.add(t.dataset.type) : state.types.delete(t.dataset.type);
      }
      syncFilterChecks();
      refreshAll();
    });
    $$(".quick button").forEach((b) => b.addEventListener("click", () => {
      const g = b.dataset.group;
      state.types = new Set(TYPES.filter((t) => g === "all" || t.group === g).map((t) => t.key));
      syncFilterChecks();
      refreshAll();
    }));
    $("#air-var").innerHTML = Object.entries(AIR).map(([k, a]) => `<option value="${k}">${a.label}</option>`).join("");
    $("#air-var").value = state.airVar;
  }
  function buildRail() {
    const btn = (attrs, inner, title) => `<button class="rail-btn" ${attrs} title="${title}" aria-label="${title}">${inner}</button>`;
    const layers = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';
    const all = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>';
    $("#rail").innerHTML =
      `<div class="rail-tools">${btn('data-rail="heat"', layers, "Heat map on/off")}${btn('data-rail="all"', all, "Show all energy types")}</div>` +
      GROUPS.map((g) => `<div class="rail-group" role="group" aria-label="${g.label}">${TYPES.filter((t) => t.group === g.key)
        .map((t) => btn(`data-rail-type="${t.key}"`, typeIcon(t.key, 34), t.label)).join("")}</div>`).join("");
    $("#rail").addEventListener("click", (e) => {
      const b = e.target.closest(".rail-btn");
      if (!b) return;
      if (b.dataset.railType) {
        const k = b.dataset.railType;
        state.types.has(k) ? state.types.delete(k) : state.types.add(k);
      } else if (b.dataset.rail === "all") {
        state.types = new Set(TYPES.map((t) => t.key));
      } else if (b.dataset.rail === "heat") {
        state.heatOn = !state.heatOn;
      }
      syncFilterChecks();
      refreshAll();
    });
  }
  function syncHeatBar() {
    $("#heat-btn").setAttribute("aria-pressed", state.heatOn);
    $("#heat-state").textContent = state.heatOn ? "On" : "Off";
    $("#heatbar").classList.toggle("on", state.heatOn);
    $$("[data-heat-mode]").forEach((b) => b.setAttribute("aria-checked", b.dataset.heatMode === state.heatMode));
    const cur = $(`[data-heat-mode="${state.heatMode}"] b`);
    $("#heat-mode-label").textContent = cur ? cur.textContent : "";
  }
  function syncFilterChecks() {
    $$("#rail [data-rail-type]").forEach((b) => b.setAttribute("aria-pressed", state.types.has(b.dataset.railType)));
    const heatBtn = $('#rail [data-rail="heat"]');
    if (heatBtn) heatBtn.setAttribute("aria-pressed", state.heatOn);
    syncHeatBar();
    $$("#type-filters [data-type]").forEach((c) => (c.checked = state.types.has(c.dataset.type)));
    $$("#type-filters [data-grp]").forEach((c) => {
      const ts = TYPES.filter((t) => t.group === c.dataset.grp);
      const on = ts.filter((t) => state.types.has(t.key)).length;
      c.checked = on === ts.length;
      c.indeterminate = on > 0 && on < ts.length;
    });
  }

  // ------------------------------------------------------------------ explore: in-view stats & search
  function refreshViewStats() {
    if (state.view !== "explore") return;
    const b = ex.getBounds();
    const vis = plants.filter((p) => plantVisible(p) && b.contains([p.lat, p.lon]));
    const op = vis.filter((p) => p.status !== "closed");
    const byGroup = {};
    op.forEach((p) => (byGroup[TYPE_BY_KEY[p.type].group] = (byGroup[TYPE_BY_KEY[p.type].group] || 0) + p.mw));
    const total = Object.values(byGroup).reduce((a, c) => a + c, 0);
    const top = op.slice().sort((a, c) => c.mw - a.mw).slice(0, 6);
    const c = ex.getCenter();
    const { hex } = nearestHex(c.lat, c.lng);
    const r = state.data.regional && state.data.regional.regions[hex.region];
    $("#view-stats").innerHTML = `
      <div class="grp"><span>${fmt(vis.length)} sites shown${vis.length - op.length ? ` (${vis.length - op.length} closed)` : ""}</span><b>${fmtMW(total)}</b></div>
      ${GROUPS.filter((g) => byGroup[g.key]).map((g) => `<div class="grp"><span>${g.label}</span><b>${fmtMW(byGroup[g.key])} · ${fmt((byGroup[g.key] / total) * 100)}%</b></div>`).join("")}
      <div class="grp" style="margin-top:6px"><span>Map centre: ${REGIONS[hex.region]}</span><b>${r ? `${fmt(mixGreenShare(r.mix, false) * 100)}% green · ${r.intensity} g` : ""}</b></div>
      ${top.length ? `<div class="muted" style="margin-top:8px">Largest in view</div><ol>${top.map((p) => `<li data-plant="${p.id}">${typeIcon(p.type, 18)} ${esc(p.name)} <span class="muted">${fmtMW(p.mw)}</span></li>`).join("")}</ol>` : ""}`;
  }
  $("#view-stats").addEventListener("click", (e) => {
    const li = e.target.closest("[data-plant]");
    if (li) flyToPlant(plants[+li.dataset.plant]);
  });
  ex.on("moveend", refreshViewStats);

  function flyToPlant(p) {
    setView("explore");
    if (!plantVisible(p)) {
      state.types.add(p.type);
      if (p.status === "closed") { state.showClosed = true; $("#show-closed").checked = true; }
      if (p.mw < state.minMW) { state.minMW = 0; $("#min-mw").value = 0; $("#min-mw-out").textContent = "0 MW"; }
      syncFilterChecks();
      refreshAll();
    }
    $("#lyr-plants").checked || ($("#lyr-plants").checked = true, refreshPlants());
    ex.flyTo([p.lat, p.lon], Math.max(ex.getZoom(), 13), { duration: 1.2 });
    ex.once("moveend", () => markerFor(p).openPopup());
  }

  // ------------------------------------------------------------------ live panel
  function renderPanel() {
    const { mix, intensity, regional, elexon, history } = state.data;

    if (mix) {
      const m = mix.mix;
      const ren = (m.wind || 0) + (m.solar || 0) + (m.hydro || 0) + (m.biomass || 0);
      $("#green-pct").textContent = fmt(ren);
      $("#peek-green").textContent = fmt(ren);
      const fossil = (m.gas || 0) + (m.coal || 0) + (m.oil || 0);
      $("#hero-sub").innerHTML = `Low-carbon including nuclear: <b>${fmt(ren + (m.nuclear || 0))}%</b> · Fossil: <b>${fmt(fossil)}%</b>`;
      // fixed order (renewables, nuclear, fossil, other) so colours never shuffle between updates
      const order = ["wind", "solar", "hydro", "biomass", "nuclear", "gas", "coal", "oil", "imports", "other"];
      charts.donut($("#mix-donut"), {
        title: "GB generation mix now",
        slices: order.filter((f) => m[f] != null).map((f) => ({
          key: f, label: CI_FUELS[f].label, color: CI_FUELS[f].color, value: m[f],
          icon: { wind: "wind_onshore", solar: "solar", hydro: "hydro", biomass: "biomass", nuclear: "nuclear", gas: "gas", coal: "coal", oil: "oil" }[f] &&
            typeIcon({ wind: "wind_onshore", solar: "solar", hydro: "hydro", biomass: "biomass", nuclear: "nuclear", gas: "gas", coal: "coal", oil: "oil" }[f], 20),
        })),
        center: { value: fmt(ren) + "%", label: "renewable" },
      });
      const t0 = new Date(mix.from);
      $("#mix-time").textContent = isNaN(t0) ? "" : "· " + t0.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    } else {
      $("#mix-donut").innerHTML = '<p class="muted">Live mix unavailable right now.</p>';
    }

    if (intensity) {
      const v = intensity.actual ?? intensity.forecast;
      $("#ci-value").textContent = fmt(v);
      $("#peek-ci").textContent = fmt(v);
      $("#ci-index").innerHTML = `<span class="badge" style="background:${ciScale(v)};color:${v > 180 ? "#fff" : "#1c1f1d"}">${esc(intensity.index)}</span> ${intensity.actual == null ? "forecast" : "measured"}`;
    }

    // live MW by fuel (Elexon)
    if (elexon) {
      const mw = elexon.latest.mw;
      const rows = [];
      for (const [code, f] of Object.entries(ELEXON_FUELS)) if (mw[code] > 0) rows.push({ label: f.label, color: f.color, mw: mw[code] });
      const imports = Object.entries(mw).filter(([k]) => k.startsWith("INT")).reduce((a, [, v]) => a + v, 0);
      if (imports > 0) rows.push({ label: "Imports (net)", color: "#64748b", mw: imports });
      rows.sort((a, b) => b.mw - a.mw);
      const max = Math.max(...rows.map((r) => r.mw));
      const total = rows.reduce((a, r) => a + r.mw, 0);
      $("#mw-time").textContent = "· " + elexon.latest.time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      $("#mw-list").innerHTML = rows.map((r) => `<div class="mw-row"><span>${r.label}</span><div class="bar"><span style="width:${(r.mw / max) * 100}%;background:${r.color}"></span></div><span class="v">${fmt(r.mw)} MW</span></div>`).join("") +
        `<div class="mw-total">Total <b>${fmt(total / 1000, 1)} GW</b>, i.e. about <b>${fmt(total / 1000, 1)} million kWh</b> every hour. Transmission-metered only, so most solar and small wind are not included.</div>`;

      // 24h stacked area by fuel
      const order = [
        ["Nuclear", "#facc15", ["NUCLEAR"]], ["Wind", "#16a34a", ["WIND"]], ["Biomass", "#65a30d", ["BIOMASS"]],
        ["Hydro & pumped", "#2563eb", ["NPSHYD", "PS"]], ["Gas", "#dc2626", ["CCGT", "OCGT"]], ["Coal", "#111111", ["COAL"]],
        ["Oil & other", "#9ca3af", ["OIL", "OTHER"]], ["Imports", "#64748b", Object.keys(elexon.series).filter((k) => k.startsWith("INT"))],
      ];
      const ref = elexon.series.WIND || Object.values(elexon.series)[0];
      // half-hourly samples keep the chart light
      const times = ref.filter((d, i) => i % 6 === 0 || i === ref.length - 1).map((d) => d.t);
      const lookup = {};
      for (const [k, s] of Object.entries(elexon.series)) lookup[k] = new Map(s.map((d) => [+d.t, d.mw]));
      const series = order.map(([label, color, codes]) => ({
        label, color, values: times.map((t) => codes.reduce((a, c) => a + Math.max(0, (lookup[c] && lookup[c].get(+t)) || 0), 0)),
      })).filter((s) => s.values.some((v) => v > 0));
      charts.stackedArea($("#gen-chart"), { title: "Transmission-metered generation (MW)", times, series, unit: "MW" });
    } else {
      $("#mw-list").innerHTML = '<p class="muted">Elexon live output unavailable right now.</p>';
      $("#gen-chart").innerHTML = "";
    }

    if (history && history.length) {
      charts.line($("#ci-chart"), { title: "Carbon intensity (gCO₂/kWh)", points: history, unit: "g/kWh", color: "#8a2c12", colorFor: ciScale });
    }

    // regions ranking
    if (regional) {
      const list = Object.entries(regional.regions).map(([id, r]) => ({ id: +id, name: REGIONS[id], green: mixGreenShare(r.mix, false), ...r }));
      list.sort((a, b) => (state.regionSort === "green" ? b.green - a.green : a.intensity - b.intensity));
      const maxI = Math.max(...list.map((r) => r.intensity), 1);
      $("#region-list").innerHTML = list.map((r, i) => {
        const val = state.regionSort === "green" ? r.green : r.intensity / maxI;
        const color = state.regionSort === "green" ? greenScale(r.green) : ciScale(r.intensity);
        const txt = state.regionSort === "green" ? fmt(r.green * 100) + "%" : r.intensity + " g";
        return `<li data-region="${r.id}" title="${r.name}: ${fmt(r.green * 100)}% green vs fossil, ${r.intensity} g/kWh"><span class="n">${i + 1}</span>${r.name}<div class="bar"><span style="width:${val * 100}%;background:${color}"></span></div><span class="v">${txt}</span></li>`;
      }).join("");
    } else {
      $("#region-list").innerHTML = '<li class="muted">Regional data unavailable</li>';
    }

    renderInsights();
  }

  function renderInsights() {
    const { mix, intensity, regional, elexon, history } = state.data;
    const out = [];
    if (mix) {
      const m = mix.mix;
      const top = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
      out.push(`<b>${CI_FUELS[top[0]].label}</b> is the biggest source right now, at ${fmt(top[1], 1)}% of generation.`);
      const ren = (m.wind || 0) + (m.solar || 0) + (m.hydro || 0) + (m.biomass || 0);
      const fossil = (m.gas || 0) + (m.coal || 0) + (m.oil || 0);
      out.push(ren > fossil
        ? `Renewables are out-producing fossil fuels by <b>${fmt(ren / Math.max(fossil, 0.1), 1)}×</b> (${fmt(ren)}% vs ${fmt(fossil)}%).`
        : `Fossil fuels are supplying more than renewables (${fmt(fossil)}% vs ${fmt(ren)}%) — gas is at ${fmt(m.gas, 1)}%.`);
      if (!m.coal) out.push("Coal is at <b>0%</b>: Great Britain's last coal power station, Ratcliffe-on-Soar, closed on 30 September 2024.");
      if (m.solar > 5) out.push(`Solar is providing ${fmt(m.solar, 1)}% — most of it from rooftops and small farms that don't appear in live MW figures.`);
    }
    if (intensity && history && history.length > 4) {
      const v = intensity.actual ?? intensity.forecast;
      const avg = history.reduce((a, p) => a + p.v, 0) / history.length;
      const min = history.reduce((a, p) => (p.v < a.v ? p : a));
      const diff = ((v - avg) / avg) * 100;
      out.push(`Carbon intensity is <b>${fmt(Math.abs(diff))}% ${diff < 0 ? "below" : "above"}</b> its 24-hour average of ${fmt(avg)} g/kWh. The cleanest point was ${fmt(min.v)} g at ${min.t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`);
    }
    if (regional) {
      const list = Object.entries(regional.regions).map(([id, r]) => ({ name: REGIONS[id], g: mixGreenShare(r.mix, false), i: r.intensity }));
      const best = list.reduce((a, b) => (b.i < a.i ? b : a));
      const worst = list.reduce((a, b) => (b.i > a.i ? b : a));
      out.push(`Cleanest region: <b>${best.name}</b> (${best.i} g/kWh). Highest carbon: <b>${worst.name}</b> (${worst.i} g/kWh) — ${worst.i > 0 ? fmt(worst.i / Math.max(best.i, 1), 0) + "× more CO₂ per kWh" : ""}.`);
    }
    if (elexon) {
      const g = elexon.gwh24;
      const wind = g.WIND || 0, gas = (g.CCGT || 0) + (g.OCGT || 0), nuc = g.NUCLEAR || 0;
      out.push(`In the last 24h, metered wind produced <b>${fmt(wind)} GWh</b>, gas ${fmt(gas)} GWh and nuclear ${fmt(nuc)} GWh. That wind alone is enough for about ${fmt((wind * 1e6) / 2700 / 1000)}k homes for a whole year (at 2,700 kWh each).`);
      const imp = Object.entries(elexon.latest.mw).filter(([k]) => k.startsWith("INT")).reduce((a, [, v]) => a + v, 0);
      if (imp) out.push(`Interconnectors are ${imp > 0 ? "importing" : "exporting"} <b>${fmt(Math.abs(imp))} MW</b> ${imp > 0 ? "into" : "out of"} GB right now.`);
    }
    const op = plants.filter((p) => p.status !== "closed");
    const capG = op.filter((p) => TYPE_BY_KEY[p.type].group === "renewable").reduce((a, p) => a + p.mw, 0);
    const capF = op.filter((p) => isFossil(p.type)).reduce((a, p) => a + p.mw, 0);
    out.push(`On the map: ${fmt(op.length)} operating sites, ${fmtMW(capG)} renewable vs ${fmtMW(capF)} fossil capacity (from the plant database, which is incomplete for small solar).`);
    $("#insights").innerHTML = out.map((s) => `<li>${s}</li>`).join("");
  }

  // ------------------------------------------------------------------ loading
  async function loadLive() {
    $("#status").textContent = "Updating live data…";
    $("#status").classList.remove("warn");
    const [intensity, history, mix, regional, elexon] = await Promise.all([
      live.nationalIntensity(), live.intensityHistory(), live.nationalMix(), live.regional(), live.elexonFuel(),
    ]);
    Object.assign(state.data, { intensity, history, mix, regional, elexon });
    const missing = [];
    if (!mix || !regional) missing.push("Carbon Intensity");
    if (!elexon) missing.push("Elexon");
    // without live regional data, fall back to installed capacity so the heat map still means something
    if (!regional && state.heatMode !== "capacity_green" && state.heatMode !== "air") {
      state.heatMode = "capacity_green";
      syncHeatBar();
    }
    const when = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    $("#status").textContent = missing.length ? `Live data partly unavailable (${missing.join(", ")}) · ${when}` : `Live · updated ${when}`;
    $("#status").classList.toggle("warn", missing.length > 0);
    refreshAll();
  }

  let airLoading = null;
  function ensureAir() {
    if (state.data.air || airLoading) return;
    // sample points on a ~50 km grid over land
    const seen = new Set(), pts = [];
    for (const h of hexes) {
      if (!h.land) continue;
      const k = Math.round(h.lat / 0.45) + ":" + Math.round(h.lon / 0.75);
      if (seen.has(k)) continue;
      seen.add(k);
      pts.push([h.lat, h.lon]);
    }
    airLoading = live.airQuality(pts).then((air) => {
      airLoading = null;
      state.data.air = air;
      if (!air) {
        $("#status").textContent += " · air quality unavailable";
        $("#status").classList.add("warn");
      }
      refreshAll();
    });
  }

  // ------------------------------------------------------------------ refresh / views
  let refreshQueued = false;
  function refreshAll() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      if (state.heatMode === "air" || $("#lyr-air").checked) ensureAir();
      $("#air-var").hidden = !(state.heatOn && state.heatMode === "air") && !(state.view === "explore" && $("#lyr-air").checked);
      (state.view === "overview" ? ovHex : exHex).update();
      if (state.view === "overview") refreshOverviewPlants();
      refreshRegionLabels();
      if (state.view === "explore") { refreshPlants(); refreshViewStats(); }
      refreshAirLayer();
      refreshLegend();
      renderPanel();
    });
  }

  let exFitted = false; // the explore map can only size itself once it is visible
  function setView(v) {
    if (state.view === v) return;
    state.view = v;
    document.body.dataset.view = v;
    setSheet(false);
    $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === v));
    history.replaceState(null, "", "#" + v);
    // the container is visible now (layout is forced by invalidateSize), so size the map synchronously
    (v === "overview" ? ov : ex).invalidateSize({ pan: false });
    if (v === "overview") fitOverview();
    else if (!exFitted) { exFitted = true; ex.fitBounds(UK_BOUNDS, { animate: false, ...mapPad(10) }); }
    refreshAll();
  }

  // ------------------------------------------------------------------ wire up controls
  buildFilters();
  buildRail();
  syncFilterChecks();
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  // central heat map toolbar: the main button toggles; picking a type also switches the heat map on
  $("#heat-btn").addEventListener("click", () => { state.heatOn = !state.heatOn; syncFilterChecks(); refreshAll(); });
  const heatMenu = $("#heat-menu"), heatMore = $("#heat-more");
  function setHeatMenu(open) {
    heatMenu.hidden = !open;
    heatMore.setAttribute("aria-expanded", open);
    if (open) (heatMenu.querySelector('[aria-checked="true"]') || heatMenu.querySelector("button")).focus();
  }
  heatMore.addEventListener("click", (e) => { e.stopPropagation(); setHeatMenu(heatMenu.hidden); });
  $$("[data-heat-mode]").forEach((b) => b.addEventListener("click", () => {
    state.heatOn = true; // picking a type always shows it
    state.heatMode = b.dataset.heatMode;
    setHeatMenu(false);
    syncFilterChecks();
    refreshAll();
  }));
  document.addEventListener("click", (e) => { if (!heatMenu.hidden && !e.target.closest("#heat-menu")) setHeatMenu(false); });
  document.addEventListener("keydown", (e) => {
    if (heatMenu.hidden) return;
    if (e.key === "Escape") { setHeatMenu(false); heatMore.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = $$("#heat-menu button"), i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  $("#air-var").addEventListener("change", (e) => { state.airVar = e.target.value; refreshAll(); });
  $("#heat-opacity").addEventListener("input", (e) => { state.opacity = +e.target.value; refreshAll(); });
  $("#nuclear-green").addEventListener("change", (e) => { state.nuclearGreen = e.target.checked; refreshAll(); });
  $("#min-mw").addEventListener("input", (e) => {
    state.minMW = MIN_MW_STEPS[+e.target.value];
    $("#min-mw-out").textContent = fmtMW(state.minMW) + (state.minMW ? "+" : "");
    refreshAll();
  });
  $("#show-closed").addEventListener("change", (e) => { state.showClosed = e.target.checked; refreshAll(); });
  $("#lyr-plants").addEventListener("change", refreshAll);
  $("#lyr-regions").addEventListener("change", (e) => (e.target.checked ? regionLabelLayer.addTo(ex) : regionLabelLayer.remove()));
  $("#lyr-air").addEventListener("change", (e) => { e.target.checked ? airLayer.addTo(ex) : airLayer.remove(); refreshAll(); });
  $("#basemap").addEventListener("change", (e) => { basemap.remove(); basemap = BASEMAPS[e.target.value].addTo(ex); });
  $$(".seg button").forEach((b) => b.addEventListener("click", () => {
    state.regionSort = b.dataset.sort;
    $$(".seg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderPanel();
  }));
  $("#region-list").addEventListener("click", (e) => {
    const li = e.target.closest("[data-region]");
    if (!li) return;
    const id = +li.dataset.region;
    const map = state.view === "overview" ? ov : ex;
    if (state.view === "explore") ex.fitBounds(regionInfo[id].bounds, mapPad(20));
    openRegionPopup(map, id, [regionInfo[id].lat, regionInfo[id].lon]);
  });
  $("#ov-reset").addEventListener("click", () => fitOverview(true));

  // ---- overview: trying to zoom past the limit suggests Explore for a closer look
  const zoomTip = $("#zoom-tip");
  let tipHideT = null, tipQuietUntil = 0, pinchStart = 0;
  const ovAtMax = () => ov.getZoom() >= ov.getMaxZoom() - 0.02;
  function showZoomTip() {
    if (state.view !== "overview" || Date.now() < tipQuietUntil || !zoomTip.hidden) return;
    zoomTip.hidden = false;
    clearTimeout(tipHideT);
    tipHideT = setTimeout(hideZoomTip, 7000);
  }
  function hideZoomTip() {
    if (zoomTip.hidden) return;
    zoomTip.hidden = true;
    tipQuietUntil = Date.now() + 20000; // don't nag: stay quiet for a bit after it goes
  }
  const ovEl = $("#map-overview");
  ovEl.addEventListener("wheel", (e) => { if (e.deltaY < 0 && ovAtMax()) showZoomTip(); }, { passive: true });
  ovEl.addEventListener("dblclick", () => { if (ovAtMax()) showZoomTip(); });
  ovEl.addEventListener("keydown", (e) => { if ((e.key === "+" || e.key === "=") && ovAtMax()) showZoomTip(); });
  const touchGap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  ovEl.addEventListener("touchstart", (e) => { if (e.touches.length === 2) pinchStart = touchGap(e.touches); }, { passive: true });
  ovEl.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && pinchStart && touchGap(e.touches) > pinchStart * 1.15 && ovAtMax()) showZoomTip();
  }, { passive: true });
  $("#zoom-tip-close").addEventListener("click", hideZoomTip);
  $("#zoom-tip-go").addEventListener("click", () => {
    // open Explore over the same spot, a step closer than the overview allows
    const c = ov.getCenter(), z = Math.round(ov.getZoom()) + 1;
    hideZoomTip();
    setView("explore");
    ex.setView(c, z, { animate: false });
  });
  $("#refresh").addEventListener("click", () => {
    const btn = $("#refresh");
    if (btn.classList.contains("spinning")) return;
    btn.classList.add("spinning");
    state.data.air = null;
    Promise.resolve(loadLive()).finally(() => setTimeout(() => btn.classList.remove("spinning"), 300));
  });
  // replay the panel's "settle in" animation each time it opens
  function playEnter(el) {
    el.classList.remove("enter");
    void el.offsetWidth;
    el.classList.add("enter");
    clearTimeout(el._enterT);
    el._enterT = setTimeout(() => el.classList.remove("enter"), 900);
  }
  // panel toggles: on wide screens they hide/show the floating panels; on phones they open drawers
  function togglePanel(which) {
    const b = document.body.classList;
    const other = which === "sidebar" ? "panel" : "sidebar";
    if (window.matchMedia("(max-width: 900px)").matches) {
      if (b.toggle("show-" + which)) playEnter($("#" + which));
      b.remove("show-" + other);
    } else {
      // desktop: the filters tuck into an icon rail, the insights panel tucks away completely
      const nowOpen = !b.toggle(which === "sidebar" ? "rail-sidebar" : "hide-panel");
      if (which === "sidebar") $("#sidebar").scrollTop = 0;
      if (nowOpen) playEnter($(which === "sidebar" ? "#sidebar" : "#panel"));
    }
    syncToggles();
    setTimeout(() => {
      ov.invalidateSize();
      ex.invalidateSize();
      if (state.view === "overview") fitOverview();
      if (which === "panel") renderPanel(); // charts re-measure their width when shown
    }, 320);
  }
  function syncToggles() {
    const b = document.body.classList;
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    const open = { sidebar: !b.contains("rail-sidebar"), panel: !b.contains("hide-panel") };
    for (const w of ["sidebar", "panel"]) {
      $("#toggle-" + w).setAttribute("aria-pressed", narrow ? b.contains("show-" + w) : open[w]);
      const h = $("#handle-" + w);
      h.setAttribute("aria-expanded", open[w]);
      h.title = (open[w] ? "Tuck " : "Show ") + (w === "sidebar" ? "the filters" : "the overview") + (open[w] ? " away" : "");
    }
  }
  $("#toggle-sidebar").addEventListener("click", () => togglePanel("sidebar"));
  $("#toggle-panel").addEventListener("click", () => togglePanel("panel"));
  $("#handle-sidebar").addEventListener("click", () => togglePanel("sidebar"));

  // ---- phones: bottom sheet for the overview panel, drawer for filters, legend on demand
  function setSheet(open) {
    const was = document.body.classList.contains("sheet-open");
    document.body.classList.toggle("sheet-open", open);
    if (open && !was) playEnter($("#panel"));
    $("#peek-summary").setAttribute("aria-expanded", open);
    if (!open) $("#panel").scrollTop = 0;
    else setTimeout(renderPanel, 320); // charts measure their width once visible
  }
  $("#peek-summary").addEventListener("click", () => setSheet(!document.body.classList.contains("sheet-open")));
  let dragY = null;
  $("#sheet-peek").addEventListener("touchstart", (e) => { dragY = e.touches[0].clientY; }, { passive: true });
  $("#sheet-peek").addEventListener("touchend", (e) => {
    if (dragY == null) return;
    const dy = e.changedTouches[0].clientY - dragY;
    dragY = null;
    if (dy < -30) setSheet(true);
    else if (dy > 30) setSheet(false);
  });
  const closeDrawer = () => { document.body.classList.remove("show-sidebar"); syncToggles(); };
  $("#drawer-close").addEventListener("click", closeDrawer);
  $("#scrim").addEventListener("click", closeDrawer);
  $("#legend-btn").addEventListener("click", () => {
    const on = document.body.classList.toggle("show-legend");
    $("#legend-btn").setAttribute("aria-pressed", on);
  });
  // the map leaves room for exactly the sheet's visible strip
  const measurePeek = () => document.documentElement.style.setProperty("--peek-h", ($("#sheet-peek").offsetHeight || 78) + "px");
  measurePeek();
  window.addEventListener("resize", measurePeek);
  // tapping the map tucks the sheet back down
  ov.on("click", () => setSheet(false));
  ex.on("click", () => setSheet(false));
  $("#handle-panel").addEventListener("click", () => togglePanel("panel"));
  // range sliders show their filled portion
  const paintRange = (r) => r.style.setProperty("--fill", ((r.value - r.min) / (r.max - r.min)) * 100 + "%");
  $$('input[type="range"]').forEach((r) => { paintRange(r); r.addEventListener("input", () => paintRange(r)); });
  syncToggles();
  window.addEventListener("resize", () => { ov.invalidateSize(); if (state.view === "overview") fitOverview(); ex.invalidateSize(); syncToggles(); });

  if (location.hash === "#explore") setView("explore");
  refreshAll();
  loadLive();
  setInterval(loadLive, 5 * 60 * 1000);
  setInterval(() => { if (state.data.air) { state.data.air = null; refreshAll(); } }, 30 * 60 * 1000);
  // shared with js/search.js (and handy for debugging in the console)
  window.UKE.app = { state, plants, hexes, setView, flyToPlant, ex, ov, popupOpts, nearestHex, fmt, fmtMW, esc, togglePanel, setSheet };
})();
