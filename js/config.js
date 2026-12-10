/* Shared configuration: facility types, colours, estimate assumptions, regions and data sources. */
(function () {
  // Facility types. group: commercial | specialist
  const TYPES = [
    { key: "hyperscale", label: "Hyperscale & cloud", group: "commercial", color: "#4f46e5",
      short: "Huge sites run by, or built for, one big tech company to power its online services and cloud.",
      desc: "Very large sites built and run by one big tech company, such as Google, Microsoft or Amazon, or built by a developer and leased whole to one of them. They run the services people use every day (search, email, video streaming, online shopping, apps) and rent out computing power as \u201cthe cloud\u201d. They are usually the biggest buildings, often 50 to 100+ MW each, and are built where there is land and a strong grid connection.",
      use: "Search, email, streaming, apps, cloud computing" },
    { key: "colocation", label: "Colocation", group: "commercial", color: "#0891b2",
      short: "Shared sites: many companies rent space for their own servers, with power, cooling and connections provided.",
      desc: "Shared data centres. The operator provides the building, power, cooling, security and internet connections, and many customers rent space for their own servers: banks, retailers, broadband and phone companies, websites and public bodies. Most are around London and Slough, close to the financial markets and the internet exchange points where networks connect to each other.",
      use: "Banks and trading, telecoms, business IT, internet exchange" },
    { key: "ai_hpc",     label: "AI & supercomputing", group: "specialist", color: "#c026d3",
      short: "Built for very heavy computing: training and running AI models, and scientific research.",
      desc: "Built for very heavy computing: training and running AI models, and research such as weather and climate modelling, medicine and engineering simulation. They are packed with power-hungry chips (GPUs), draw far more power per rack than other data centres, run close to full power for long periods and often use liquid cooling. They include national research supercomputers and the government's new AI Growth Zones.",
      use: "AI training and use, climate and weather, science and medicine" },
  ];

  const GROUPS = [
    { key: "commercial", label: "Commercial" },
    { key: "specialist", label: "AI & research" },
  ];

  const STATUSES = {
    operating:    { label: "Operating" },
    construction: { label: "Under construction" },
    planned:      { label: "Planned" },
  };

  // ---- Estimation model: no UK data centre is required to publish its energy or water use,
  // so every figure on the map is an estimate built from the site's power capacity.
  //   energy (kWh/yr) = IT capacity x average load x PUE x 8,760 h
  //   water  (L/yr)   = IT capacity x average load x 8,760 h x WUE (litres per kWh of IT energy)
  const TYPE_DEFAULTS = {
    hyperscale: { load: 0.70, pue: 1.25, cooling: "adiabatic" },
    colocation: { load: 0.55, pue: 1.45, cooling: "adiabatic" },
    ai_hpc:     { load: 0.80, pue: 1.20, cooling: "liquid" },
  };
  const COOLING = {
    air:         { label: "Air / closed-loop dry coolers", wue: 0.05 },
    liquid:      { label: "Direct liquid cooling", wue: 0.10 },
    adiabatic:   { label: "Adiabatic (evaporative assist on hot days)", wue: 0.25 },
    evaporative: { label: "Evaporative cooling towers", wue: 1.8 },
  };
  const SCENARIOS = {
    typical:     { label: "Typical UK cooling", note: "each site's known or most likely cooling" },
    evaporative: { label: "Worst case: all evaporative", note: "every site uses evaporative towers" },
    dry:         { label: "Best case: all dry cooling", note: "every site uses closed-loop air cooling" },
  };
  const REF = {
    homeKWh: 2700,        // typical UK household electricity per year (Ofgem medium usage)
    homeLitres: 120000,   // typical UK household water per year (~330 litres a day)
    poolLitres: 2.5e6,    // Olympic swimming pool
    gridG: 125,           // GB grid average carbon intensity, gCO2/kWh (recent annual average)
  };

  // Fuel names used by the NESO Carbon Intensity API -> our colours.
  const CI_FUELS = {
    wind:    { label: "Wind",    color: "#16a34a", group: "renewable" },
    solar:   { label: "Solar",   color: "#a3e635", group: "renewable" },
    hydro:   { label: "Hydro",   color: "#2563eb", group: "renewable" },
    biomass: { label: "Biomass", color: "#65a30d", group: "renewable" },
    nuclear: { label: "Nuclear", color: "#facc15", group: "lowcarbon" },
    gas:     { label: "Gas",     color: "#dc2626", group: "fossil" },
    coal:    { label: "Coal",    color: "#111111", group: "fossil" },
    oil:     { label: "Oil",     color: "#7f1d1d", group: "fossil" },
    imports: { label: "Imports", color: "#64748b", group: "other" },
    other:   { label: "Other",   color: "#9ca3af", group: "other" },
  };

  // Elexon FUELINST fuel codes (transmission-metered output, MW).
  const ELEXON_FUELS = {
    WIND: { label: "Wind", color: "#16a34a", types: ["wind_onshore", "wind_offshore"] },
    NUCLEAR: { label: "Nuclear", color: "#facc15", types: ["nuclear"] },
    CCGT: { label: "Gas (CCGT)", color: "#dc2626", types: ["gas", "chp"] },
    OCGT: { label: "Gas (OCGT)", color: "#ef4444", types: [] },
    BIOMASS: { label: "Biomass", color: "#65a30d", types: ["biomass"] },
    NPSHYD: { label: "Hydro", color: "#2563eb", types: ["hydro"] },
    PS: { label: "Pumped storage", color: "#93c5fd", types: ["pumped_storage"] },
    COAL: { label: "Coal", color: "#111111", types: ["coal"] },
    OIL: { label: "Oil", color: "#7f1d1d", types: ["oil"] },
    OTHER: { label: "Other", color: "#9ca3af", types: [] },
    // interconnectors start with INT
  };

  const REGIONS = {
    0: "Northern Ireland",
    1: "North Scotland", 2: "South Scotland", 3: "North West England", 4: "North East England",
    5: "Yorkshire", 6: "North Wales & Merseyside", 7: "South Wales", 8: "West Midlands",
    9: "East Midlands", 10: "East England", 11: "South West England", 12: "South England",
    13: "London", 14: "South East England",
  };

  const API = {
    ci: "https://api.carbonintensity.org.uk",
    elexon: "https://data.elexon.co.uk/bmrs/api/v1",
    air: "https://air-quality-api.open-meteo.com/v1/air-quality",
  };

  const AIR = {
    european_aqi:     { label: "Air quality index (EAQI)", unit: "", stops: [0, 20, 40, 60, 80, 100] },
    pm2_5:            { label: "PM2.5", unit: "µg/m³", stops: [0, 5, 10, 20, 25, 50] },
    nitrogen_dioxide: { label: "Nitrogen dioxide (NO₂)", unit: "µg/m³", stops: [0, 10, 25, 40, 60, 100] },
    pm10:             { label: "PM10", unit: "µg/m³", stops: [0, 15, 20, 30, 45, 75] },
    ozone:            { label: "Ozone (O₃)", unit: "µg/m³", stops: [0, 50, 80, 100, 120, 160] },
    sulphur_dioxide:  { label: "Sulphur dioxide (SO₂)", unit: "µg/m³", stops: [0, 5, 10, 20, 40, 80] },
  };

  // Simple 24x24 line icons, one per energy type (drawn with stroke="currentColor").
  const WAVES = (y) => `<path d="M2 ${y}c1.7 0 1.7-1.6 3.3-1.6S7 ${y} 8.7 ${y}s1.6-1.6 3.3-1.6 1.7 1.6 3.3 1.6 1.7-1.6 3.4-1.6S20.3 ${y} 22 ${y}"/>`;
  const ICONS = {
    hyperscale: '<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/>',
    colocation: '<rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/><path d="M8 6.5h.01M8 17.5h.01M12 6.5h5M12 17.5h5"/>',
    ai_hpc: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
    other: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
  };

  // dark or light glyph so the icon stays legible on its own type colour
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  TYPES.forEach((t) => (t.ink = lum(t.color) > 0.35 ? "#14201a" : "#ffffff"));
  /** Round coloured chip with the type's icon. */
  const typeIcon = (key, size = 24) => {
    const t = TYPES.find((x) => x.key === key) || TYPES[TYPES.length - 1];
    return `<span class="type-icon" style="--c:${t.color};--ink:${t.ink};width:${size}px;height:${size}px" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[key] || ICONS.other}</svg></span>`;
  };

  const TYPE_BY_KEY = Object.fromEntries(TYPES.map((t) => [t.key, t]));
  window.UKE = { TYPES, TYPE_BY_KEY, GROUPS, STATUSES, TYPE_DEFAULTS, COOLING, SCENARIOS, REF, CI_FUELS, ELEXON_FUELS, REGIONS, API, AIR, ICONS, typeIcon };
})();
