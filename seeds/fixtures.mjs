/**
 * SYNTHETIC LOCAL FIXTURES ONLY (is_demo = 1). No real people, businesses,
 * addresses, phone numbers or verified operational claims. Every location is
 * DRAFT: Phase 0 publishes nothing. Emails use the reserved `.test` TLD.
 */
export const DEMO_PASSWORD = "Local-Demo-Only-2026!";

export const users = [
  {
    key: "admin",
    email: "admin@demo.batteryrepair.test",
    name: "Demo Admin",
    roles: [{ role: "super_admin" }],
  },
  {
    key: "catalogueAdmin",
    email: "catalogue@demo.batteryrepair.test",
    name: "Demo Catalogue Admin",
    roles: [{ role: "admin" }],
  },
  {
    key: "workshopAdmin",
    email: "workshop@demo.batteryrepair.test",
    name: "Demo Workshop Manager",
    roles: [{ role: "admin" }],
  },
  {
    key: "workshopReviewer",
    email: "reviewer@demo.batteryrepair.test",
    name: "Demo Workshop Reviewer",
    roles: [{ role: "admin" }],
  },
  {
    key: "staffA",
    email: "staff.a@demo.batteryrepair.test",
    name: "Demo Staff A",
    roles: [{ role: "staff", branch: "branchA" }],
  },
  {
    key: "staffB",
    email: "staff.b@demo.batteryrepair.test",
    name: "Demo Staff B",
    roles: [{ role: "technician", branch: "branchB" }],
  },
  {
    key: "customerA",
    email: "customer.a@demo.batteryrepair.test",
    name: "Demo Customer A",
    roles: [],
  },
  {
    key: "customerB",
    email: "customer.b@demo.batteryrepair.test",
    name: "Demo Customer B",
    roles: [],
  },
  {
    key: "suspended",
    email: "suspended@demo.batteryrepair.test",
    name: "Demo Suspended",
    roles: [],
    status: "suspended",
  },
];

export const states = [
  { key: "ka", name: "Karnataka", slug: "karnataka", type: "state" },
  { key: "tn", name: "Tamil Nadu", slug: "tamil-nadu", type: "state" },
  { key: "mh", name: "Maharashtra", slug: "maharashtra", type: "state" },
  { key: "tg", name: "Telangana", slug: "telangana", type: "state" },
  { key: "dl", name: "Delhi", slug: "delhi", type: "ut" },
];

export const cities = [
  { key: "blr", state: "ka", name: "Bangalore", slug: "bangalore" },
  { key: "mys", state: "ka", name: "Mysore", slug: "mysore" },
  { key: "mlr", state: "ka", name: "Mangalore", slug: "mangalore" },
  { key: "hbl", state: "ka", name: "Hubli", slug: "hubli" },
  { key: "che", state: "tn", name: "Chennai", slug: "chennai" },
  { key: "cbe", state: "tn", name: "Coimbatore", slug: "coimbatore" },
  { key: "mdu", state: "tn", name: "Madurai", slug: "madurai" },
  { key: "mum", state: "mh", name: "Mumbai", slug: "mumbai" },
  { key: "pune", state: "mh", name: "Pune", slug: "pune" },
  { key: "ngp", state: "mh", name: "Nagpur", slug: "nagpur" },
  { key: "hyd", state: "tg", name: "Hyderabad", slug: "hyderabad" },
  { key: "ndl", state: "dl", name: "New Delhi", slug: "new-delhi" },
];

export const areas = [
  ["Whitefield", "whitefield"],
  ["Electronic City", "electronic-city"],
  ["Marathahalli", "marathahalli"],
  ["Koramangala", "koramangala"],
  ["HSR Layout", "hsr-layout"],
  ["Yelahanka", "yelahanka"],
  ["Hebbal", "hebbal"],
  ["Jayanagar", "jayanagar"],
  ["Rajajinagar", "rajajinagar"],
].map(([name, slug]) => ({ city: "blr", name, slug }));

export const branches = [
  { key: "branchA", city: "blr", name: "Demo Branch A (synthetic)" },
  { key: "branchB", city: "blr", name: "Demo Branch B (synthetic)" },
];

// ---------------------------------------------------------------------------
// PUBLIC-CATALOGUE demo data. Fictional brands/models/products only; values
// are SYNTHETIC and must never be shown as real specifications. Demo rows are
// hidden in production by the repositories (is_demo = 1).
// ---------------------------------------------------------------------------
export const publishedDemo = {
  states: ["ka"],
  cities: ["blr"],
  areas: ["whitefield", "koramangala"],
};

export const cityAliases = [{ city: "blr", state: "ka", alias: "bengaluru" }];

