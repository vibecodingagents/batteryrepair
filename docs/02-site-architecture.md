# 02 — Site architecture, sitemap and URL contracts

## Canonical routes
Use lowercase, hyphenated segments, no trailing slash except root. All location records use unique stable slugs within their parent. Alias `/karnataka/bengaluru` and descendants to canonical `/karnataka/bangalore` only when the target exists. Reserved root slugs cannot be assigned to states. Never silently send unknown states/cities to Bangalore. For missing/draft locations return 404; separate coverage inquiry for users outside service areas.

```text
/
├── battery-repair
│   ├── electric-car
│   ├── electric-scooter
│   ├── electric-bike
│   ├── e-rickshaw
│   ├── electric-auto
│   ├── electric-cycle
│   ├── electric-commercial-vehicle
│   ├── battery-diagnostics
│   ├── battery-replacement
│   └── battery-refurbishment
├── locations                       # all enabled states/cities; not duplicate landing pages
├── [state]                         # e.g. karnataka
│   └── [city]                      # e.g. bangalore
│       ├── [service]               # e.g. electric-scooter-battery-repair
│       └── areas
│           └── [area]              # e.g. whitefield
├── vehicles
│   └── [category]                  # electric-cars, electric-scooters, electric-bikes,
│       └── [brand]                 # e-rickshaws, electric-autos, electric-cycles,
│           └── [model]             # commercial-evs
│               └── [variant]       # publish only if useful distinct data
├── batteries
│   └── [category]                  # electric-car-batteries, electric-scooter-batteries,
│                                    # electric-bike-batteries, e-rickshaw-batteries,
│                                    # lithium-ion-batteries, lifepo4-batteries,
│                                    # lead-acid-batteries, refurbished-batteries
├── spare-parts
│   └── [category]                  # battery-management-systems, battery-cells,
│                                    # battery-modules, battery-chargers, battery-connectors,
│                                    # battery-enclosures, sensors, contactors, fuses,
│                                    # wiring-harnesses, dc-dc-converters, cooling-systems
├── products/[product-slug]          # one canonical product URL regardless of category/city
├── find-my-battery
├── search
├── book-repair
├── request-quote
├── track-repair                     # verification entry; no public job details
├── fleet-services
├── battery-exchange
├── cart
├── checkout
├── my-account/{vehicles,repairs,quotes,orders,invoices,warranties,privacy}
├── admin/{catalogue,locations,inventory,orders,repairs,leads,vendors,users,content,reports,settings,audit}
├── staff/{jobs,inspections,parts,calendar}
├── vendor/{dashboard,leads,profile,settings,help}
├── login / register / verify / forgot-password / reset-password
├── developers/{docs,api,webhooks,mcp,sandbox,changelog,status}
├── blog/[slug]
├── about-us
├── contact-us
├── warranty
├── shipping-policy
├── return-policy
├── privacy-policy
└── terms-and-conditions
```
Astro file-based routes under `src/pages` define URLs. Use explicit `.astro` pages and `.ts` API endpoints; use layouts for page families without adding URL segments. Use explicit static segments for reserved routes; validate `[state]`, `[city]`, `[service]` and `[area]` against database records and availability. Service slug mapping is explicit rather than string-concatenated. No wildcard path returns a generic 200.

## Initial location seed (draft, proposed only)
Karnataka > Bangalore. Example nine areas: Whitefield, Electronic City, Marathahalli, Koramangala, HSR Layout, Yelahanka, Hebbal, Jayanagar, Rajajinagar. No assumed exact PIN coverage, addresses or onsite availability. Other draft Karnataka cities: Mysore, Mangalore, Hubli. Future draft states: Tamil Nadu (Chennai, Coimbatore, Madurai), Maharashtra (Mumbai, Pune, Nagpur), Telangana (Hyderabad), Delhi, and other states/UTs when verified. Seed via admin/import, not separate code directories for each location. Region, branch and service-specific coverage are distinct records.

