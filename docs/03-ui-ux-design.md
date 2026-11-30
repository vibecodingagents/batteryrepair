# 03 — UI/UX and page design

## Visual direction
Professional EV engineering and automotive service brand. Clean, modern, trustworthy rather than a generic repair directory. Proposed palette: deep green #12382C, primary action #15803D, graphite #17212B, neutral surface #F5F7F6, white #FFFFFF, warning amber #B45309, error red #B91C1C. Check contrast for every foreground/background pair; never use color alone for status. Use a modern sans-serif with licensed fonts, 16px base, responsive headings, 4/8px spacing system, restrained radius and shadows. Use actual approved product images and accurate alt text; avoid fake stock, certifications and review badges.

## Components
Global header, location/PIN selector, accessible search/autocomplete, vehicle selector, category tiles, product cards, breadcrumb, spec table, filters, compatibility status, quote CTA, repair stepper, timeline, upload field, consent checkbox, status badge with text, price summary, empty state, error alert, skeleton, tables with pagination, keyboard-operable dialogs, mobile sticky primary CTA (not obstructing content). Use reusable components and consistent labels. WCAG 2.2 AA is the design target; test keyboard, focus, contrast, accessible labels and screen readers.

## Home page — desktop and mobile
1. Header: logo, selected location, search, navigation, account/cart.
2. Hero: "EV Battery Repair & Replacement"; only state confirmed Bangalore availability if published. Two primary actions: Find My Battery and Book Repair. Secondary "Find spare parts".
3. Vehicle finder: category -> brand -> model -> year -> variant, with unknown option; need (repair, replace, parts, diagnostics). Never auto-select an unknown variant as verified.
4. Four main category cards: cars, scooters, bikes, e-rickshaws; extend as enabled.
5. Repair service cards and steps (request -> inspect -> quote -> approve -> test -> return).
6. Battery and spare-parts categories, verified popular models, products only when live.
7. Verified service-area list; show pickup/delivery only if available.
8. Fleet inquiry, safety/warranty information, FAQs and footer. No fake statistics.

Mobile: single-column hero, finder as stacked fields, touch targets at least 44 CSS px where possible, bottom primary CTA, collapsible product filter drawer. Avoid duplicate or conflicting CTAs.

## Public page templates
| Page | Required sections and actions |
|---|---|
| Repair hub/service | Description, supported categories, assessment workflow, safety limitations, active locations, booking CTA, real FAQs |
| State/city/area | Actual service coverage, service list, verified branch/contact/hours, map only if actual location, eligibility, booking CTA |
| Vehicle category/brand | Searchable model grid, available model years, discontinued status, filters, request missing model |
| Model/variant | Model name, source-backed specs or unknown, year/variant selector, repair eligibility, battery/parts tabs, compatibility notes, request quote, useful FAQ |
| Battery/parts listing | Search, categories, model filters, attributes, sort, availability, accessible pagination; retain query on back navigation |
| Product | Actual photos, SKU, price/quote state, stock, condition, verified specs, fitment evidence status, warranty/returns/shipping constraints, CTA |
| Booking / quote | Progressive steps: vehicle, issue/requirements, location, contact, review, privacy/referral choices; confirmation/reference |
| Customer account | Vehicles, repair/order timeline, quote review, invoice/warranty downloads, privacy controls |

## Search results UX
Use tabs for Vehicles, Batteries, Spare Parts, Services. Autocomplete groups results, supports aliases and part numbers. Empty state offers category links or a request, never suggests a voltage-only substitute as compatible. When exact variant is unknown, display "Fitment verification required". Show precise reason why an item is quote-only or not deliverable. Keep service and delivery availability separate.

## Private portal layouts
Admin: sidebar with Dashboard, Leads, Repairs, Catalogue, Inventory, Orders, Locations, Vendors, Users, Content, Reports, Audit, Settings. Staff: job queue, calendar, inspections, parts requests. Vendor: scoped inbox, Accepted Leads, Follow-ups, Outcomes, Profile, Help. Customer: mobile-friendly status, quote and orders. All tables have server pagination, status filters, relevant date range, accessible action menu; all destructive or irreversible actions need confirmation. No vendor bulk export of PII.

## States and accessibility
Every page handles loading, no records, invalid filters, backend failure, unauthorized access and inactive records. Forms retain safe entered data on validation failures, explain errors near fields, announce success via live region, block double submission. Do not show private PII in URL, analytics events, client errors or notification previews. Use structured copy with INR formatting and Asia/Kolkata display timezone. Store UTC timestamps. Design for English initially; make labels translation-ready for Kannada and Hindi later.

## Analytics UI (v3)
Follow doc 16 for responsive Recharts-based analytics. Use the existing design tokens, accessible legends/tables, date/filter controls, previous-period comparison, source/freshness, zero vs missing distinction and scoped exports. Add consent controls to public UX; never block essential repair intake for declined analytics.

## V4 interface requirements
Customer launch login shows Google (when effective), email/password, forgot password, account creation and contextual guest continuation. No OTP tabs or resend controls until corresponding provider is effective. Account security shows verified methods and sessions. Privileged login supports mandatory TOTP. CRM Kanban has keyboard/list alternative, filters, lead timeline and task views. Integration cards show actual rollout status and scopes; settings wizard previews mapping and synthetic test before activation. Developer docs have accessible code and sandbox examples. Follow docs 29–49; no fake connected state, no real contact data in design fixtures.

Authentication Settings UI is specified in doc 50: grouped toggle cards, readiness badges, locked security requirements, pending-save and provider configuration feedback, mobile-friendly controls and audited changes.

## V4.2 ad UX
Add grouped admin monetization switches with desired/effective state, readiness, preview, locked exclusions, save/cancel and pause (doc 52). On eligible editorial pages, after intro or between substantive sections and optionally desktop sidebar, at most two ads initially. Clear ad/sponsored labels and disclosures; never beside booking/checkout CTA or before substantive content. No sticky mobile, interstitial or Auto ads initially. Responsive safe slots, no layout overflow or consent bypass (doc 53).
