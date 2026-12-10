/* Small dependency-free SVG charts with hover tooltips. */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const tip = () => document.getElementById("tooltip");

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const div = (cls, html, parent) => {
    const d = document.createElement("div");
    d.className = cls;
    if (html != null) d.innerHTML = html;
    if (parent) parent.appendChild(d);
    return d;
  };

  const fmtTime = (d) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const fmtNum = (v, dp = 0) => Number(v).toLocaleString("en-GB", { maximumFractionDigits: dp, minimumFractionDigits: dp });
  const fmtShort = (v) => (v >= 1000 ? fmtNum(v / 1000, v % 1000 ? 1 : 0) + "k" : fmtNum(v));
  const swatch = (c) => `<span class="swatch" style="background:${c}"></span>`;

  function showTip(html, evt) {
    const t = tip();
    t.innerHTML = html;
    t.hidden = false;
    const x = Math.min(evt.clientX + 14, window.innerWidth - t.offsetWidth - 8);
    const y = Math.min(evt.clientY + 14, window.innerHeight - t.offsetHeight - 8);
    t.style.left = Math.max(8, x) + "px";
    t.style.top = Math.max(8, y) + "px";
  }
  const hideTip = () => (tip().hidden = true);

  /**
   * Donut chart with a legend beside it.
   * slices: [{key, label, color, value}] (values are shares, any total)
   * center: {value, label}
   */
  function donut(container, { slices, center, unit = "%", title }) {
    container.innerHTML = "";
    const data = slices.filter((s) => s.value > 0);
    const total = data.reduce((a, s) => a + s.value, 0);
    if (!total) return;
    const S = 168, R = S / 2, r = R * 0.62, gapDeg = data.length > 1 ? 1.4 : 0;
    const wrap = div("donut", null, container);
    const svg = el("svg", { viewBox: `0 0 ${S} ${S}`, width: S, height: S, role: "img", "aria-label": title || "Share by source" }, wrap);
    const pt = (deg, rad) => [R + rad * Math.sin((deg * Math.PI) / 180), R - rad * Math.cos((deg * Math.PI) / 180)];
    let a0 = 0;
    const paths = [];
    for (const s of data) {
      const sweep = (s.value / total) * 360;
      const a1 = a0 + sweep;
      const g0 = a0 + gapDeg / 2, g1 = Math.max(g0 + 0.01, a1 - gapDeg / 2);
      const large = g1 - g0 > 180 ? 1 : 0;
      const [x0, y0] = pt(g0, R), [x1, y1] = pt(g1, R), [x2, y2] = pt(g1, r), [x3, y3] = pt(g0, r);
      const d = sweep >= 359.9
        ? `M${R},0A${R},${R} 0 1 1 ${R - 0.01},0ZM${R},${R - r}A${r},${r} 0 1 0 ${R + 0.01},${R - r}Z`
        : `M${x0},${y0}A${R},${R} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${r},${r} 0 ${large} 0 ${x3},${y3}Z`;
      const p = el("path", { d, fill: s.color, class: "slice", "fill-rule": "evenodd" }, svg);
      p.addEventListener("mousemove", (e) => { highlight(s.key); showTip(`${swatch(s.color)} ${s.label}: <b>${fmtNum(s.value, 1)}${unit}</b>`, e); });
      p.addEventListener("mouseleave", () => { highlight(null); hideTip(); });
      paths.push([s.key, p]);
      a0 = a1;
    }
    if (center) {
      const c = div("donut-center", `<b>${center.value}</b><span>${center.label}</span>`);
      wrap.appendChild(c);
    }
    const list = document.createElement("ul");
    list.className = "donut-legend";
    list.innerHTML = data
      .slice()
      .sort((a, b) => b.value - a.value)
      .map((s) => `<li data-k="${s.key}">${s.icon || swatch(s.color)}<span class="l">${s.label}</span><span class="v">${fmtNum(s.value, 1)}${unit}</span></li>`)
      .join("");
    container.appendChild(list);
    function highlight(key) {
      paths.forEach(([k, p]) => p.classList.toggle("dim", key != null && k !== key));
      list.querySelectorAll("li").forEach((li) => li.classList.toggle("on", li.dataset.k === key));
    }
    list.addEventListener("mouseover", (e) => { const li = e.target.closest("li"); if (li) highlight(li.dataset.k); });
    list.addEventListener("mouseleave", () => highlight(null));
  }

  /**
   * Stacked area chart over time, with a legend.
   * series: [{label, color, values: [number per time]}] bottom -> top; times: [Date]
   */
  function stackedArea(container, { title, times, series, unit, height = 200 }) {
    container.innerHTML = "";
    if (!times.length) return;
    div("title", title, container);
    const W = Math.max(280, container.clientWidth - 20 || 320), H = height, L = 38, R = 8, T = 10, B = 22;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": title }, container);
    const totals = times.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0));
    const max = niceMax(Math.max(...totals));
    const x = (i) => L + (i / (times.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    axes(svg, { W, H, L, R, T, B, max, y, times, x, unit });

    const base = times.map(() => 0);
    for (const s of series) {
      const top = base.map((b, i) => b + Math.max(0, s.values[i] || 0));
      let d = "M" + x(0) + "," + y(top[0]);
      for (let i = 1; i < times.length; i++) d += "L" + x(i) + "," + y(top[i]);
      for (let i = times.length - 1; i >= 0; i--) d += "L" + x(i) + "," + y(base[i]);
      el("path", { d: d + "Z", fill: s.color, stroke: "rgba(255,255,255,.9)", "stroke-width": 1, "stroke-linejoin": "round" }, svg);
      top.forEach((v, i) => (base[i] = v));
    }
    el("path", { d: totals.map((v, i) => (i ? "L" : "M") + x(i) + "," + y(v)).join(""), fill: "none", stroke: "#14201a", "stroke-width": 1.5, opacity: 0.55 }, svg);

    crosshair(svg, { W, H, L, R, T, B, times, x }, (i) => {
      const rows = series
        .slice()
        .reverse()
        .filter((s) => (s.values[i] || 0) > 0)
        .map((s) => `<div class="tt-row">${swatch(s.color)}${s.label}<b>${fmtNum(s.values[i])} ${unit}</b></div>`)
        .join("");
      return `<div class="tt-head">${fmtTime(times[i])} · ${fmtNum(totals[i])} ${unit}</div>${rows}`;
    });

    div("chart-legend", series.slice().reverse().map((s) => `<span>${swatch(s.color)}${s.label}</span>`).join(""), container);
  }

  /** Line chart over time with min/max callouts. points: [{t, v}] */
  function line(container, { title, points, unit, color = "#14201a", height = 150, colorFor }) {
    container.innerHTML = "";
    if (!points.length) return;
    div("title", title, container);
    const W = Math.max(280, container.clientWidth - 20 || 320), H = height, L = 38, R = 8, T = 18, B = 22;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": title }, container);
    const max = niceMax(Math.max(...points.map((p) => p.v)));
    const times = points.map((p) => p.t);
    const x = (i) => L + (i / Math.max(1, points.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    axes(svg, { W, H, L, R, T, B, max, y, times, x, unit });

    const id = "g" + Math.random().toString(36).slice(2);
    const defs = el("defs", {}, svg);
    const grad = el("linearGradient", { id, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.22 }, grad);
    el("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }, grad);
    const linePath = points.map((p, i) => (i ? "L" : "M") + x(i) + "," + y(p.v)).join("");
    el("path", { d: linePath + `L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`, fill: `url(#${id})` }, svg);
    el("path", { d: linePath, fill: "none", stroke: color, "stroke-width": 2.25, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);

    // label the lowest and highest points
    const iMin = points.reduce((b, p, i) => (p.v < points[b].v ? i : b), 0);
    const iMax = points.reduce((b, p, i) => (p.v > points[b].v ? i : b), 0);
    for (const [i, lab] of [[iMin, "low"], [iMax, "high"]]) {
      el("circle", { cx: x(i), cy: y(points[i].v), r: 3.5, fill: "#fff", stroke: color, "stroke-width": 2 }, svg);
      const anchor = x(i) < L + 40 ? "start" : x(i) > W - 40 ? "end" : "middle";
      const t = el("text", { x: x(i), y: y(points[i].v) + (lab === "high" ? -8 : 15), "text-anchor": anchor, class: "callout" }, svg);
      t.textContent = `${lab} ${fmtNum(points[i].v)}`;
    }
    const last = points.length - 1;
    el("circle", { cx: x(last), cy: y(points[last].v), r: 5, fill: colorFor ? colorFor(points[last].v) : color, stroke: "#fff", "stroke-width": 2.5 }, svg);
    crosshair(svg, { W, H, L, R, T, B, times, x }, (i) => `<div class="tt-head">${fmtTime(times[i])}</div><b>${fmtNum(points[i].v)}</b> ${unit}`, (i) => y(points[i].v), color);
  }

  function axes(svg, { W, H, L, R, T, B, max, y, times, x, unit }) {
    const g = el("g", { class: "grid" }, svg);
    const ax = el("g", { class: "axis" }, svg);
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const v = max * f;
      el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), "stroke-width": 1, "stroke-dasharray": f ? "2 4" : null }, g);
      if (f === 0.25 || f === 0.75) continue;
      const t = el("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, ax);
      t.textContent = fmtShort(v);
    }
    // a tick every 6 hours of the window
    const n = times.length - 1, span = times[n] - times[0];
    const marks = [0, 0.25, 0.5, 0.75].map((f) => Math.round(f * n)).concat(n);
    for (const i of marks) {
      const t = el("text", { x: x(i), y: H - 5, "text-anchor": i === 0 ? "start" : i === n ? "end" : "middle" }, ax);
      t.textContent = i === n ? "now" : span > 20 * 3600e3 ? fmtTime(times[i]) : fmtTime(times[i]);
    }
  }

  function crosshair(svg, { W, H, L, R, T, B, times, x }, html, yAt, color = "#14201a") {
    const guide = el("line", { y1: T, y2: H - B, stroke: "#14201a", "stroke-width": 1, opacity: 0 }, svg);
    const dot = yAt ? el("circle", { r: 4.5, fill: color, stroke: "#fff", "stroke-width": 2, opacity: 0 }, svg) : null;
    const hit = el("rect", { x: L, y: 0, width: W - L - R, height: H, fill: "transparent" }, svg);
    const idx = (evt) => {
      const r = svg.getBoundingClientRect();
      const px = ((evt.clientX - r.left) / r.width) * W;
      return Math.max(0, Math.min(times.length - 1, Math.round(((px - L) / (W - L - R)) * (times.length - 1))));
    };
    hit.addEventListener("mousemove", (evt) => {
      const i = idx(evt);
      guide.setAttribute("x1", x(i));
      guide.setAttribute("x2", x(i));
      guide.setAttribute("opacity", 0.45);
      if (dot) {
        dot.setAttribute("cx", x(i));
        dot.setAttribute("cy", yAt(i));
        dot.setAttribute("opacity", 1);
      }
      showTip(html(i), evt);
    });
    hit.addEventListener("mouseleave", () => {
      guide.setAttribute("opacity", 0);
      if (dot) dot.setAttribute("opacity", 0);
      hideTip();
    });
  }

  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }

  window.UKE.charts = { donut, stackedArea, line, showTip, hideTip };
})();