const categoryService = [
  [
    "electric-car",
    "Electric car battery repair",
    "electric-car-battery-repair",
    "vc-electric-cars",
    "high_voltage",
  ],
  [
    "electric-scooter",
    "Electric scooter battery repair",
    "electric-scooter-battery-repair",
    "vc-electric-scooters",
    "high_voltage",
  ],
  [
    "electric-bike",
    "Electric bike battery repair",
    "electric-bike-battery-repair",
    "vc-electric-bikes",
    "high_voltage",
  ],
  [
    "e-rickshaw",
    "E-rickshaw battery repair",
    "e-rickshaw-battery-repair",
    "vc-e-rickshaws",
    "high_voltage",
  ],
  [
    "electric-auto",
    "Electric auto battery repair",
    "electric-auto-battery-repair",
    "vc-electric-autos",
    "high_voltage",
  ],
  [
    "electric-cycle",
    "Electric cycle battery repair",
    "electric-cycle-battery-repair",
    "vc-electric-cycles",
    "standard",
  ],
  [
    "electric-commercial-vehicle",
    "Commercial EV battery repair",
    "commercial-ev-battery-repair",
    "vc-commercial-evs",
    "high_voltage",
  ],
];
export const services = [
  ...categoryService.map(([slug, name, localSlug, categoryId, hazard]) => ({
    slug,
    name,
    localSlug,
    categoryId,
    hazard,
    summary: `DEMO CONTENT: professional assessment and repair of ${name.replace(" battery repair", "").toLowerCase()} battery packs by trained technicians. Not a real offer.`,
  })),
  {
    slug: "battery-diagnostics",
    name: "Battery diagnostics",
    localSlug: "battery-diagnostics",
    categoryId: null,
    hazard: "high_voltage",
    summary: "DEMO CONTENT: professional battery health assessment. Not a real offer.",
  },
  {
    slug: "battery-replacement",
    name: "Battery replacement",
    localSlug: "battery-replacement",
    categoryId: null,
    hazard: "high_voltage",
    summary: "DEMO CONTENT: replacement only after verified fitment. Not a real offer.",
  },
  {
    slug: "battery-refurbishment",
    name: "Battery refurbishment",
    localSlug: "battery-refurbishment",
    categoryId: null,
    hazard: "high_voltage",
    summary: "DEMO CONTENT: refurbishment where assessment allows. Not a real offer.",
  },
];
export const coverage = [
  { service: "electric-scooter", city: "blr", area: null, mode: "workshop" },
  { service: "battery-diagnostics", city: "blr", area: null, mode: "workshop" },
  { service: "electric-scooter", city: "blr", area: "whitefield", mode: "pickup" },
];

export const brands = [
  { key: "demo-motors", name: "Demo Motors (synthetic)" },
  { key: "example-ev", name: "Example EV Co (synthetic)" },
];
export const models = [
  {
    key: "sample-s1",
    brand: "demo-motors",
    category: "vc-electric-scooters",
    name: "Sample S1",
    lifecycle: "current",
    aliases: ["s1", "sample s one"],
  },
  {
    key: "sample-c5",
    brand: "demo-motors",
    category: "vc-electric-cars",
    name: "Sample C5",
    lifecycle: "unknown",
    aliases: ["c5"],
  },
  {
    key: "trial-t3",
    brand: "example-ev",
    category: "vc-e-rickshaws",
    name: "Trial T3",
    lifecycle: "discontinued",
    aliases: ["t3"],
  },
  {
    key: "draft-d9",
    brand: "example-ev",
    category: "vc-electric-scooters",
    name: "Draft D9",
    lifecycle: "unknown",
    aliases: [],
    draft: true,
  },
];
export const variants = [
  { key: "standard", model: "sample-s1", name: "Standard", yearFrom: 2023, yearTo: 2025 },
  { key: "long-range", model: "sample-s1", name: "Long Range", yearFrom: 2024, yearTo: null },
  { key: "base", model: "sample-c5", name: "Base", yearFrom: null, yearTo: null },
  { key: "cargo", model: "trial-t3", name: "Cargo", yearFrom: 2019, yearTo: 2021 },
];
export const specs = [
  {
    variant: "sample-s1/standard",
    role: "traction",
    voltageMv: 51200,
    capacityMah: 30000,
    energyWh: 1536,
    chemistry: "LFP (synthetic)",
    verified: true,
  },
  {
    variant: "sample-s1/long-range",
    role: "traction",
    voltageMv: null,
    capacityMah: null,
    energyWh: null,
    chemistry: null,
    verified: false,
  },
];
export const products = [
  {
    key: "pack48",
    sku: "DEMO-PACK-48",
    slug: "demo-48v-scooter-pack",
    name: "Demo 48V scooter traction pack (synthetic)",
    category: "pc-electric-scooter-batteries",
    risk: "high_voltage",
    sale: "installation_only",
    price: null,
    condition: "new",
    voltageMv: 51200,
    capacityMah: 30000,
    oem: "DM-S1-PK-0001",
  },
  {
    key: "charger",
    sku: "DEMO-CHG-1",
    slug: "demo-scooter-charger",
    name: "Demo scooter charger (synthetic)",
    category: "pc-battery-chargers",
    risk: "low",
    sale: "checkout",
    price: 249900,
    condition: "new",
    voltageMv: null,
    capacityMah: null,
    oem: null,
  },
  {
    key: "bms",
    sku: "DEMO-BMS-1",
    slug: "demo-bms-board",
    name: "Demo BMS board (synthetic)",
    category: "pc-battery-management-systems",
    risk: "medium",
    sale: "quote",
    price: null,
    condition: "new",
    voltageMv: null,
    capacityMah: null,
    oem: "DM-BMS-77",
  },
  {
    key: "hidden",
    sku: "DEMO-DRAFT-1",
    slug: "demo-draft-product",
    name: "Demo draft product (synthetic)",
    category: "pc-battery-cells",
    risk: "low",
    sale: "quote",
    price: null,
    condition: "new",
    voltageMv: null,
    capacityMah: null,
    oem: null,
    draft: true,
  },
];
export const fitments = [
  {
    product: "pack48",
    variant: "sample-s1/standard",
    status: "verified",
    reviewDueDays: 180,
    restrictions: "Professional installation only.",
  },
  {
    product: "pack48",
    variant: "sample-s1/long-range",
    status: "rejected",
    reviewDueDays: null,
    restrictions: null,
  },
  {
    product: "charger",
    variant: "sample-s1/standard",
    status: "pending",
    reviewDueDays: null,
    restrictions: null,
  },
  {
    product: "charger",
    variant: "sample-s1/long-range",
    status: "verified",
    reviewDueDays: -1,
    restrictions: null,
  },
  {
    product: "bms",
    variant: "sample-c5/base",
    status: "unknown",
    reviewDueDays: null,
    restrictions: null,
  },
];
