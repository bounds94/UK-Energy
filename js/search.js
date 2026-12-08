/* Header search: postcodes, postcode districts, places (via postcodes.io) and power stations.
   Picking a result flies the explore map there and opens a card with the live mix for that
   area, the air quality now and the power stations nearby. */
(function () {
  const { TYPE_BY_KEY, GROUPS, CI_FUELS, AIR, live, typeIcon, app } = window.UKE;
  const { plants, setView, flyToPlant, ex, popupOpts, nearestHex, fmt, fmtMW, esc } = app;
  const $ = (s) => document.querySelector(s);

  const input = $("#gsearch"), list = $("#gsearch-results");
  const PC_FULL = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
  const PC_OUT = /^[A-Z]{1,2}\d[A-Z\d]?$/i;
  const PC_PART = /^[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]?$/i;
  const ZOOM = { City: 11, Town: 13, Village: 14, Hamlet: 15, "Suburban Area": 14, "Other Settlement": 14 };

  const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
  const MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6 8.5 7 8.5-7"/></svg>';

  let items = [], active = -1, token = 0, timer = null;

  // shorter placeholder on narrow screens so it isn't cut off
  const narrow = window.matchMedia("(max-width: 900px)");
  const setPlaceholder = () => (input.placeholder = narrow.matches ? "Postcode, town or power station" : "Search postcode, town, city or power station");
  narrow.addEventListener("change", setPlaceholder);
  setPlaceholder();

  // ------------------------------------------------------------------ searching
  async function search(raw) {
    const q = raw.trim();
    const my = ++token;
    if (q.length < 2) return render([]);
    const lower = q.toLowerCase();
    const plantHits = plants
      .filter((p) => p.name.toLowerCase().includes(lower))
      .sort((a, b) => b.mw - a.mw)
      .slice(0, 5)
      .map((p) => ({ kind: "plant", label: p.name, sub: `${TYPE_BY_KEY[p.type].label} · ${fmtMW(p.mw)}${p.status === "closed" ? " · closed" : ""}`, plant: p }));

    render([...plantHits], true); // show local results straight away
    let geoHits = [];
    if (PC_FULL.test(q)) {
      const r = await live.geo.postcode(q);
      if (r) geoHits.push({ kind: "postcode", label: r.postcode, sub: [r.district, r.region].filter(Boolean).join(", "), lat: r.lat, lon: r.lon, zoom: 15, outcode: r.outcode });
    } else if (PC_OUT.test(q) && /\d/.test(q)) {
      const r = await live.geo.outcode(q);
      if (r) geoHits.push({ kind: "outcode", label: r.outcode, sub: "Postcode district · " + r.districts.slice(0, 3).join(", "), lat: r.lat, lon: r.lon, zoom: 13, outcode: r.outcode });
    } else if (PC_PART.test(q)) {
      const pcs = (await live.geo.autocomplete(q)) || [];
      geoHits = pcs.map((pc) => ({ kind: "postcode-lookup", label: pc, sub: "Postcode" }));
    } else {
      const places = (await live.geo.places(q)) || [];
      const seen = new Set();
      for (const p of places) {
        const key = p.name + "|" + p.area;
        if (seen.has(key)) continue;
        seen.add(key);
        geoHits.push({ kind: "place", label: p.name, sub: [p.type, p.area, p.region].filter(Boolean).join(" · "), lat: p.lat, lon: p.lon, zoom: ZOOM[p.type] || 13 });
        if (geoHits.length >= 6) break;
      }
    }
    if (my !== token) return; // a newer search has started
    // a power station named exactly what was typed (e.g. "Drax") beats a village of the same name
    const exact = plantHits.filter((h) => h.label.toLowerCase() === lower);
    render([...exact, ...geoHits, ...plantHits.filter((h) => !exact.includes(h))]);
  }

  function render(next, pending = false) {
    items = next;
    active = items.length ? 0 : -1;
    const firstIsPlant = items.length && items[0].kind === "plant";
    const places = ["Places & postcodes", items.filter((i) => i.kind !== "plant")];
    const stations = ["Power stations", items.filter((i) => i.kind === "plant")];
    const groups = firstIsPlant ? [stations, places] : [places, stations];
    items = groups.flatMap((g) => g[1]); // keyboard order matches what's on screen
    let n = 0;
    let html = "";
    for (const [title, group] of groups) {
      if (!group.length) continue;
      html += `<li class="grp" role="presentation">${title}</li>`;
      for (const it of group) {
        const idx = items.indexOf(it);
        const icon = it.kind === "plant" ? typeIcon(it.plant.type, 26) : `<span class="gs-icon">${it.kind === "place" ? PIN : MAIL}</span>`;
        html += `<li role="option" id="gs-${idx}" data-i="${idx}" aria-selected="${idx === active}">${icon}<span class="gs-text"><b>${esc(it.label)}</b><span>${esc(it.sub || "")}</span></span></li>`;
        n++;
      }
    }
    if (pending && input.value.trim().length >= 2) html += '<li class="gs-note" role="presentation">Searching places…</li>';
    else if (!n && input.value.trim().length >= 2) html += '<li class="gs-note" role="presentation">No matches. Try a postcode (e.g. LS1 4DY), a district (e.g. M1) or a town.</li>';
    list.innerHTML = html;
    const open = html.length > 0;
    list.hidden = !open;
    input.setAttribute("aria-expanded", open);
    input.setAttribute("aria-activedescendant", active >= 0 ? "gs-" + active : "");
  }

  function move(d) {
    if (!items.length) return;
    active = (active + d + items.length) % items.length;
    list.querySelectorAll("[role=option]").forEach((li) => li.setAttribute("aria-selected", +li.dataset.i === active));
    const el = $("#gs-" + active);
    if (el) el.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", "gs-" + active);
  }

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
  }

  async function choose(it) {
    if (!it) return;
    close();
    input.blur();
    if (it.kind === "plant") { input.value = ""; return flyToPlant(it.plant); }
    if (it.kind === "postcode-lookup") {
      const r = await live.geo.postcode(it.label);
      if (!r) return;
      it = { kind: "postcode", label: r.postcode, sub: [r.district, r.region].filter(Boolean).join(", "), lat: r.lat, lon: r.lon, zoom: 15, outcode: r.outcode };
    }
    input.value = it.label;
    showPlace(it);
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => search(input.value), 220);
  });
  input.addEventListener("focus", () => { if (items.length && input.value.trim().length >= 2) render(items); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(timer);
      if (items.length) choose(items[Math.max(0, active)]);
      else search(input.value).then(() => items.length && choose(items[0]));
    } else if (e.key === "Escape") { close(); input.blur(); }
  });
  list.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus so the click lands
  list.addEventListener("click", (e) => {
    const li = e.target.closest("[data-i]");
    if (li) choose(items[+li.dataset.i]);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".gsearch")) close(); });
  // press "/" anywhere to jump to the search box
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/input|select|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); input.select(); }
  });

  // ------------------------------------------------------------------ the place card
  let pin = null;
  const pinIcon = L.divIcon({ className: "place-pin", html: `<span>${PIN}</span>`, iconSize: [36, 44], iconAnchor: [18, 42], popupAnchor: [0, -38] });

  function showPlace(it) {
    setView("explore");
    if (pin) pin.remove();
    pin = L.marker([it.lat, it.lon], { icon: pinIcon, zIndexOffset: 1000, keyboard: true, title: it.label }).addTo(ex);
    const popup = L.popup({ ...popupOpts(), maxWidth: 320, minWidth: 280, className: "place-popup" }).setContent(card(it, null));
    pin.bindPopup(popup);
    ex.flyTo([it.lat, it.lon], it.zoom, { duration: 1.2 });
    ex.once("moveend", () => pin && pin.openPopup());
    fill(it, popup);
  }

  async function fill(it, popup) {
    const outcode = it.outcode || (await live.geo.reverseOutcode(it.lat, it.lon));
    const [grid, air] = await Promise.all([
      outcode ? live.regionForOutcode(outcode) : Promise.resolve(null),
      live.airAt(it.lat, it.lon),
    ]);
    // fall back to the app's own regional data if the postcode lookup is unavailable
    let region = grid;
    if (!region) {
      const reg = app.state.data.regional && app.state.data.regional.regions[nearestHex(it.lat, it.lon).hex.region];
      if (reg) region = { ...reg, approx: true };
    }
    popup.setContent(card(it, { region, air, outcode }));
  }

  function card(it, data) {
    const loading = '<p class="muted">Loading live data…</p>';
    // power stations within 25 km
    const x = it.lon * 111.32 * Math.cos((54.5 * Math.PI) / 180), y = it.lat * 110.57;
    const near = plants
      .filter((p) => p.status !== "closed")
      .map((p) => ({ p, km: Math.hypot(p.x - x, p.y - y) }))
      .filter((d) => d.km <= 25);
    const byGroup = {};
    near.forEach(({ p }) => (byGroup[TYPE_BY_KEY[p.type].group] = (byGroup[TYPE_BY_KEY[p.type].group] || 0) + p.mw));
    const total = Object.values(byGroup).reduce((a, b) => a + b, 0);
    const biggest = near.slice().sort((a, b) => b.p.mw - a.p.mw).slice(0, 5);

    let gridHtml = loading, airHtml = loading;
    if (data) {
      const r = data.region;
      if (r) {
        const m = r.mix;
        const ren = (m.wind || 0) + (m.solar || 0) + (m.hydro || 0) + (m.biomass || 0);
        const entries = Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
        gridHtml = `<div class="pc-stats"><div><b>${fmt(ren)}%</b><span>renewable</span></div><div><b>${r.intensity}</b><span>gCO₂/kWh · ${esc(r.index)}</span></div></div>
          <div class="mini">${entries.map(([f, v]) => `<div title="${CI_FUELS[f].label} ${v}%" style="flex:${v};background:${CI_FUELS[f].color}"></div>`).join("")}</div>
          <div class="pc-mix">${entries.slice(0, 4).map(([f, v]) => `<span><i class="swatch" style="background:${CI_FUELS[f].color}"></i>${CI_FUELS[f].label} ${fmt(v)}%</span>`).join("")}</div>
          <div class="muted pc-foot">${esc(r.name || "")} grid region${data.outcode && !r.approx ? ` (postcode ${esc(data.outcode)})` : r.approx ? " (approximate)" : ""}</div>`;
      } else {
        gridHtml = '<p class="muted">Live grid data unavailable right now.</p>';
      }
      const a = data.air;
      airHtml = a
        ? `<div class="pc-air">${[["european_aqi", "AQI"], ["nitrogen_dioxide", "NO₂"], ["pm2_5", "PM2.5"], ["ozone", "O₃"]]
            .filter(([k]) => a[k] != null).map(([k, l]) => `<div><b>${fmt(a[k], k === "pm2_5" ? 1 : 0)}</b><span>${l}${AIR[k].unit ? " " + AIR[k].unit : ""}</span></div>`).join("")}</div>`
        : '<p class="muted">Air quality unavailable right now.</p>';
    }

    return `<div class="pop place-card">
      <h3>${esc(it.label)}</h3><div class="t">${esc(it.sub || "")}</div>
      <h4>Electricity here now</h4>${gridHtml}
      <h4>Air now</h4>${airHtml}
      <h4>Power stations within 25 km</h4>
      ${near.length ? `<div class="pc-near">${fmt(near.length)} sites · <b>${fmtMW(total)}</b>${GROUPS.filter((g) => byGroup[g.key]).map((g) => ` · ${g.label.replace(" (low-carbon)", "")} ${fmt((byGroup[g.key] / total) * 100)}%`).join("")}</div>
        <ul class="pc-list">${biggest.map(({ p, km }) => `<li data-plant="${p.id}">${typeIcon(p.type, 20)}<span>${esc(p.name)}</span><span class="muted">${fmtMW(p.mw)} · ${fmt(km, km < 10 ? 1 : 0)} km</span></li>`).join("")}</ul>`
      : '<p class="muted">None in the map data.</p>'}
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const li = e.target.closest(".place-card [data-plant]");
    if (li) flyToPlant(plants[+li.dataset.plant]);
  });
})();
