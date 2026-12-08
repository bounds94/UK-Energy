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

  const TYPE_BY_KEY = Object.fromEntries(TYPES.map((t) => [t.key, t]));
  window.UKE = { TYPES, TYPE_BY_KEY, GROUPS, CI_FUELS, ELEXON_FUELS, REGIONS, API, AIR };
})();
