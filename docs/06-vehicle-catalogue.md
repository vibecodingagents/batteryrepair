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
2. Only a verified, current product_compatibility relation matching the exact scope counts as compatible. Equal voltage/capacity, chemistry or connector alone never establish fitment.
3. Verify part number, OEM protocol, physical compatibility, safety approvals and installation conditions through trained review as appropriate. No automatic substituting by technical similarity.
4. Status: verified (show match and restrictions), pending/unknown (quote only), rejected (exclude from recommendations). Revoked or superseded verification disables checkout immediately; retain audit record.
5. Product SKU sale mode and shipping restrictions override otherwise verified fitment. High-risk pack may be installation-only even if compatible.
6. Show verification date and customer-friendly limitations, not private technical/supplier notes. No numeric confidence score unless supported by actual calibrated evidence.

## Admin and release workflow
Draft -> imported -> reviewed -> published -> corrected/archived. Separate catalogue editor and fitment reviewer privileges. Publish gates require evidence, safe public description, legal image rights and approved taxonomy. Use a missing model request queue; prioritize by real inbound demand, not invented search volume. For demo fixtures choose explicitly synthetic model/part IDs, draft or staging only, with tests for verified/rejected/unknown mapping. The first launch target is a proposed 50 reviewed models and 100 reviewed SKU records, but the actual number depends on data and suppliers; never fill gaps by hallucination.

## Analytics extension (v3)
Track safe category/model/variant demand and unknown fitment gaps per docs 16–18; analytics demand is not evidence of battery compatibility.
