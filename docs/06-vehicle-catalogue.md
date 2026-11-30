# 06 — Indian EV catalogue, battery specifications and fitment

## Goal
A national master database of electric cars, motorcycles, scooters, e-rickshaws, electric autos, cycles and commercial EVs, including discontinued models and revisions. It is a catalogue, not a claim of repairability or product availability. Maintain evidence for every published technical claim. Start with priority Indian-market models, then expand by verified data import; no promise of full coverage at launch.

## Seed taxonomy (candidate names, verify current models and variants before publishing)
| Category | Candidate brands / models |
|---|---|
| Electric cars | Tata: Nexon EV, Tiago EV, Tigor EV, Punch EV, Curvv EV, Harrier EV; MG: ZS EV, Comet EV, Windsor EV; Mahindra: XUV400, BE 6, XEV 9e; Hyundai: Kona Electric, IONIQ 5, Creta Electric; BYD: Atto 3, Seal, eMAX 7; Kia: EV6, EV9; Citroen, BMW, Mercedes-Benz, Volvo and other Indian-market brands |
| Electric scooters | Ather: 450X, 450S, Rizta; Ola: S1 family; TVS: iQube family; Bajaj: Chetak family; VIDA: V1/V2; Ampere: Magnus, Nexus; Okinawa, PURE EV, BGauss, River, Bounce, Hero Electric |
| Electric bikes | Revolt: RV400, RV1; Ultraviolette: F77; Oben: Rorr; Matter: AERA; Tork: Kratos R; PURE EV: eTryst, ecoDryft |
| E-rickshaws / autos | Mahindra: Treo, e-Alfa; Bajaj: RE E-TEC; Piaggio: Ape E-City; Kinetic Green, YC Electric, Mayuri, Lohia, OSM |
| Commercial EVs | Euler HiLoad EV, Mahindra Treo Zor and ZEO, Altigreen neEV, other cargo EVs |
| Electric cycles | Indian-market cycle manufacturers; distinguish traction packs from generic cells |

Do not set model year, launch date, capacity, compatibility, pack part number or product price from this table. Verify against dated OEM manuals, catalogues, authorised part data, supplier records and technician evidence. Save source, retrieval date, licensing/permission and reviewer. Do not scrape restricted or copyrighted media without permission. For uncertain variants, provide request flow, not a guessed specification.

## Identity and variant modelling
Category -> brand -> model -> variant/generation -> battery spec revision. Variant ID is stable even if display names change. Store model-year range only with evidence. Distinguish battery capacity options, chemistry, OEM pack revisions, communication protocols, regional differences and traction vs auxiliary packs. Model name alone is insufficient to match safety-critical parts. Discontinued vehicles remain accessible if useful and accurate, with availability clearly separate.

Keep the catalogue independent of service geography: one national model/SKU identity can be offered by different approved branches without copying it per state/city. Retain explicit market and OEM revision scope so a future market or variant cannot inherit Indian fitment accidentally. Store measured values with normalized units and language-neutral IDs; keep English display text separate from future reviewed Kannada/Hindi/localized labels and aliases. Adding a language or coverage region must not change historical IDs, evidence scope or order snapshots. Add categories, markets and revision types through reviewed schema/taxonomy changes, not guessed free-text compatibility rules. The current market remains India; future-market and locale fields are expansion capacity, not claims that those services/content exist.

## Import contract (UTF-8 CSV)
Stage each import; never publish directly. Example headers:
```csv
category_slug,brand_name,brand_slug,model_name,model_slug,market,lifecycle_status,variant_name,variant_slug,year_from,year_to,oem_variant_code,source_url,source_date
```
```csv
model_key,variant_key,pack_role,oem_pack_number,revision,voltage_v,capacity_ah,energy_kwh,chemistry,connector_protocol,source_url,source_date
```
```csv
sku,variant_key,pack_role,revision_scope,fitment_status,source_url,evidence_notes,restrictions
```
Import validation: required keys, canonical slugs, FK resolution, units, positive numeric values, year range, market, duplicate/alias resolution, source and license status, no formula execution, row count/file size limit. Fitment imports default to pending regardless of claimed status; only authorized reviewer can verify with evidence. Show dry-run diff, row errors, duplicate candidates, counts and explicit commit. Record import checksum for replay protection. Preserve historical versions and use stable IDs.

