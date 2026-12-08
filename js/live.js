/* Live data from public, key-free APIs. Every function resolves to null on failure
   so the app can keep working with whatever is available. */
(function () {
  const { API } = window.UKE;

  async function getJSON(url, timeoutMs = 15000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(res.status + " " + res.statusText);
      return await res.json();
    } finally {
      clearTimeout(t);
    }
  }

  async function safe(name, fn) {
    try {
      return await fn();
    } catch (e) {
      console.warn("[live] " + name + " unavailable:", e.message || e);
      return null;
    }
  }

  const isoMin = (d) => d.toISOString().slice(0, 16) + "Z";

  /** National carbon intensity now: {forecast, actual, index, from, to} */
  const nationalIntensity = () =>
    safe("national intensity", async () => {
      const j = await getJSON(API.ci + "/intensity");
      const d = j.data[0];
      return { ...d.intensity, from: d.from, to: d.to };
    });

  /** Carbon intensity for the last 24h, half-hourly: [{t, v}] */
  const intensityHistory = () =>
    safe("intensity history", async () => {
      const now = new Date();
      const from = new Date(now.getTime() - 24 * 3600e3);
      const j = await getJSON(`${API.ci}/intensity/${isoMin(from)}/${isoMin(now)}`);
      return j.data
        .map((d) => ({ t: new Date(d.from), v: d.intensity.actual ?? d.intensity.forecast }))
        .filter((d) => d.v != null);
    });

  /** National generation mix now: {from, to, mix: {fuel: perc}} */
  const nationalMix = () =>
    safe("national mix", async () => {
      const j = await getJSON(API.ci + "/generation");
      const d = j.data;
      return { from: d.from, to: d.to, mix: Object.fromEntries(d.generationmix.map((g) => [g.fuel, g.perc])) };
    });

  /** Regional mix and intensity now: {from, to, regions: {id: {name, intensity, index, mix}}} */
  const regional = () =>
    safe("regional", async () => {
      const j = await getJSON(API.ci + "/regional");
      const d = j.data[0];
      const regions = {};
      for (const r of d.regions) {
        if (r.regionid > 14) continue; // 15-18 are England / Scotland / Wales / GB totals
        regions[r.regionid] = {
          name: r.shortname,
          intensity: r.intensity.forecast,
          index: r.intensity.index,
          mix: Object.fromEntries(r.generationmix.map((g) => [g.fuel, g.perc])),
        };
      }
      return { from: d.from, to: d.to, regions };
    });

  /** Elexon FUELINST: transmission-metered output by fuel, last 24h at 5-minute resolution.
      Returns {latest: {time, mw: {FUEL: MW}}, series: {FUEL: [{t, mw}]}, gwh24: {FUEL: GWh}} */
  const elexonFuel = () =>
    safe("elexon", async () => {
      const now = new Date();
      const from = new Date(now.getTime() - 24 * 3600e3);
      const url =
        `${API.elexon}/datasets/FUELINST/stream?publishDateTimeFrom=${encodeURIComponent(from.toISOString())}` +
        `&publishDateTimeTo=${encodeURIComponent(now.toISOString())}`;
      const j = await getJSON(url, 20000);
      const rows = Array.isArray(j) ? j : j.data;
      if (!rows || !rows.length) throw new Error("no rows");
      const series = {};
      for (const r of rows) {
        const t = new Date(r.startTime);
        (series[r.fuelType] = series[r.fuelType] || []).push({ t, mw: r.generation });
      }
      let latestT = 0;
      for (const s of Object.values(series)) {
        s.sort((a, b) => a.t - b.t);
        latestT = Math.max(latestT, +s[s.length - 1].t);
      }
      const mw = {}, gwh24 = {};
      for (const [f, s] of Object.entries(series)) {
        const last = s[s.length - 1];
        mw[f] = +last.t === latestT ? last.mw : 0;
        // trapezoid integration of MW over time -> GWh
        let e = 0;
        for (let i = 1; i < s.length; i++) e += ((s[i].mw + s[i - 1].mw) / 2) * ((s[i].t - s[i - 1].t) / 3600e3);
        gwh24[f] = e / 1000;
      }
      return { latest: { time: new Date(latestT), mw }, series, gwh24 };
    });

  /** Air quality now at many points: [{lat, lon, values: {var: value}}] */
  const airQuality = (points) =>
    safe("air quality", async () => {
      const vars = Object.keys(window.UKE.AIR).join(",");
      const out = [];
      for (let i = 0; i < points.length; i += 50) {
        const chunk = points.slice(i, i + 50);
        const url =
          `${API.air}?latitude=${chunk.map((p) => p[0].toFixed(3)).join(",")}` +
          `&longitude=${chunk.map((p) => p[1].toFixed(3)).join(",")}&current=${vars}&domains=cams_europe`;
        let j = await getJSON(url, 20000);
        if (!Array.isArray(j)) j = [j];
        j.forEach((r, k) => out.push({ lat: chunk[k][0], lon: chunk[k][1], values: r.current || {} }));
      }
      return out;
    });

  // ---------------------------------------------------------------- places & postcodes (postcodes.io, free, no key)
  const PC = "https://api.postcodes.io";
  const geo = {
    /** Full postcode -> {postcode, outcode, lat, lon, district, region} */
    postcode: (pc) => safe("postcode", async () => {
      const r = (await getJSON(`${PC}/postcodes/${encodeURIComponent(pc)}`, 8000)).result;
      return { postcode: r.postcode, outcode: r.outcode, lat: r.latitude, lon: r.longitude, district: r.admin_district, region: r.region || r.country };
    }),
    /** Partial postcode -> up to 6 full postcodes */
    autocomplete: (pc) => safe("postcode autocomplete", async () =>
      (await getJSON(`${PC}/postcodes/${encodeURIComponent(pc)}/autocomplete?limit=6`, 8000)).result || []),
    /** Postcode district e.g. "LS1" -> {outcode, lat, lon, districts} */
    outcode: (oc) => safe("outcode", async () => {
      const r = (await getJSON(`${PC}/outcodes/${encodeURIComponent(oc)}`, 8000)).result;
      return { outcode: r.outcode, lat: r.latitude, lon: r.longitude, districts: r.admin_district || [], country: (r.country || [])[0] };
    }),
    /** Town, city, village... -> [{name, type, area, region, lat, lon}] */
    places: (q) => safe("places", async () => {
      const r = (await getJSON(`${PC}/places?q=${encodeURIComponent(q)}&limit=10`, 8000)).result || [];
      return r.map((p) => ({
        name: p.name_1, type: p.local_type, area: p.district_borough || p.county_unitary || "",
        region: p.region || p.country || "", lat: p.latitude, lon: p.longitude,
      }));
    }),
    /** Nearest postcode district to a point (for looking up the exact grid region) */
    reverseOutcode: (lat, lon) => safe("reverse geocode", async () => {
      const r = (await getJSON(`${PC}/postcodes?lon=${lon}&lat=${lat}&radius=2000&limit=1`, 8000)).result;
      return r && r[0] ? r[0].outcode : null;
    }),
  };

  /** Live mix & intensity for the grid region that serves a postcode district */
  const regionForOutcode = (oc) => safe("regional postcode", async () => {
    const j = await getJSON(`${API.ci}/regional/postcode/${encodeURIComponent(oc)}`);
    const d = j.data[0], now = d.data[0];
    return {
      regionid: d.regionid, name: d.shortname, intensity: now.intensity.forecast, index: now.intensity.index,
      mix: Object.fromEntries(now.generationmix.map((g) => [g.fuel, g.perc])),
    };
  });

  /** Air quality now at a single point */
  const airAt = (lat, lon) => safe("air quality (point)", async () => {
    const vars = Object.keys(window.UKE.AIR).join(",");
    const j = await getJSON(`${API.air}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=${vars}&domains=cams_europe`, 10000);
    return j.current || null;
  });

  window.UKE.live = { nationalIntensity, intensityHistory, nationalMix, regional, elexonFuel, airQuality, geo, regionForOutcode, airAt };
})();