## Visual sitemap
```mermaid
graph TD
 H[Home] --> R[Repair services]
 H --> L[Locations]
 H --> V[Vehicle catalogue]
 H --> B[Batteries]
 H --> P[Spare parts]
 H --> F[Find my battery]
 L --> S[State] --> C[City] --> LS[Local service]
 C --> A[Service area]
 V --> VC[Category] --> VB[Brand] --> VM[Model] --> VV[Variant]
 B --> PD[Canonical product]
 P --> PD
 VV --> PD
 R --> BOOK[Repair booking / quote]
 LS --> BOOK
 PD --> CART[Verified checkout / quote]
 BOOK --> ACC[Verified customer account]
 BOOK --> ADM[Private admin intake]
 ADM --> STAFF[Technician jobs]
 ADM --> VENDOR[Private vendor referral]
```

## URL map and navigation
| Page | Path example | Parent | Placement | Priority |
|---|---|---|---|---|
| Home | `/` | — | Logo | P0 |
| Repair | `/battery-repair` | Home | Header | P0 |
| City | `/karnataka/bangalore` | Karnataka | Location selector | P0 |
| Local service | `/karnataka/bangalore/electric-scooter-battery-repair` | City | Context links | P0 |
| Vehicle model | `/vehicles/electric-scooters/ather/450x` | Ather | Vehicle finder | P0 |
| Product | `/products/example-sku` | Store category | Search/category | P0 |
| Finder | `/find-my-battery` | Home | Hero and nav | P0 |
| Booking | `/book-repair` | Repair | Primary CTA | P0 |
| Store | `/batteries`, `/spare-parts` | Home | Header | P0 |
| Vendor portal | `/vendor/leads` | Vendor dashboard | Private | P0 |
| Cart/checkout | `/cart`, `/checkout` | Store | Header icon | P1 |
| Blog | `/blog` | Home | Footer | P1 |

Header: logo, Repair, Buy Batteries, Spare Parts, Vehicles, Locations, Book Repair CTA; search/location/account/cart utility controls. Mobile hamburger, accessible drawers, no horizontal scrolling. Footer: Services, Shop, Company, Support, Legal, optional partner login (not partner listings). Internal portals use their own authenticated navigation.

Breadcrumbs mirror state/city and category/brand/model hierarchy. Products use one stable primary category breadcrumb; link to multiple category/model pages without duplicate product URLs. Every published page must have inbound links: repair hub -> local services, city -> active areas, model -> verified compatible products and supported services, product -> compatible models, blog -> useful related service. Avoid arbitrary cross-product combinations of city/model/part pages. Sitemap excludes draft, private and filtered URLs. See doc 12.

## Admin reporting routes (v3)
Add `/admin/analytics` and all report routes listed in doc 16, plus `/admin/settings/analytics` integration settings. These routes are authenticated and noindex. All public route templates must be included in the analytics route registry with explicit safe tracking or exclusion. Private roots must not load third-party tracking scripts.

## V3 implementation note
V3: use on-demand rendering for catalogue and location routes initially. Stable, verified content may be prerendered from a public-only build snapshot. Sitemap lists only published, canonical records. Do not make private routes static. See doc 25.

## V4 route extension
Reserve `developers`, `login`, `register`, `verify`, `forgot-password`, `reset-password` and other auth routes from state slug namespace. Add `/my-account/security`, `/admin/crm/{leads,contacts,companies,pipeline,quotations,tasks,calendar,communications,campaigns,reports,settings}`, `/admin/integrations/[provider]`, `/vendor/settings/integrations`, `/admin/settings/{api-clients,webhooks,mcp}`; existing admin lead/customer pages may share components or redirect to canonical CRM records. Public developer docs linked from footer; developer app/credential management authenticated and noindex. All auth, private portal, token/callback and integration management screens excluded from third-party analytics. MCP host is separately authenticated, not a public content page. See 29, 33, 41, 43, 46, 48.