## Fitment rules
1. Resolve exact variant + year range + pack role and revision; if missing, collect further info or a photo of the label privately with safe handling instructions. Never ask customer to dismantle a pack.
2. Only a verified product_compatibility relation with current, unwithdrawn evidence, a future review_due_at and the exact variant/revision scope counts as compatible. Apply the ongoing evidence rules below at each sale/fulfillment decision; a previously displayed badge is not authorization. Equal voltage/capacity, chemistry or connector alone never establish fitment.
3. Verify part number, OEM protocol, physical compatibility, safety approvals and installation conditions through trained review as appropriate. No automatic substituting by technical similarity.
4. Status: verified (show match and restrictions), pending/unknown (request assessment only), rejected (exclude from recommendations). Expired, withdrawn, revoked or superseded required evidence blocks checkout and affected installation/fulfillment approval until authorized re-review; retain audit history. A quote request does not approve a product, bypass a safety hold or promise supply.
5. Product SKU sale mode and shipping restrictions override otherwise verified fitment. High-risk pack may be installation-only even if compatible.
6. Show verification date and customer-friendly limitations, not private technical/supplier notes. No numeric confidence score unless supported by actual calibrated evidence.

## Admin and release workflow
Draft -> imported -> reviewed -> published -> corrected/archived. Separate catalogue editor and fitment reviewer privileges. Publish gates require evidence, safe public description, legal image rights and approved taxonomy. Use a missing model request queue; prioritize by real inbound demand, not invented search volume. For demo fixtures choose explicitly synthetic model/part IDs, draft or staging only, with tests for verified/rejected/unknown mapping. Start with the verified models and actual offerings needed for the selected doc 13 release profile. The earlier 50-model/100-SKU proposal is a growth planning target, never a launch minimum or permission to invent records. PUBLIC-INQUIRY and BANGALORE-REPAIR can launch with a smaller accurate catalogue; STORE-CHECKOUT additionally requires real stock, pricing and fulfillment readiness.

## Ongoing evidence ownership and review

Reuse `data_sources`, `battery_specs`, `product_compatibility` and existing catalogue IDs; do not create a second model/SKU master. Extend the evidence contract with immutable source revision/hash or permitted document reference, evidence owner, reviewer, reviewed_at, review_due_at, review_policy_version and current/withdrawn/superseded decision with reason. Use constrained typed dependency links from evidence revisions to claims, variant/spec revisions and fitment records. Store all required supporting evidence, not only the most recently added source. A qualified reviewer sets risk-appropriate review intervals before publication; no arbitrary universal lifetime or automatic extension on import. Missing owner, required evidence, review date or valid reviewer decision means unverified. Keep supplier notes and evidence documents private except approved public source attribution.

Admin review queue: due soon, overdue, source withdrawn/superseded, supplier or OEM revision changed, disputed fitment and safety notice. Each item has an owner, reason, affected variant/SKU scope, evidence revision, due date and resolution history. Jobs can generate reminders and candidate impacts, but they cannot approve evidence or restore sales. If a source URL becomes unavailable, retain permitted archived evidence and create a review task; do not invent a replacement source or silently change the review deadline. Supplier receiving must check actual manufacturer part/revision and traceable lot/serial against the approved scope under docs 57 and 59.

| Change | Required action |
|---|---|
| Editorial correction with no technical effect | Review and publish a new content revision; preserve technical evidence and truthful lastmod |
| Price, availability or supplier change | Reconcile approved supplier/receipt records; review whether manufacturer, revision, provenance or restrictions changed before reusing fitment |
| Required evidence overdue, withdrawn or superseded | Deny new checkout and affected installation/fulfillment approval; show assessment-only or unavailable, remove unsupported claims/Offer markup, open re-review task |
| Credible safety notice or suspected affected lot/revision | Record source and scope; apply precautionary sale/stock/job hold and qualified review; use doc 57 traceability and doc 58 customer case handling |

Persist source withdrawal/hold and its audit atomically. Sale/fulfillment services must read authoritative evidence/hold state and current revision even if the background affected-SKU queue is incomplete. Expand impacts to dependent SKUs, exact variants, stock lots/serialized assets, open reservations/orders and workshop jobs; do not silently cancel paid orders or alter completed records. Escalate affected prior deliveries through the authorized support process. A public safety/recall claim needs verified evidence and approved wording; a pending notice is not a fabricated recall. Invalidate public caches/search projections, but never rely on cache invalidation as the sales control. Unknown dependencies fail closed for the uncertain scope. Re-enabling requires a new authorized review tied to the exact evidence/configuration revision, with reason and audit; clearing a queue task alone is insufficient.

Acceptance: test expiry at the decision boundary, withdrawal of one shared source affecting several SKUs, revised supplier part, old cached fitment, unfinished impact expansion, unauthorized renewal and evidence replaced while checkout is pending. Existing reservations and quotes must not bypass the hold. Verify links to asset/custody, aftersales and receiving records without exposing customer data publicly. See docs 57–60 for operations; these are implementation requirements, not completed tests.

## Analytics extension (v3)
Track safe category/model/variant demand and unknown fitment gaps per docs 16–18; analytics demand is not evidence of battery compatibility.
