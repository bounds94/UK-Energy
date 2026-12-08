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

  const fmtTime = (d) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  function showTip(html, evt) {
    const t = tip();
    t.innerHTML = html;
    t.hidden = false;
    const x = Math.min(evt.clientX + 14, window.innerWidth - t.offsetWidth - 8);
    const y = Math.min(evt.clientY + 14, window.innerHeight - t.offsetHeight - 8);
    t.style.left = x + "px";
    t.style.top = y + "px";
  }
  const hideTip = () => (tip().hidden = true);

  /**
   * Stacked area chart over time.
   * series: [{key, label, color, values: [number per time]}] bottom -> top
   * times: [Date]
   */
  function stackedArea(container, { title, times, series, unit, height = 150 }) {
    container.innerHTML = "";
    if (!times.length) return;
    const head = document.createElement("div");
    head.className = "title";
    head.textContent = title;
    container.appendChild(head);

    const W = container.clientWidth || 320, H = height, L = 34, R = 4, T = 4, B = 18;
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
      el("path", { d: d + "Z", fill: s.color, stroke: "#fff", "stroke-width": 0.75, "stroke-linejoin": "round" }, svg);
      top.forEach((v, i) => (base[i] = v));
    }

    crosshair(svg, { W, H, L, R, T, B, times, x }, (i) => {
      const rows = series
        .slice()
        .reverse()
        .filter((s) => (s.values[i] || 0) > 0)
        .map((s) => `<div style="display:flex;gap:6px;align-items:center"><span class="swatch" style="background:${s.color}"></span>${s.label}<b style="margin-left:auto;padding-left:10px">${fmtNum(s.values[i])} ${unit}</b></div>`)
        .join("");
      return `<b>${fmtTime(times[i])}</b> · total ${fmtNum(totals[i])} ${unit}${rows}`;
    });
  }

  /** Single line chart over time. points: [{t, v}] */
  function line(container, { title, points, unit, color = "#1c1f1d", height = 110, colorFor }) {
    container.innerHTML = "";
    if (!points.length) return;
    const head = document.createElement("div");
    head.className = "title";
    head.textContent = title;
    container.appendChild(head);
    const W = container.clientWidth || 320, H = height, L = 34, R = 4, T = 6, B = 18;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": title }, container);
    const max = niceMax(Math.max(...points.map((p) => p.v)));
    const times = points.map((p) => p.t);
    const x = (i) => L + (i / Math.max(1, points.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    axes(svg, { W, H, L, R, T, B, max, y, times, x, unit });
    el("path", {
      d: points.map((p, i) => (i ? "L" : "M") + x(i) + "," + y(p.v)).join(""),
      fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round",
    }, svg);
    const last = points.length - 1;
    el("circle", { cx: x(last), cy: y(points[last].v), r: 4, fill: colorFor ? colorFor(points[last].v) : color, stroke: "#fff", "stroke-width": 2 }, svg);
    crosshair(svg, { W, H, L, R, T, B, times, x }, (i) => `<b>${fmtTime(times[i])}</b><br>${fmtNum(points[i].v)} ${unit}`, (i) => y(points[i].v));
  }

  function axes(svg, { W, H, L, R, T, B, max, y, times, x, unit }) {
    const g = el("g", { class: "grid" }, svg);
    const ax = el("g", { class: "axis" }, svg);
    for (const f of [0, 0.5, 1]) {
      const v = max * f;
      el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), "stroke-width": 1 }, g);
      const t = el("text", { x: L - 4, y: y(v) + 3, "text-anchor": "end" }, ax);
      t.textContent = fmtShort(v);
    }
    const n = times.length - 1;
    for (const i of [0, Math.round(n / 2), n]) {
      const t = el("text", { x: x(i), y: H - 4, "text-anchor": i === 0 ? "start" : i === n ? "end" : "middle" }, ax);
      t.textContent = i === n ? "now" : fmtTime(times[i]);
    }
    const u = el("text", { x: 0, y: T + 8 }, ax);
    u.textContent = unit;
  }

  function crosshair(svg, { W, H, L, R, T, B, times, x }, html, yAt) {
    const guide = el("line", { y1: T, y2: H - B, stroke: "#1c1f1d", "stroke-width": 1, opacity: 0 }, svg);
    const dot = yAt ? el("circle", { r: 4, fill: "#1c1f1d", stroke: "#fff", "stroke-width": 2, opacity: 0 }, svg) : null;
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
      guide.setAttribute("opacity", 0.5);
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
    for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  const fmtNum = (v) => Math.round(v).toLocaleString("en-GB");
  const fmtShort = (v) => (v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + "k" : Math.round(v) + "");

  window.UKE.charts = { stackedArea, line, showTip, hideTip };
})();
