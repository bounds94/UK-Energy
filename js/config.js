/* Shared configuration: energy types, colours, regions and data sources. */
(function () {
  // group: renewable | lowcarbon | fossil | storage | other
  // Renewables are shades of green except hydro (blue); nuclear is yellow;
  // coal is black; other fossil fuels are shades of red.
  const TYPES = [
    { key: "wind_offshore",  label: "Wind (offshore)", group: "renewable", color: "#14532d" },
    { key: "wind_onshore",   label: "Wind (onshore)",  group: "renewable", color: "#16a34a" },
    { key: "solar",          label: "Solar",           group: "renewable", color: "#a3e635" },
    { key: "biomass",        label: "Biomass",         group: "renewable", color: "#65a30d" },
    { key: "marine",         label: "Wave & tidal",    group: "renewable", color: "#2dd4bf" },
    { key: "hydro",          label: "Hydro",           group: "renewable", color: "#2563eb" },
    { key: "nuclear",        label: "Nuclear",         group: "lowcarbon", color: "#facc15" },
    { key: "coal",           label: "Coal",            group: "fossil",    color: "#111111" },
    { key: "gas",            label: "Gas",             group: "fossil",    color: "#dc2626" },
    { key: "oil",            label: "Oil",             group: "fossil",    color: "#7f1d1d" },
    { key: "chp",            label: "Gas CHP",         group: "fossil",    color: "#f87171" },
    { key: "waste",          label: "Energy from waste", group: "fossil",  color: "#be185d" },
    { key: "pumped_storage", label: "Pumped storage",  group: "storage",   color: "#93c5fd" },
    { key: "battery",        label: "Battery & other storage", group: "storage", color: "#a78bfa" },
    { key: "other",          label: "Other",           group: "other",     color: "#9ca3af" },
  ];

  const GROUPS = [
    { key: "renewable", label: "Renewable" },
    { key: "lowcarbon", label: "Nuclear (low-carbon)" },
    { key: "fossil",    label: "Fossil & waste" },
    { key: "storage",   label: "Storage" },
    { key: "other",     label: "Other" },
  ];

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
    wind_onshore: '<path d="M12 9v13M8 22h8M12 9V2.5M12 9l-5.6 3.3M12 9l5.6 3.3"/><circle cx="12" cy="9" r="1.3"/>',
    wind_offshore: '<path d="M12 7v10M12 7V1.8M12 7l-4.8 2.8M12 7l4.8 2.8"/><circle cx="12" cy="7" r="1.2"/>' + WAVES(20),
    solar: '<path d="M5 6h14l2 8H3z"/><path d="M4 10h16M9.7 6l-.6 8M14.3 6l.6 8M12 14v5M8 20h8"/>',
    biomass: '<path d="M5 20c0-8.5 6-15 15-15 0 9.5-6.5 15-15 15z"/><path d="M5 20l7.5-7.5"/>',
    marine: WAVES(7) + WAVES(12.5) + WAVES(18),
    hydro: '<path d="M12 2.8c3.4 4.6 6.3 8 6.3 11.4a6.3 6.3 0 0 1-12.6 0C5.7 10.8 8.6 7.4 12 2.8z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
    nuclear: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="10" ry="3.8"/><ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(120 12 12)"/>',
    coal: '<path d="M3 17.5 6.5 10l5-3 5.5 2.5 4 6.5-3.5 4h-11z"/><path d="M11.5 7 10 13l-3.5 4.5M10 13l7 2.5"/>',
    gas: '<path d="M12 22c4 0 7-2.8 7-6.8 0-4.4-3.4-6.6-4.6-11.2-2 2-2.4 4.2-2.4 5.6-1.2-.9-2.2-2.3-2.4-4.1C6.3 8.2 5 11.6 5 15.2 5 19.2 8 22 12 22z"/><path d="M12 22c-1.7 0-3-1.3-3-3 0-1.9 1.6-3 3-5 1.4 2 3 3.1 3 5 0 1.7-1.3 3-3 3z"/>',
    oil: '<rect x="5.5" y="3" width="13" height="18" rx="2"/><path d="M5.5 8.5h13M5.5 15.5h13"/>',
    chp: '<path d="M3 21h18M4 21v-9l5 3v-3l5 3V4h4v17"/><path d="M8 18h2M12 18h2"/>',
    waste: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1.2 14h9.6L18 7M10 11v6M14 11v6"/>',
    pumped_storage: '<path d="M8 3.5v9M5.2 6.3 8 3.5l2.8 2.8M16 12.5v-9M13.2 9.7 16 12.5l2.8-2.8"/>' + WAVES(18.5),
    battery: '<rect x="2.5" y="7" width="17" height="10" rx="2.2"/><path d="M22 10.5v3M11.8 9l-2.3 3.2h3.2L10.4 15"/>',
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
  window.UKE = { TYPES, TYPE_BY_KEY, GROUPS, CI_FUELS, ELEXON_FUELS, REGIONS, API, AIR, ICONS, typeIcon };
})();
