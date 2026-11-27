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
