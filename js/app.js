/* UK Data Centre Map - main application. */
(function () {
  const { TYPES, TYPE_BY_KEY, GROUPS, STATUSES, TYPE_DEFAULTS, COOLING, SCENARIOS, REF, REGIONS, live, charts, typeIcon } = window.UKE;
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

  // ------------------------------------------------------------------ data centres
  const sites = window.UKE_DCS.map(([name, operator, type, mw, lat, lon, status, town, cooling, pue, basis, note], id) => {
    const d = { id, name, operator, type, mw, lat, lon, status, town, cooling, pue, basis, note, x: lon * KX, y: lat * KY };
    d.region = nearestHex(lat, lon).hex.region;
    return d;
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
  const MIN_MW_STEPS = [0, 5, 10, 25, 50, 100, 250];
  const LOAD_STEPS = [null, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
  const state = {
    view: "overview",
    types: new Set(TYPES.map((t) => t.key)),
    minMW: 0,
    showPipeline: false, // include sites under construction and planned
    heatOn: false,
    heatMode: "energy",
    sizeBy: "energy",
    scenario: "typical",
    load: null, // null = each facility type's default
    opacity: 0.75,
    regionSort: "energy",
    data: {},
  };
  const guideOpen = new Set(); // "Types of data centre" cards the viewer has opened
  const siteVisible = (d) => state.types.has(d.type) && d.mw >= state.minMW && (state.showPipeline || d.status === "operating");

  // ------------------------------------------------------------------ estimates
  /** Estimated yearly electricity and water for one site, under the current assumptions. */
  function estimate(d) {
    const def = TYPE_DEFAULTS[d.type];
    const load = state.load ?? def.load;
    const pue = d.pue ?? def.pue;
    const cooling = state.scenario === "evaporative" ? "evaporative" : state.scenario === "dry" ? "air" : d.cooling || def.cooling;
    const itMWh = d.mw * load * 8760;
    const mwh = itMWh * pue;
    const litres = itMWh * 1000 * COOLING[cooling].wue;
    return { load, pue, cooling, itMWh, mwh, litres, homesE: (mwh * 1000) / REF.homeKWh, homesW: litres / REF.homeLitres, co2t: (mwh * REF.gridG) / 1000 };
  }
  let EST = [];
  const recompute = () => { EST = sites.map(estimate); };
  recompute();
  const est = (d) => EST[d.id];
  const sum = (list, k) => list.reduce((a, d) => a + est(d)[k], 0);

  // formatting
  const fmtEnergy = (mwh) => (mwh >= 1e6 ? fmt(mwh / 1e6, 2) + " TWh" : mwh >= 1000 ? fmt(mwh / 1000, mwh < 1e4 ? 1 : 0) + " GWh" : fmt(mwh) + " MWh");
  const fmtWater = (l) => (l >= 1e9 ? fmt(l / 1e9, 2) + " billion L" : l >= 1e6 ? fmt(l / 1e6, l < 1e7 ? 1 : 0) + " million L" : fmt(l) + " L");
  const fmtBig = (n) => (n >= 1e6 ? fmt(n / 1e6, 1) + " million" : n >= 1e4 ? fmt(Math.round(n / 1000)) + ",000" : fmt(n));
  const metric = (k) => (k === "water" ? "litres" : "mwh");
  const fmtMetric = (k, v) => (k === "water" ? fmtWater(v) : fmtEnergy(v));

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
  // sequential scales, 0..1 of the current maximum
  const energyScale = ramp([[0, "#fff4dc"], [0.25, "#fdc56f"], [0.5, "#f08a24"], [0.75, "#c2410c"], [1, "#6b1d05"]]);
  const waterScale = ramp([[0, "#e9f5fb"], [0.25, "#9fd3ec"], [0.5, "#3f9bd1"], [0.75, "#1b5fa3"], [1, "#0b2f63"]]);
  const ciScale = ramp([[0, "#fbeee6"], [100, "#f0b48f"], [200, "#c9603a"], [300, "#8a2c12"], [400, "#4a1406"]]);
  const NO_DATA = "#c9ccc9";

  // ------------------------------------------------------------------ heat values
  /** Gaussian kernel (sigma 14 km) of each visible site's estimate onto the hex grid */
  function siteField(k) {
    const sigma = 22, cut2 = (3 * sigma) ** 2, kk = -1 / (2 * sigma * sigma);
    const vis = sites.filter(siteVisible);
    return hexes.map((h) => {
      let v = 0;
      for (const d of vis) {
        const d2 = (d.x - h.x) ** 2 + (d.y - h.y) ** 2;
        if (d2 > cut2) continue;
        v += est(d)[k] * Math.exp(d2 * kk);
      }
      return v;
    });
  }
  function regionTotals() {
    const t = {};
    for (const id of Object.keys(REGIONS)) t[id] = { mwh: 0, litres: 0, mw: 0, n: 0 };
    sites.filter(siteVisible).forEach((d) => {
      const r = t[d.region]; const e = est(d);
      r.mwh += e.mwh; r.litres += e.litres; r.mw += d.mw; r.n++;
    });
    return t;
  }

  /** -> [{fill, alpha, text}] per hex for the current heat mode */
  function heatStyles() {
    switch (state.heatMode) {
      case "intensity": {
        const reg = state.data.regional && state.data.regional.regions;
        return hexes.map((h) => {
          const r = reg && reg[h.region];
          return { fill: r ? ciScale(r.intensity) : NO_DATA, alpha: r ? 1 : 0.35,
            text: r ? `${REGIONS[h.region]}: <b>${r.intensity} g/kWh</b> (${r.index})` : `${REGIONS[h.region]}: no live regional data` };
        });
      }
      case "region": {
        const t = regionTotals();
        const max = Math.max(...Object.values(t).map((r) => r.mwh), 1);
        return hexes.map((h) => {
          const r = t[h.region];
          return { fill: r.mwh ? energyScale(Math.sqrt(r.mwh / max)) : "#f3f1ea", alpha: r.mwh ? 1 : 0.5,
            text: `${REGIONS[h.region]}: <b>${fmtEnergy(r.mwh)}</b> a year from ${r.n} site${r.n === 1 ? "" : "s"}<br>${fmtWater(r.litres)} of water` };
        });
      }
      case "water":
      case "energy":
      default: {
        const k = state.heatMode === "water" ? "litres" : "mwh";
        const field = siteField(k);
        const max = Math.max(...field, 1);
        const scale = k === "litres" ? waterScale : energyScale;
        return field.map((v) => {
          // log scale so smaller clusters still show next to London
          const s = v > max * 1e-3 ? Math.log10(v / (max * 1e-3)) / 3 : 0;
          return { fill: scale(s), alpha: s > 0 ? Math.min(1, 0.35 + s * 0.8) : 0,
            text: s > 0 ? `Nearby data centres: about <b>${fmtMetric(state.heatMode, v)}</b> a year (distance-weighted)` : "No data centres nearby" };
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
    ov.setMaxZoom(z + 3);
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

  // ------------------------------------------------------------------ data-centre markers
  const markers = new Map();
  const sizeVal = (d) => (state.sizeBy === "water" ? est(d).litres / 2e5 : est(d).mwh / 1000); // ~same scale: GWh vs 0.2 ML
  const siteRadius = (d, z) => Math.max(4, Math.min(56, (3 + Math.sqrt(sizeVal(d)) * 0.9) * Math.pow(1.22, z - 6)));
  const ringStyle = (d, t) => {
    const built = d.status === "operating";
    return { fillColor: t.color, fillOpacity: built ? 0.85 : 0.22, color: built ? "#ffffff" : t.color, weight: built ? 1.2 : 2, dashArray: built ? null : "4 3" };
  };
  const statusTag = (d) => (d.status === "operating" ? "" : ` · <span class="closed">${STATUSES[d.status].label}</span>`);
  const tip = (d) => `${typeIcon(d.type, 16)} <b>${esc(d.name)}</b><br>${fmtMW(d.mw)} IT${statusTag(d)}<br>≈ ${fmtEnergy(est(d).mwh)} · ${fmtWater(est(d).litres)} a year`;
  function markerFor(d) {
    let m = markers.get(d.id);
    if (m) return m;
    const t = TYPE_BY_KEY[d.type];
    m = L.circleMarker([d.lat, d.lon], { renderer: plantRenderer, radius: siteRadius(d, ex.getZoom()), bubblingMouseEvents: false, ...ringStyle(d, t) });
    m.bindTooltip(() => tip(d), { direction: "top", offset: [0, -4] });
    m.bindPopup(() => sitePopup(d), popupOpts());
    m._site = d;
    markers.set(d.id, m);
    return m;
  }
  const ovPlantRenderer = L.canvas({ pane: "ovplants", padding: 0.2, tolerance: 2 });
  const ovPlantLayer = L.layerGroup().addTo(ov);
  const ovMarkers = new Map();
  const ovRadius = (d) => Math.max(3.5, Math.min(26, 2.2 + Math.sqrt(sizeVal(d)) * 0.62));
  function ovMarkerFor(d) {
    let m = ovMarkers.get(d.id);
    if (m) return m;
    const t = TYPE_BY_KEY[d.type];
    m = L.circleMarker([d.lat, d.lon], { renderer: ovPlantRenderer, radius: ovRadius(d), bubblingMouseEvents: false, ...ringStyle(d, t) });
    m.bindTooltip(() => tip(d), { direction: "top", offset: [0, -3] });
    m.bindPopup(() => sitePopup(d), popupOpts());
    ovMarkers.set(d.id, m);
    return m;
  }
  const bySize = (a, b) => sizeVal(b) - sizeVal(a); // big first so small ones draw on top and stay clickable
  function refreshOverviewSites() {
    ovPlantLayer.clearLayers();
    sites.filter(siteVisible).sort(bySize).forEach((d) => { const m = ovMarkerFor(d); m.setRadius(ovRadius(d)); ovPlantLayer.addLayer(m); });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fly-site]");
    if (!b) return;
    ov.closePopup();
    flyToSite(sites[+b.dataset.flySite]);
  });
  function refreshSites() {
    plantLayer.clearLayers();
    if (!$("#lyr-plants").checked) return;
    const z = ex.getZoom();
    sites.filter(siteVisible).sort(bySize).forEach((d) => { const m = markerFor(d); m.setRadius(siteRadius(d, z)); plantLayer.addLayer(m); });
  }
  ex.on("zoomend", () => {
    const z = ex.getZoom();
    plantLayer.eachLayer((m) => m.setRadius(siteRadius(m._site, z)));
  });

  function sitePopup(d, extra = "") {
    const t = TYPE_BY_KEY[d.type];
    const e = est(d);
    const reg = state.data.regional && state.data.regional.regions[d.region];
    const ci = reg ? reg.intensity : null;
    return `<div class="pop">
      <h3>${esc(d.name)}</h3>
      <div class="t">${typeIcon(d.type, 22)}${t.label}${statusTag(d)}</div>
      <div class="type-short">${t.short}</div>
      <table>
        <tr><td>Operator</td><td>${esc(d.operator)}</td></tr>
        <tr><td>IT capacity</td><td><b>${fmtMW(d.mw)}</b>${d.basis === "assumed" ? ' <span class="muted">(placeholder: not published)</span>' : ""}</td></tr>
        <tr><td>Electricity</td><td><b>≈ ${fmtEnergy(e.mwh)}</b> a year<br><span class="muted">as much as ${fmtBig(e.homesE)} homes</span></td></tr>
        <tr><td>Water</td><td><b>≈ ${fmtWater(e.litres)}</b> a year<br><span class="muted">${fmtBig(e.homesW)} homes' worth · ${fmt(e.litres / REF.poolLitres, 1)} Olympic pools</span></td></tr>
        <tr><td>Carbon</td><td>≈ ${fmt(e.co2t)} t CO₂ a year <span class="muted">(at ${REF.gridG} g/kWh)</span>${ci != null ? `<br><span class="muted">Local grid right now: ${ci} g/kWh</span>` : ""}</td></tr>
        <tr><td>Assumed</td><td class="muted">${fmt(e.load * 100)}% average load · PUE ${fmt(e.pue, 2)} · ${COOLING[e.cooling].label.toLowerCase()}${d.cooling || state.scenario !== "typical" ? "" : " (typical for this type)"}</td></tr>
        <tr><td>Where</td><td>${esc(d.town)} · ${REGIONS[d.region]} <span class="muted">(approximate position)</span></td></tr>
        <tr><td>Source</td><td class="muted">${d.basis === "assumed" ? "No published capacity, so the size is a placeholder." : "Capacity from published operator or press figures, rounded."} Electricity and water are estimated from the capacity: they are not measured.</td></tr>
      </table>
      ${d.note ? `<div class="note">${esc(d.note)}</div>` : ""}
      ${d.status !== "operating" ? '<div class="note">Not running yet: figures show what it would use once fully built and running.</div>' : ""}
      ${extra}
    </div>`;
  }

  // ------------------------------------------------------------------ region popups & labels
  function regionHtml(id) {
    const r = state.data.regional && state.data.regional.regions[id];
    const inRegion = sites.filter((d) => d.region === id && siteVisible(d)).sort((a, b) => est(b).mwh - est(a).mwh);
    const mwh = sum(inRegion, "mwh"), litres = sum(inRegion, "litres");
    return `<div class="pop"><h3>${REGIONS[id]}</h3>
      ${inRegion.length ? `<table>
        <tr><td>Data centres</td><td><b>${inRegion.length}</b> · ${fmtMW(inRegion.reduce((a, d) => a + d.mw, 0))} IT</td></tr>
        <tr><td>Electricity</td><td><b>≈ ${fmtEnergy(mwh)}</b> a year</td></tr>
        <tr><td>Water</td><td><b>≈ ${fmtWater(litres)}</b> a year</td></tr>
      </table>
      <ul class="pc-list">${inRegion.slice(0, 5).map((d) => `<li data-site="${d.id}">${typeIcon(d.type, 20)}<span>${esc(d.name)}</span><span class="muted">${fmtEnergy(est(d).mwh)}</span></li>`).join("")}</ul>`
      : '<p class="muted">No data centres in the map data for this region with the current filters.</p>'}
      ${r ? `<table><tr><td>Grid now</td><td>${r.intensity} gCO₂/kWh (${r.index})</td></tr></table>` : ""}
      </div>`;
  }
  function openRegionPopup(map, id, latlng) {
    L.popup(popupOpts()).setLatLng(latlng).setContent(regionHtml(id)).openOn(map);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-zoom-region]");
    if (b) {
      const id = +b.dataset.zoomRegion;
      ov.closePopup();
      setView("explore");
      ex.fitBounds(regionInfo[id].bounds, mapPad(20));
      return;
    }
    const li = e.target.closest(".pop [data-site]");
    if (li) { ov.closePopup(); ex.closePopup(); flyToSite(sites[+li.dataset.site]); }
  });
  ex.on("click", (e) => {
    if (!state.heatOn) return;
    const { hex, km } = nearestHex(e.latlng.lat, e.latlng.lng);
    if (km < HEX.r_km * 1.5) openRegionPopup(ex, hex.region, e.latlng);
  });

  function refreshRegionLabels() {
    const t = regionTotals();
    const reg = state.data.regional && state.data.regional.regions;
    ovLabels.clearLayers();
    regionLabelLayer.clearLayers();
    for (const [id, info] of Object.entries(regionInfo)) {
      const r = t[id];
      let val = "";
      if (state.heatOn && state.heatMode === "intensity") val = reg && reg[id] ? `${reg[id].intensity} g` : "";
      else if (state.heatOn && state.heatMode === "water") val = r.litres ? fmtWater(r.litres).replace(" million L", "M L").replace(" billion L", "bn L") : "";
      else if (state.heatOn) val = r.mwh ? fmtEnergy(r.mwh) : "";
      const short = REGIONS[id].replace(" England", "").replace("North Wales & Merseyside", "N Wales & Mersey");
      if (val) {
        ovLabels.addLayer(L.marker([info.lat, info.lon], {
          pane: "labels", interactive: false,
          icon: L.divIcon({ className: "region-label overview-label", html: `<span class="rl-name">${short}<br></span><b>${val}</b>`, iconSize: [110, 30], iconAnchor: [55, 15] }),
        }));
      }
      regionLabelLayer.addLayer(L.marker([info.lat, info.lon], {
        interactive: false,
        icon: L.divIcon({ className: "region-label", html: `<b>${REGIONS[id]}</b><br>${r.n ? `${r.n} sites · ${fmtEnergy(r.mwh)} · ${fmtWater(r.litres)}` : "no sites in data"}`, iconSize: null, iconAnchor: [60, 14] }),
      }));
    }
  }

  // ------------------------------------------------------------------ legend
  function refreshLegend() {
    const parts = [];
    if (state.heatOn) {
      if (state.heatMode === "intensity") {
        parts.push(`<h3>Grid carbon intensity now</h3><div class="ramp" style="background:${ciScale.css()}"></div>
          <div class="ends"><span>0</span><span>200</span><span>400+ gCO₂/kWh</span></div><div class="note">How clean the electricity feeding each region's data centres is right now.</div>`);
      } else {
        const w = state.heatMode === "water";
        parts.push(`<h3>${state.heatMode === "region" ? "Electricity used by data centres, per region" : w ? "Water used by nearby data centres" : "Electricity used by nearby data centres"}</h3>
          <div class="ramp" style="background:${(w ? waterScale : energyScale).css()}"></div>
          <div class="ends"><span>Little</span><span>Most on the map</span></div>
          <div class="note">Estimated yearly totals. ${state.heatMode === "region" ? "Each region shaded by its total." : "Each site is spread over about 25 km so clusters stand out. Log scale, so small clusters still show."}</div>`);
      }
    }
    if ((state.view === "explore" && $("#lyr-plants").checked) || state.view === "overview") {
      const shown = TYPES.filter((t) => state.types.has(t.key));
      parts.push(`<h3 style="margin-top:8px">Data centres <span class="muted">(size = ${state.sizeBy === "water" ? "water" : "electricity"} use)</span></h3><div class="types">${shown.map((t) => `<span>${typeIcon(t.key, 18)}${t.label}</span>`).join("")}</div>
        ${state.showPipeline ? '<div class="note">Faint dashed circles are under construction or planned.</div>' : ""}`);
    }
    $("#legend").innerHTML = parts.join("");
    $("#legend").hidden = !parts.length;
  }

  // ------------------------------------------------------------------ filter UI
  function buildFilters() {
    const cap = {};
    sites.forEach((d) => { if (d.status === "operating") cap[d.type] = (cap[d.type] || 0) + d.mw; });
    $("#type-filters").innerHTML = GROUPS.map((g) => {
      const types = TYPES.filter((t) => t.group === g.key);
      return `<div class="type-group"><label class="switch"><input type="checkbox" data-grp="${g.key}" checked /> ${g.label}</label>
        ${types.map((t) => `<label class="type-row" title="${t.short}"><input type="checkbox" data-type="${t.key}" checked />${typeIcon(t.key, 24)}<span class="l">${t.label}</span><span class="cap">${cap[t.key] ? fmtMW(cap[t.key]) : ""}</span></label>`).join("")}</div>`;
    }).join("");
    $("#type-filters").addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.grp) TYPES.filter((x) => x.group === t.dataset.grp).forEach((x) => (t.checked ? state.types.add(x.key) : state.types.delete(x.key)));
      else if (t.dataset.type) t.checked ? state.types.add(t.dataset.type) : state.types.delete(t.dataset.type);
      syncFilterChecks();
      refreshAll();
    });
    $$(".quick button").forEach((b) => b.addEventListener("click", () => {
      const g = b.dataset.group;
      state.types = new Set(TYPES.filter((t) => g === "all" || t.group === g).map((t) => t.key));
      syncFilterChecks();
      refreshAll();
    }));
    $("#scenario").innerHTML = Object.entries(SCENARIOS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join("");
  }
  function buildRail() {
    const btn = (attrs, inner, title) => `<button class="rail-btn" ${attrs} title="${title}" aria-label="${title}">${inner}</button>`;
    const layers = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';
    const all = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>';
    $("#rail").innerHTML =
      `<div class="rail-tools">${btn('data-rail="heat"', layers, "Heat map on/off")}${btn('data-rail="all"', all, "Show all facility types")}</div>` +
      GROUPS.map((g) => `<div class="rail-group" role="group" aria-label="${g.label}">${TYPES.filter((t) => t.group === g.key)
        .map((t) => btn(`data-rail-type="${t.key}"`, typeIcon(t.key, 34), `${t.label}: ${t.short}`)).join("")}</div>`).join("");
    $("#rail").addEventListener("click", (e) => {
      const b = e.target.closest(".rail-btn");
      if (!b) return;
      if (b.dataset.railType) {
        const k = b.dataset.railType;
        state.types.has(k) ? state.types.delete(k) : state.types.add(k);
      } else if (b.dataset.rail === "all") state.types = new Set(TYPES.map((t) => t.key));
      else if (b.dataset.rail === "heat") state.heatOn = !state.heatOn;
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

  // ------------------------------------------------------------------ explore: in-view stats
  function refreshViewStats() {
    if (state.view !== "explore") return;
    const b = ex.getBounds();
    const vis = sites.filter((d) => siteVisible(d) && b.contains([d.lat, d.lon]));
    const top = vis.slice().sort((a, c) => est(c).mwh - est(a).mwh).slice(0, 6);
    $("#view-stats").innerHTML = `
      <div class="grp"><span>${fmt(vis.length)} data centres in view</span><b>${fmtMW(vis.reduce((a, d) => a + d.mw, 0))} IT</b></div>
      <div class="grp"><span>Electricity a year</span><b>≈ ${fmtEnergy(sum(vis, "mwh"))}</b></div>
      <div class="grp"><span>Water a year</span><b>≈ ${fmtWater(sum(vis, "litres"))}</b></div>
      ${top.length ? `<div class="muted" style="margin-top:8px">Biggest in view</div><ol>${top.map((d) => `<li data-site="${d.id}">${typeIcon(d.type, 18)} ${esc(d.name)} <span class="muted">${fmtEnergy(est(d).mwh)}</span></li>`).join("")}</ol>` : ""}`;
  }
  $("#view-stats").addEventListener("click", (e) => {
    const li = e.target.closest("[data-site]");
    if (li) flyToSite(sites[+li.dataset.site]);
  });
  ex.on("moveend", refreshViewStats);

  function flyToSite(d) {
    if (!siteVisible(d)) {
      state.types.add(d.type);
      if (d.status !== "operating") { state.showPipeline = true; $("#show-closed").checked = true; }
      if (d.mw < state.minMW) { state.minMW = 0; $("#min-mw").value = 0; $("#min-mw-out").textContent = "Any"; }
      syncFilterChecks();
      refreshAll();
    }
    setSheet(false);
    ov.flyTo([d.lat, d.lon], ov.getMaxZoom(), { duration: 1 });
    ov.once("moveend", () => ovMarkerFor(d).openPopup());
  }

  // ------------------------------------------------------------------ overview panel
  function barRows(list, k, color) {
    if (!list.length) return '<p class="muted">Nothing shown with the current filters.</p>';
    const max = est(list[0])[metric(k)] || 1;
    return list.map((d) => `<div class="mw-row clickable" data-site="${d.id}" title="${esc(d.name)} (${esc(d.town)})"><span>${typeIcon(d.type, 18)} ${esc(d.name)}</span><div class="bar"><span style="width:${(est(d)[metric(k)] / max) * 100}%;background:${color}"></span></div><span class="v">${fmtMetric(k, est(d)[metric(k)])}</span></div>`).join("");
  }
  function renderPanel() {
    const vis = sites.filter(siteVisible);
    const mwh = sum(vis, "mwh"), litres = sum(vis, "litres"), co2 = sum(vis, "co2t");
    const energyTxt = fmtEnergy(mwh).split(" ");
    $("#green-pct").textContent = energyTxt[0];
    $("#energy-unit").textContent = energyTxt[1];
    $("#energy-sub").textContent = `a year · ≈ ${fmtBig((mwh * 1000) / REF.homeKWh)} homes`;
    const bn = litres >= 1e9;
    $("#ci-value").textContent = bn ? fmt(litres / 1e9, 2) : fmt(litres / 1e6);
    $("#water-unit").textContent = bn ? "bn litres" : "m litres";
    $("#ci-index").textContent = `a year · ≈ ${fmt(litres / REF.poolLitres)} Olympic pools`;
    $("#peek-green").textContent = fmtEnergy(mwh).replace(" ", "\u202f");
    $("#peek-ci").textContent = bn ? fmt(litres / 1e9, 1) + "bn L" : fmt(litres / 1e6) + "m L";
    const ops = vis.filter((d) => d.status === "operating").length;
    $("#hero-sub").innerHTML = `${fmt(vis.length)} sites${vis.length - ops ? ` (${vis.length - ops} not built yet)` : ""} · <b>${fmtMW(vis.reduce((a, d) => a + d.mw, 0))}</b> IT capacity · ≈ <b>${fmtBig(co2)} t</b> CO₂ a year`;

    charts.donut($("#mix-donut"), {
      title: "Estimated electricity by facility type",
      slices: TYPES.map((t) => ({ key: t.key, label: t.label, color: t.color, icon: typeIcon(t.key, 20), value: sum(vis.filter((d) => d.type === t.key), "mwh") / 1e6 })),
      center: { value: fmt(mwh / 1e6, mwh < 1e7 ? 1 : 0), label: "TWh a year" },
      unit: " TWh",
    });
    if (!vis.length) $("#mix-donut").innerHTML = '<p class="muted">Nothing shown with the current filters.</p>';
    $("#mix-time").textContent = "· " + SCENARIOS[state.scenario].label.toLowerCase();

    $("#top-energy").innerHTML = barRows(vis.slice().sort((a, b) => est(b).mwh - est(a).mwh).slice(0, 8), "energy", "#f08a24");
    $("#top-water").innerHTML = barRows(vis.slice().sort((a, b) => est(b).litres - est(a).litres).slice(0, 8), "water", "#3f9bd1");

    // regions ranking
    const t = regionTotals();
    const list = Object.entries(t).filter(([, r]) => r.n).map(([id, r]) => ({ id: +id, name: REGIONS[id], ...r }));
    const k = state.regionSort === "water" ? "litres" : "mwh";
    list.sort((a, b) => b[k] - a[k]);
    const max = list.length ? list[0][k] : 1;
    $("#region-list").innerHTML = list.length ? list.map((r, i) => `<li data-region="${r.id}" title="${r.name}: ${r.n} sites, ${fmtEnergy(r.mwh)}, ${fmtWater(r.litres)}"><span class="n">${i + 1}</span>${r.name}<div class="bar"><span style="width:${(r[k] / max) * 100}%;background:${k === "litres" ? waterScale(0.55) : energyScale(0.55)}"></span></div><span class="v">${k === "litres" ? fmtWater(r.litres).replace(" million L", "M L") : fmtEnergy(r.mwh)}</span></li>`).join("")
      : '<li class="muted">Nothing shown with the current filters.</li>';

    renderAssumptions();
    renderTypeGuide();
    $("#src-n").textContent = sites.length;
    $("#src-ops").textContent = sites.filter((d) => d.status === "operating").length;
    $("#src-pipe").textContent = sites.filter((d) => d.status !== "operating").length;
    $("#src-rep").textContent = sites.filter((d) => d.basis === "reported").length;
    $("#src-ass").textContent = sites.filter((d) => d.basis === "assumed").length;
    renderInsights(vis, mwh, litres);
  }

  /** What each kind of data centre is for, with its share of the estimate and examples from the map */
  function renderTypeGuide() {
    const all = sites.filter((d) => d.status === "operating" || state.showPipeline);
    const totalMWh = sum(all, "mwh") || 1;
    $("#type-guide").innerHTML = TYPES.map((t) => {
      const mine = all.filter((d) => d.type === t.key).sort((a, b) => b.mw - a.mw);
      const share = (sum(mine, "mwh") / totalMWh) * 100;
      return `<details class="tg" data-k="${t.key}"${guideOpen.has(t.key) ? " open" : ""}><summary>${typeIcon(t.key, 26)}<span class="tg-name">${t.label}</span><span class="tg-stat">${mine.length} site${mine.length === 1 ? "" : "s"} · ${fmt(share)}% of electricity</span><span class="tg-short">${t.short}</span></summary>
        <p>${t.desc}</p>
        <p class="tg-meta"><b>Used for:</b> ${t.use}</p>
        ${mine.length ? `<p class="tg-meta"><b>On this map:</b> ${mine.slice(0, 3).map((d) => `<button type="button" class="tg-site" data-site-go="${d.id}">${esc(d.name)}</button>`).join(", ")}${mine.length > 3 ? ` and ${mine.length - 3} more` : ""}</p>` : ""}
        <p class="tg-meta muted">Estimates assume ${fmt((state.load ?? TYPE_DEFAULTS[t.key].load) * 100)}% average load, PUE ${fmt(TYPE_DEFAULTS[t.key].pue, 2)}, ${COOLING[TYPE_DEFAULTS[t.key].cooling].label.split(" (")[0].toLowerCase()} cooling.</p>
      </details>`;
    }).join("");
  }
  // keep each card's open/closed state when the panel re-renders
  $("#type-guide").addEventListener("toggle", (e) => {
    if (!e.target.matches(".tg")) return;
    e.target.open ? guideOpen.add(e.target.dataset.k) : guideOpen.delete(e.target.dataset.k);
  }, true);
  $("#type-guide").addEventListener("click", (e) => {
    const b = e.target.closest("[data-site-go]");
    if (b) flyToSite(sites[+b.dataset.siteGo]);
  });

  function renderAssumptions() {
    $("#assumptions").innerHTML = `<table class="assume">
      <tr><th>Type</th><th>Load</th><th>PUE</th><th>Cooling</th></tr>
      ${TYPES.map((t) => { const d = TYPE_DEFAULTS[t.key]; return `<tr><td>${typeIcon(t.key, 16)} ${t.label}</td><td>${fmt((state.load ?? d.load) * 100)}%</td><td>${fmt(d.pue, 2)}</td><td>${state.scenario === "typical" ? d.cooling : state.scenario === "dry" ? "air" : "evaporative"}</td></tr>`; }).join("")}
    </table>
    <p class="muted"><b>Water per kWh of server energy:</b> ${Object.values(COOLING).map((c) => `${c.label.split(" (")[0].toLowerCase()} ${c.wue} L`).join(" · ")}.</p>
    <p class="muted"><b>Load</b> is how hard the servers run on average, as a share of capacity. <b>PUE</b> is total site power ÷ server power, so it adds cooling and other overheads. A site's own published PUE or cooling is used where known.</p>`;
  }

  function renderInsights(vis, mwh, litres) {
    const out = [];
    if (!vis.length) { $("#insights").innerHTML = "<li>Nothing shown with the current filters.</li>"; return; }
    const ukTWh = 270; // approximate annual UK electricity demand
    out.push(`Together these sites would use about <b>${fmt((mwh / 1e6 / ukTWh) * 100, 1)}%</b> of the UK's electricity (about ${ukTWh} TWh a year).`);
    const slough = vis.filter((d) => d.town === "Slough");
    if (slough.length) out.push(`<b>Slough</b> alone has ${slough.length} of the sites on the map, using roughly ${fmtEnergy(sum(slough, "mwh"))} a year. It is one of Europe's biggest data-centre clusters.`);
    const t = regionTotals();
    const lonSE = ["13", "12", "14", "10"].reduce((a, id) => a + t[id].mwh, 0);
    if (mwh) out.push(`London and the south and east of England account for <b>${fmt((lonSE / mwh) * 100)}%</b> of the estimated electricity. Much of that area is officially classed as <b>seriously water-stressed</b>.`);
    const pipe = sites.filter((d) => d.status !== "operating" && state.types.has(d.type));
    const pipeMWh = sum(pipe, "mwh");
    const opMWh = sum(sites.filter((d) => d.status === "operating" && state.types.has(d.type)), "mwh");
    if (pipe.length) out.push(`${pipe.length} sites under construction or planned could add about <b>${fmtEnergy(pipeMWh)}</b> a year, ${fmt(pipeMWh / Math.max(opMWh, 1), 1)}× what the operating sites on the map use now.${state.showPipeline ? "" : " Switch on <b>Include planned sites</b> to see them."}`);
    const evap = sites.filter(siteVisible).reduce((a, d) => a + d.mw * (state.load ?? TYPE_DEFAULTS[d.type].load) * 8760 * 1000 * COOLING.evaporative.wue, 0);
    if (state.scenario !== "evaporative") out.push(`If every site used evaporative cooling towers, water use would be about <b>${fmtWater(evap)}</b> a year, ${fmt(evap / Math.max(litres, 1), 0)}× the current estimate. Cooling design matters far more for water than size does.`);
    out.push(`Most UK data centres use little water compared with hot countries, because the cool climate allows "free" air cooling for much of the year. Power stations also use water to make the electricity; that is not counted here.`);
    $("#insights").innerHTML = out.map((s) => `<li>${s}</li>`).join("");
  }
  // ---- "About the data" dialog: a quick summary, then the same detail as the panel's sources section
  const infoDlg = $("#info-dialog");
  function openInfo() {
    const n = (f) => sites.filter(f).length;
    const quick = [
      ["Which sites", `A hand-compiled list of ${sites.length} of the UK's larger data centres, from operators' websites, announcements and news reports. A sample, not every site.`],
      ["Their size", `${n((d) => d.basis === "reported")} use a published capacity. ${n((d) => d.basis === "assumed")} use a placeholder because nothing has been published.`],
      ["Electricity and water", "<b>Estimated by this app, not measured.</b> UK data centres don't have to publish either."],
      ["Live grid carbon", "NESO Carbon Intensity API, updated every half hour."],
    ];
    $("#info-quick").innerHTML = quick.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join("");
    const detail = $("#sources .sources").cloneNode(true);
    detail.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    $("#info-detail").innerHTML = '<h3>In more detail</h3>';
    $("#info-detail").appendChild(detail);
    $("#info-detail").insertAdjacentHTML("beforeend", '<button type="button" class="src-link" id="info-assume">See how the estimates are worked out →</button>');
    if (typeof infoDlg.showModal === "function") infoDlg.showModal(); else infoDlg.setAttribute("open", "");
    infoDlg.querySelector(".info-body").scrollTop = 0;
  }
  const closeInfo = () => (typeof infoDlg.close === "function" ? infoDlg.close() : infoDlg.removeAttribute("open"));
  $("#info-btn").addEventListener("click", openInfo);
  $("#src-link").addEventListener("click", openInfo);
  $("#info-close").addEventListener("click", closeInfo);
  infoDlg.addEventListener("click", (e) => {
    if (e.target === infoDlg) return closeInfo(); // click on the dimmed backdrop
    if (e.target.closest("#info-assume")) {
      closeInfo();
      if (window.matchMedia("(max-width: 900px)").matches) setSheet(true);
      else if (document.body.classList.contains("hide-panel")) togglePanel("panel");
      setTimeout(() => $("#assumptions").closest("section").scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    }
  });
  $("#panel").addEventListener("click", (e) => {
    const r = e.target.closest(".mw-row[data-site]");
    if (r) flyToSite(sites[+r.dataset.site]);
  });

  // ------------------------------------------------------------------ live grid data
  async function loadLive() {
    $("#status").textContent = "Updating live grid…";
    $("#status").classList.remove("warn");
    const [intensity, regional] = await Promise.all([live.nationalIntensity(), live.regional()]);
    Object.assign(state.data, { intensity, regional });
    const when = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const ci = intensity ? intensity.actual ?? intensity.forecast : null;
    $("#status").textContent = regional ? `Grid now ${ci != null ? ci + " g/kWh" : ""} · ${when}` : "Estimates · live grid data unavailable";
    $("#status").classList.toggle("warn", !regional);
    if (!regional && state.heatMode === "intensity") { state.heatMode = "energy"; syncHeatBar(); }
    refreshAll();
  }

  // ------------------------------------------------------------------ refresh / views
  let refreshQueued = false;
  function refreshAll() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      recompute();
      (state.view === "overview" ? ovHex : exHex).update();
      if (state.view === "overview") refreshOverviewSites();
      refreshRegionLabels();
      if (state.view === "explore") { refreshSites(); refreshViewStats(); }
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
  $("#heat-opacity").addEventListener("input", (e) => { state.opacity = +e.target.value; refreshAll(); });
  $("#scenario").addEventListener("change", (e) => { state.scenario = e.target.value; refreshAll(); });
  $("#load").addEventListener("input", (e) => {
    state.load = LOAD_STEPS[+e.target.value];
    $("#load-out").textContent = state.load == null ? "Type defaults" : fmt(state.load * 100) + "%";
    refreshAll();
  });
  $("#size-by").addEventListener("change", (e) => { state.sizeBy = e.target.value; refreshAll(); });
  $("#min-mw").addEventListener("input", (e) => {
    state.minMW = MIN_MW_STEPS[+e.target.value];
    $("#min-mw-out").textContent = state.minMW ? fmtMW(state.minMW) + "+" : "Any";
    refreshAll();
  });
  $("#show-closed").addEventListener("change", (e) => { state.showPipeline = e.target.checked; refreshAll(); });
  $("#lyr-plants").addEventListener("change", refreshAll);
  $("#lyr-regions").addEventListener("change", (e) => (e.target.checked ? regionLabelLayer.addTo(ex) : regionLabelLayer.remove()));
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
    return; // no Explore map in this app, so there is nowhere closer to send people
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

  refreshAll();
  loadLive();
  setInterval(loadLive, 5 * 60 * 1000);
  // shared with js/search.js (and handy for debugging in the console)
  window.UKE.app = { state, sites, est, hexes, setView, flyToSite, ex, ov, popupOpts, nearestHex, fmt, fmtMW, fmtEnergy, fmtWater, esc, togglePanel, setSheet };
})();
