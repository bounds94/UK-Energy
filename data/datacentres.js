// UK data centres: hand-compiled list for this map. Keep it as plain data so it is easy to correct.
// Fields: [name, operator, type, itMW, lat, lon, status, town, cooling, pue, mwBasis, note]
//  type:    hyperscale | colocation | ai_hpc
//  status:  operating | construction | planned
//  itMW:    IT (server) power capacity in megawatts, from operator or press figures where available
//  cooling: air | adiabatic | evaporative | liquid | null (unknown: the type's default is used)
//  pue:     power usage effectiveness if the operator publishes one, otherwise null (type default)
//  mwBasis: "reported" (published figure, rounded) or "assumed" (no published figure: a placeholder)
// Positions are approximate (to roughly the site or estate), not exact building footprints.
window.UKE_DCS = [
  // ---- London Docklands
  ["Telehouse North", "Telehouse (KDDI)", "colocation", 9, 51.5112, 0.0008, "operating", "London Docklands", null, null, "reported", "One of the UK's main internet exchange points (LINX)."],
  ["Telehouse North Two", "Telehouse (KDDI)", "colocation", 18.5, 51.5118, 0.0020, "operating", "London Docklands", "adiabatic", null, "reported", ""],
  ["Telehouse East", "Telehouse (KDDI)", "colocation", 8, 51.5104, 0.0024, "operating", "London Docklands", null, null, "reported", ""],
  ["Telehouse West", "Telehouse (KDDI)", "colocation", 8, 51.5109, 0.0034, "operating", "London Docklands", null, null, "reported", ""],
  ["Telehouse South", "Telehouse (KDDI)", "colocation", 18, 51.5100, 0.0045, "operating", "London Docklands", null, null, "reported", ""],
  ["Global Switch London East", "Global Switch", "colocation", 40, 51.5096, -0.0021, "operating", "London Docklands", null, null, "reported", ""],
  ["Equinix LD8 (Harbour Exchange)", "Equinix", "colocation", 8, 51.4995, -0.0172, "operating", "London Docklands", null, null, "reported", ""],
  ["Digital Realty LON1/LON2 (Brick Lane)", "Digital Realty", "colocation", 10, 51.5248, -0.0716, "operating", "London", null, null, "reported", ""],
  // ---- West London, Park Royal, Hayes and Stockley Park
  ["Equinix LD7 (Park Royal)", "Equinix", "colocation", 10, 51.5293, -0.2725, "operating", "Park Royal", null, null, "reported", ""],
  ["Ark Union Park", "Ark Data Centres", "colocation", 100, 51.5043, -0.4358, "operating", "Hayes", "adiabatic", null, "reported", "Multi-building campus, still being built out."],
  ["Virtus LONDON2", "Virtus", "colocation", 13, 51.5062, -0.4180, "operating", "Hayes", null, null, "reported", ""],
  ["Virtus Stockley Park", "Virtus", "colocation", 40, 51.5128, -0.4462, "operating", "Stockley Park", null, null, "reported", "More capacity under construction on the same campus."],
  ["Iron Mountain LON-1", "Iron Mountain", "colocation", 27, 51.5208, -0.6182, "operating", "Slough", null, null, "reported", ""],
  // ---- Slough Trading Estate: one of the densest data-centre clusters in Europe
  ["Equinix Slough campus (LD4–LD11)", "Equinix", "colocation", 90, 51.5226, -0.6268, "operating", "Slough", null, null, "reported", "Several buildings combined. Hosts a large share of London's financial trading infrastructure."],
  ["Virtus Slough campus", "Virtus", "colocation", 50, 51.5240, -0.6225, "operating", "Slough", null, null, "reported", "Several buildings combined."],
  // ---- North and east of London
  ["Virtus LONDON1", "Virtus", "colocation", 11, 51.6643, -0.0318, "operating", "Enfield", null, null, "reported", ""],
  ["NTT Dagenham", "NTT Data", "colocation", 32, 51.5240, 0.1452, "operating", "Dagenham", null, null, "reported", ""],
  ["NTT Hemel Hempstead campus", "NTT Data", "colocation", 60, 51.7602, -0.4296, "operating", "Hemel Hempstead", null, null, "reported", "Several buildings combined."],
  ["Kao Data Harlow", "Kao Data", "colocation", 40, 51.7791, 0.1296, "operating", "Harlow", "adiabatic", 1.2, "reported", "Designed for high-density AI and research computing."],
  ["Google Waltham Cross", "Google", "hyperscale", 100, 51.6882, -0.0331, "construction", "Waltham Cross", null, null, "assumed", "Google's first UK-owned data centre. Capacity not published: 100 MW is a placeholder."],
  ["Nscale Loughton", "Nscale", "ai_hpc", 90, 51.6463, 0.0662, "construction", "Loughton", "liquid", null, "reported", "AI supercomputer site."],
  ["Equinix South Mimms", "Equinix", "hyperscale", 200, 51.6935, -0.2290, "planned", "South Mimms", null, null, "assumed", "Green Belt campus given planning approval. Capacity is a placeholder."],
  // ---- South and south-west England
  ["Ark Cody Park", "Ark Data Centres", "colocation", 40, 51.2818, -0.7748, "operating", "Farnborough", null, null, "reported", "Includes Crown Hosting (government) space."],
  ["Ark Spring Park", "Ark Data Centres", "colocation", 45, 51.4318, -2.1832, "operating", "Corsham", null, null, "reported", "Includes Crown Hosting (government) space."],
  ["Culham AI Growth Zone", "UKAEA / partners", "ai_hpc", 100, 51.6585, -1.2312, "planned", "Culham", null, null, "reported", "Government AI Growth Zone. First phase shown; could grow to around 500 MW."],
  ["Isambard-AI", "University of Bristol", "ai_hpc", 5, 51.5012, -2.4893, "operating", "Bristol", "liquid", null, "reported", "National AI supercomputer, opened 2025."],
  // ---- Wales
  ["Vantage CWL1 (Imperial Park)", "Vantage Data Centres", "hyperscale", 148, 51.5588, -3.0497, "operating", "Newport", null, null, "reported", "Former Next Generation Data site. Full planned campus shown; not all of it is built yet."],
  // ---- Midlands and north of England
  ["Equinix Manchester campus (MA1–MA5)", "Equinix", "colocation", 25, 53.4632, -2.3205, "operating", "Manchester", null, null, "reported", "Several sites combined."],
  ["Teledata Manchester", "Teledata", "colocation", 3, 53.3923, -2.2848, "operating", "Wythenshawe", null, null, "reported", ""],
  ["aql Salem Church", "aql", "colocation", 1.5, 53.7946, -1.5372, "operating", "Leeds", null, null, "reported", "Leeds internet exchange point."],
  ["Hartree Centre", "STFC", "ai_hpc", 2, 53.3442, -2.6392, "operating", "Daresbury", "liquid", null, "reported", "Government research supercomputing."],
  ["Microsoft Eggborough", "Microsoft", "hyperscale", 200, 53.7118, -1.1283, "planned", "Eggborough", null, null, "assumed", "Former coal power station site. Capacity is a placeholder."],
  ["Blackpool Silicon Sands", "Blackpool Council / partners", "hyperscale", 100, 53.7718, -3.0291, "planned", "Blackpool", null, null, "assumed", "Data-centre zone next to a transatlantic cable landing. Capacity is a placeholder."],
  // ---- North-east England
  ["QTS Cambois", "QTS (Blackstone)", "hyperscale", 500, 55.1532, -1.5248, "planned", "Cambois, Blyth", null, null, "assumed", "Former Britishvolt site; part of the North East AI Growth Zone. Capacity is a placeholder."],
  ["Nscale Cobalt Park", "Nscale / OpenAI (Stargate UK)", "ai_hpc", 50, 55.0228, -1.5192, "construction", "North Tyneside", "liquid", null, "reported", "First phase shown; could reach about 90 MW."],
  ["Teesside AI Growth Zone", "Teesworks / partners", "ai_hpc", 500, 54.6178, -1.1252, "planned", "Redcar", null, null, "assumed", "Announced AI Growth Zone. Capacity is a placeholder."],
  // ---- Scotland
  ["Pulsant Edinburgh South Gyle", "Pulsant", "colocation", 3, 55.9328, -3.2998, "operating", "Edinburgh", null, null, "reported", ""],
  ["Edinburgh Advanced Computing Facility", "University of Edinburgh (EPCC)", "ai_hpc", 6, 55.8641, -3.2012, "operating", "Easter Bush", "liquid", null, "reported", "Home of ARCHER2, the national supercomputer."],
  ["DataVita Fortis", "DataVita", "colocation", 10, 55.8532, -3.9478, "operating", "Airdrie", null, null, "reported", ""],
];
