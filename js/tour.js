/* Guided tour: runs on every load (add ?notour to the address to skip it).
   The page is softly blurred and dimmed, with a clear "window" over the part being explained. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const phone = () => window.matchMedia("(max-width: 900px)").matches;
  const app = () => (window.UKE && window.UKE.app) || {};

  // union of several elements' boxes, so a step can highlight a group (e.g. all region labels)
  function unionRect(els) {
    let r = null;
    for (const el of els) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (!r) r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      else { r.left = Math.min(r.left, b.left); r.top = Math.min(r.top, b.top); r.right = Math.max(r.right, b.right); r.bottom = Math.max(r.bottom, b.bottom); }
    }
    return r && { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top };
  }
  const box = (...sels) => () => unionRect(sels.flatMap((s) => [...document.querySelectorAll(s)]));
  const visibleMapLabels = () => unionRect([...document.querySelectorAll("#map-overview .overview-label")]);

  let openedPanel = false;
  const STEPS = [
    {
      title: "Welcome to the UK Energy Map",
      body: "See where Britain's electricity is coming from right now: which regions are running on renewables, where the power stations are, and how clean the grid is. This quick tour shows you around. It takes about a minute.",
    },
    {
      only: "desktop", target: box(".topbar > .tabs"),
      title: "Two ways to look",
      body: "<b>Overview</b> shows the whole country at a glance. <b>Explore map</b> is a full map you can drag and zoom right down to street level to find individual power stations.",
    },
    {
      target: () => box(phone() ? ".topbar" : ".gsearch")(), pad: 6,
      title: "Search anywhere",
      body: "Type a postcode, town, city or power station name. You'll get the live energy mix and air quality for that place, plus the power stations nearby. Tip: press <kbd>/</kbd> to jump here.",
      phoneBody: "Type a postcode, town, city or power station to see the live mix, air quality and nearby power stations. The <b>☰</b> button on the left opens filters and layers.",
    },
    {
      target: box(".heatbar-inner"), pad: 6,
      title: "Heat map",
      body: "Tap the button to colour the map by region. Use the arrow next to it to choose what to show: <b>green vs fossil</b> right now, <b>what's built</b> in each area, <b>carbon intensity</b> or <b>air quality</b>.",
    },
    {
      only: "desktop", target: box("#rail"), pad: 4,
      title: "Energy types",
      body: "One coloured icon per type of power station: greens for renewables, blue for hydro, yellow for nuclear, black for coal and reds for gas and oil. Click an icon to hide or show that type on the map and in the heat map.",
    },
    {
      only: "desktop", target: box("#handle-sidebar"), pad: 6,
      title: "All the filters",
      body: "This arrow opens the full filter panel: quick buttons like <b>Green only</b>, heat map opacity, minimum station size, closed stations and extra map layers. Click it again to tuck it away.",
    },
    {
      target: visibleMapLabels, pad: 28,
      title: "The map",
      body: "Each region shows its renewable share right now. Dots are power stations, sized by how much they can produce. Hover over or click a region or a dot for details. Scroll to zoom in a little and drag to move around; <b>Whole UK</b> takes you back.",
      phoneBody: "Each region shows its renewable share right now. Dots are power stations, sized by how much they can produce. Tap a region or a dot for details. Pinch to zoom in a little and drag to move around.",
    },
    {
      target: box("#legend-btn"), pad: 6,
      title: "Map key",
      body: "Not sure what a colour means? Open the key to see every energy type, or the colour scale when the heat map is on.",
    },
    {
      only: "desktop", target: box("#handle-panel"), pad: 6,
      title: "Live overview",
      body: "The <b>Overview</b> tab on the right edge opens the live numbers. Let's open it for a look…",
    },
    {
      only: "desktop", target: box("#panel"), pad: 0, card: "left",
      enter() { if (document.body.classList.contains("hide-panel")) { app().togglePanel("panel"); openedPanel = true; return 420; } },
      leave() { if (openedPanel && !document.body.classList.contains("hide-panel")) app().togglePanel("panel"); openedPanel = false; },
      title: "What the grid is doing now",
      body: "The renewable share and carbon intensity, a breakdown of the generation mix, the last 24 hours, live output by fuel and a league table of regions. Scroll the panel to see it all.",
    },
    {
      only: "phone", target: box("#sheet-peek"), pad: 0,
      title: "Live overview",
      body: "The bar at the bottom shows the renewable share and carbon intensity right now. Tap it or swipe up for charts, the generation mix and regions. Switch between <b>Overview</b> and <b>Explore</b> here too.",
    },
    {
      only: "desktop", target: box("#status", "#refresh"), pad: 6,
      title: "Always up to date",
      body: "Figures refresh by themselves every 5 minutes. The time shows when they last updated; the button fetches them straight away.",
    },
    {
      optional: true, target: () => (phone() ? null : box("#tour-btn")()), pad: 6,
      title: "You're all set",
      body: "Replay this tour any time with the <b>?</b> button.",
      phoneBody: "Replay this tour any time with <b>Take the tour again</b> at the bottom of the <b>☰</b> filters menu.",
    },
  ];

  let root, panes, ring, card, steps, i, lastFocus, timer, measureTimer;

  function build() {
    root = document.createElement("div");
    root.className = "tour";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "tour-title");
    root.innerHTML = `
      <div class="tour-pane"></div><div class="tour-pane"></div><div class="tour-pane"></div><div class="tour-pane"></div>
      <div class="tour-ring" aria-hidden="true"></div>
      <div class="tour-card">
        <div class="tour-top"><span class="tour-count" id="tour-count"></span>
          <button type="button" class="tour-skip" data-act="skip">Skip tour</button></div>
        <h2 id="tour-title"></h2>
        <p id="tour-body"></p>
        <div class="tour-foot">
          <div class="tour-dots" aria-hidden="true"></div>
          <div class="tour-nav">
            <button type="button" class="tour-back" data-act="back">Back</button>
            <button type="button" class="tour-next" data-act="next">Next</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(root);
    panes = [...root.querySelectorAll(".tour-pane")];
    ring = root.querySelector(".tour-ring");
    card = root.querySelector(".tour-card");
    root.addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "skip") end();
      else if (act === "next") go(i + 1);
      else if (act === "back") go(i - 1);
    });
    root.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
  }

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); end(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); go(i + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(i - 1); }
    else if (e.key === "Tab") {
      // keep keyboard focus inside the tour card
      const f = [...card.querySelectorAll("button:not([hidden])")];
      const k = f.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && k === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }
  function onResize() { clearTimeout(measureTimer); measureTimer = setTimeout(place, 120); }

  function start() {
    if (root) return;
    const a = app();
    if (a.state && a.state.view !== "overview" && a.setView) a.setView("overview");
    if (phone()) { document.body.classList.remove("show-sidebar", "show-legend"); a.setSheet && a.setSheet(false); }
    const mode = phone() ? "phone" : "desktop";
    steps = STEPS.filter((s) => !s.only || s.only === mode);
    lastFocus = document.activeElement;
    i = null;
    build();
    requestAnimationFrame(() => root.classList.add("on"));
    go(0);
  }

  function end() {
    if (!root) return;
    const s = steps[i];
    if (s && s.leave) s.leave();
    clearTimeout(timer);
    window.removeEventListener("resize", onResize);
    root.classList.remove("on");
    const r = root;
    root = null;
    setTimeout(() => r.remove(), 260);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function go(n) {
    if (n < 0) return;
    if (n >= steps.length) return end();
    const prev = steps[i];
    const dir = i == null || n >= i ? 1 : -1;
    if (prev && prev !== steps[n] && prev.leave) prev.leave();
    i = n;
    const s = steps[i];
    const wait = (s.enter && s.enter()) || 0;
    // skip steps whose target isn't on screen (e.g. map labels while data loads)
    if (s.target && !s.optional && !wait && !s.target()) return go(n + dir);
    const isLast = i === steps.length - 1;
    root.querySelector("#tour-count").textContent = `${i + 1} of ${steps.length}`;
    root.querySelector("#tour-title").textContent = s.title;
    root.querySelector("#tour-body").innerHTML = (phone() && s.phoneBody) || s.body;
    root.querySelector(".tour-back").hidden = i === 0;
    root.querySelector(".tour-next").textContent = i === 0 ? "Show me around" : isLast ? "Start exploring" : "Next";
    root.querySelector(".tour-skip").hidden = isLast;
    root.querySelector(".tour-dots").innerHTML = steps.map((_, k) => `<i class="${k === i ? "on" : k < i ? "done" : ""}"></i>`).join("");
    card.classList.remove("swap");
    void card.offsetWidth;
    card.classList.add("swap");
    clearTimeout(timer);
    timer = setTimeout(() => { place(); root.querySelector(".tour-next").focus({ preventScroll: true }); }, wait);
    if (wait) place(true);
  }

  // position the clear window, the ring and the card
  function place(holdHole) {
    if (!root) return;
    const s = steps[i];
    const W = window.innerWidth, H = window.innerHeight;
    let r = !holdHole && s.target ? s.target() : null;
    const pad = s.pad == null ? 10 : s.pad;
    let hole;
    if (r) {
      hole = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad) };
      hole.w = Math.min(W, r.x + r.w + pad) - hole.x;
      hole.h = Math.min(H, r.y + r.h + pad) - hole.y;
    } else {
      hole = { x: W / 2, y: H / 2, w: 0, h: 0 };
    }
    const cw = card.offsetWidth, ch = card.offsetHeight, m = 14;
    // a big target with no room for the card above or below (the map on a phone):
    // trim the window on whichever side has more room, so the card fits there
    if (r && hole.w > W - cw - 3 * m && hole.y < ch + 2 * m && H - hole.y - hole.h < ch + 2 * m) {
      if (hole.y >= H - hole.y - hole.h) { const t = ch + 2 * m; hole.h = Math.max(80, hole.y + hole.h - t); hole.y = t; }
      else hole.h = Math.max(80, H - ch - 2 * m - hole.y);
    }
    const [top, right, bottom, left] = panes;
    Object.assign(top.style, { left: "0px", top: "0px", width: W + "px", height: hole.y + "px" });
    Object.assign(bottom.style, { left: "0px", top: hole.y + hole.h + "px", width: W + "px", height: Math.max(0, H - hole.y - hole.h) + "px" });
    Object.assign(left.style, { left: "0px", top: hole.y + "px", width: hole.x + "px", height: hole.h + "px" });
    Object.assign(right.style, { left: hole.x + hole.w + "px", top: hole.y + "px", width: Math.max(0, W - hole.x - hole.w) + "px", height: hole.h + "px" });
    Object.assign(ring.style, { left: hole.x + "px", top: hole.y + "px", width: hole.w + "px", height: hole.h + "px" });
    ring.classList.toggle("on", !!r);

    // card: below, above, beside, or centred when there's nothing to point at
    let x, y;
    if (!r) { x = (W - cw) / 2; y = (H - ch) / 2; }
    else {
      const spots = {
        below: () => hole.y + hole.h + m + ch <= H - m && [hole.x + hole.w / 2 - cw / 2, hole.y + hole.h + m],
        above: () => hole.y - m - ch >= m && [hole.x + hole.w / 2 - cw / 2, hole.y - m - ch],
        right: () => hole.x + hole.w + m + cw <= W - m && [hole.x + hole.w + m, hole.y + hole.h / 2 - ch / 2],
        left: () => hole.x - m - cw >= m && [hole.x - m - cw, hole.y + hole.h / 2 - ch / 2],
      };
      const order = s.card ? [s.card, "below", "above", "right", "left"] : ["below", "above", "right", "left"];
      let p = null;
      for (const k of order) { p = spots[k](); if (p) break; }
      if (!p) p = [(W - cw) / 2, H - ch - m]; // nowhere free: sit at the bottom
      [x, y] = p;
    }
    card.style.left = Math.round(Math.max(m, Math.min(W - cw - m, x))) + "px";
    card.style.top = Math.round(Math.max(m, Math.min(H - ch - m, y))) + "px";
  }

  // replay buttons
  const replay = () => { document.body.classList.remove("show-sidebar"); setTimeout(start, 50); };
  $("#tour-btn") && $("#tour-btn").addEventListener("click", replay);
  $("#tour-link") && $("#tour-link").addEventListener("click", replay);

  // start on every load, once the map has drawn
  if (!/[?&]notour\b/.test(location.search)) {
    const go0 = () => setTimeout(start, 700);
    if (document.readyState === "complete") go0(); else window.addEventListener("load", go0);
  }
  window.UKE = window.UKE || {};
  window.UKE.tour = { start, end };
})();
