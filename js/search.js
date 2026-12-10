/* Header search: postcodes, postcode districts, places (via postcodes.io) and data centres.
   Picking a place zooms the map there and opens a card with the data centres nearby,
   their estimated electricity and water use, and how clean the local grid is right now. */
(function () {
  const { TYPE_BY_KEY, STATUSES, REF, CI_FUELS, live, typeIcon, app } = window.UKE;
  const { sites, est, setView, flyToSite, ex, popupOpts, nearestHex, fmt, fmtMW, fmtEnergy, fmtWater, esc } = app;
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
  const setPlaceholder = () => (input.placeholder = narrow.matches ? "Postcode, town or data centre" : "Search postcode, town, city or data centre");
  narrow.addEventListener("change", setPlaceholder);
  setPlaceholder();

  // ------------------------------------------------------------------ searching
  async function search(raw) {
    const q = raw.trim();
    const my = ++token;
    if (q.length < 2) return render([]);
    const lower = q.toLowerCase();
    const plantHits = sites
      .filter((p) => (p.name + " " + p.operator + " " + p.town).toLowerCase().includes(lower))
      .sort((a, b) => b.mw - a.mw)
      .slice(0, 6)
      .map((p) => ({ kind: "plant", label: p.name, sub: `${p.town} · ${fmtMW(p.mw)} IT${p.status !== "operating" ? " · " + STATUSES[p.status].label.toLowerCase() : ""}`, plant: p }));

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
    // a data centre named exactly what was typed (e.g. "Drax") beats a village of the same name
    const exact = plantHits.filter((h) => h.label.toLowerCase() === lower);
    render([...exact, ...geoHits, ...plantHits.filter((h) => !exact.includes(h))]);
  }

  function render(next, pending = false) {
    items = next;
    active = items.length ? 0 : -1;
    const firstIsPlant = items.length && items[0].kind === "plant";
    const places = ["Places & postcodes", items.filter((i) => i.kind !== "plant")];
    const stations = ["Data centres", items.filter((i) => i.kind === "plant")];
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
    if (it.kind === "plant") { input.value = ""; return flyToSite(it.plant); }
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
    if (pin) pin.remove();
    app.setSheet(false);
    pin = L.marker([it.lat, it.lon], { icon: pinIcon, zIndexOffset: 1000, keyboard: true, title: it.label }).addTo(app.ov);
    const popup = L.popup({ ...popupOpts(), maxWidth: 320, minWidth: 280, className: "place-popup" }).setContent(card(it, null));
    pin.bindPopup(popup);
    app.ov.flyTo([it.lat, it.lon], app.ov.getMaxZoom(), { duration: 1 });
    app.ov.once("moveend", () => pin && pin.openPopup());
    fill(it, popup);
  }

  async function fill(it, popup) {
    const outcode = it.outcode || (await live.geo.reverseOutcode(it.lat, it.lon));
    const grid = outcode ? await live.regionForOutcode(outcode) : null;
    // fall back to the app's own regional data if the postcode lookup is unavailable
    let region = grid;
    if (!region) {
      const reg = app.state.data.regional && app.state.data.regional.regions[nearestHex(it.lat, it.lon).hex.region];
      if (reg) region = { ...reg, approx: true };
    }
    popup.setContent(card(it, { region, outcode }));
  }

  function card(it, data) {
    // data centres within 25 km (operating, plus the pipeline if it is switched on)
    const x = it.lon * 111.32 * Math.cos((54.5 * Math.PI) / 180), y = it.lat * 110.57;
    const near = sites
      .filter((p) => p.status === "operating" || app.state.showPipeline)
      .map((p) => ({ p, km: Math.hypot(p.x - x, p.y - y) }))
      .filter((d) => d.km <= 25)
      .sort((a, b) => est(b.p).mwh - est(a.p).mwh);
    const mwh = near.reduce((a, { p }) => a + est(p).mwh, 0);
    const litres = near.reduce((a, { p }) => a + est(p).litres, 0);

    let gridHtml = '<p class="muted">Loading live grid data…</p>';
    if (data) {
      const r = data.region;
      gridHtml = r
        ? `<div class="pc-stats"><div><b>${r.intensity}</b><span>gCO₂/kWh · ${esc(r.index)}</span></div><div><b>${fmt((mwh * r.intensity) / 1e6 / 8760, 1)} t</b><span>CO₂ an hour from these sites at that rate</span></div></div>
          <div class="muted pc-foot">${esc(r.name || "")} grid region${data.outcode && !r.approx ? ` (postcode ${esc(data.outcode)})` : r.approx ? " (approximate)" : ""}</div>`
        : '<p class="muted">Live grid data unavailable right now.</p>';
    }

    return `<div class="pop place-card">
      <h3>${esc(it.label)}</h3><div class="t">${esc(it.sub || "")}</div>
      <h4>Data centres within 25 km</h4>
      ${near.length ? `<div class="pc-stats"><div><b>${fmtEnergy(mwh)}</b><span>electricity a year · ${fmt((mwh * 1000) / REF.homeKWh / 1000)}k homes</span></div><div><b>${fmtWater(litres)}</b><span>water a year</span></div></div>
        <ul class="pc-list">${near.slice(0, 6).map(({ p, km }) => `<li data-plant="${p.id}">${typeIcon(p.type, 20)}<span>${esc(p.name)}</span><span class="muted">${fmtEnergy(est(p).mwh)} · ${fmt(km, km < 10 ? 1 : 0)} km</span></li>`).join("")}</ul>`
      : '<p class="muted">None in the map data. Most of the UK\'s big data centres are around London, Slough and the M4/M25.</p>'}
      <h4>Grid here now</h4>${gridHtml}
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const li = e.target.closest(".place-card [data-plant]");
    if (li) flyToSite(sites[+li.dataset.plant]);
  });
})();
