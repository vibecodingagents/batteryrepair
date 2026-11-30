import { env } from "cloudflare:test";
import { rebuildSearchIndex } from "../../src/domains/catalogue/search";

/** Synthetic catalogue for integration tests (mirrors seeds/fixtures.mjs cases). */
export async function seedCatalogue() {
  const now = Date.now();
  const day = 86400000;
  const db = env.DB;
  await db.batch([
    db.prepare(
      "INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES ('u-rev','Reviewer','rev@example.test',1,0,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO states (id,name,slug,type,publish_status,is_demo,created_at,updated_at) VALUES ('st-ka','Karnataka','karnataka','state','published',1,0,0), ('st-tn','Tamil Nadu','tamil-nadu','state','draft',1,0,0), ('st-real','Realstate','realstate','state','published',0,0,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO cities (id,state_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES ('c-blr','st-ka','Bangalore','bangalore','published',1,0,0), ('c-mys','st-ka','Mysore','mysore','draft',1,0,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO location_aliases (id,entity_type,parent_scope,alias_slug,entity_id,active) VALUES ('al1','city','st-ka','bengaluru','c-blr',1), ('al2','city','st-ka','mysuru','c-mys',1) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO service_areas (id,city_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES ('a-wf','c-blr','Whitefield','whitefield','published',1,0,0), ('a-hb','c-blr','Hebbal','hebbal','draft',1,0,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO branches (id,city_id,name,active,is_demo,created_at,updated_at) VALUES ('b-1','c-blr','Demo branch',0,1,0,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO services (id,slug,local_slug,name,summary,vehicle_category_id,hazard_class,publish_status,is_demo,updated_at) VALUES ('s-scooter','electric-scooter','electric-scooter-battery-repair','Electric scooter battery repair','DEMO summary','vc-electric-scooters','high_voltage','published',1,0), ('s-car','electric-car','electric-car-battery-repair','Electric car battery repair','DEMO','vc-electric-cars','high_voltage','published',1,0), ('s-draft','battery-refurbishment','battery-refurbishment','Battery refurbishment','DEMO',NULL,'high_voltage','draft',1,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO service_coverage (id,service_id,city_id,area_id,area_scope,branch_id,mode,active,is_demo) VALUES ('cov1','s-scooter','c-blr',NULL,'','b-1','workshop',1,1), ('cov2','s-car','c-blr',NULL,'','b-1','workshop',0,1) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO data_sources (id,source_type,reference,retrieved_at,license_status,public_attribution,is_demo) VALUES ('src1','synthetic_demo','fixture',0,'internal_only','Synthetic',1) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO vehicle_brands (id,slug,name,publish_status,is_demo) VALUES ('br-demo','demo-motors','Demo Motors','published',1) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO vehicle_models (id,category_id,brand_id,name,slug,lifecycle_status,publish_status,is_demo,updated_at) VALUES ('m-s1','vc-electric-scooters','br-demo','Sample S1','sample-s1','current','published',1,0), ('m-d9','vc-electric-scooters','br-demo','Draft D9','draft-d9','unknown','draft',1,0) ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO search_aliases (id,entity_type,entity_id,alias_normalized) VALUES ('sa1','model','m-s1','s1') ON CONFLICT DO NOTHING",
    ),
    db.prepare(
      "INSERT INTO vehicle_variants (id,model_id,name,slug,year_from,year_to,publish_status,is_demo,updated_at) VALUES ('v-std','m-s1','Standard','standard',2023,2025,'published',1,0), ('v-lr','m-s1','Long Range','long-range',2024,NULL,'published',1,0) ON CONFLICT DO NOTHING",
    ),
    db
      .prepare(
        "INSERT INTO battery_specs (id,variant_id,pack_role,revision,voltage_mv,capacity_mah,energy_wh,chemistry,source_id,verification_status,owner_user_id,verified_by,verified_at,review_due_at,is_demo) VALUES ('bs1','v-std','traction','',51200,30000,1536,'LFP','src1','verified','u-rev','u-rev',?1,?2,1), ('bs2','v-lr','traction','',60000,40000,NULL,'NMC',NULL,'unverified',NULL,NULL,NULL,NULL,1) ON CONFLICT DO NOTHING",
      )
      .bind(now, now + 180 * day),
    db.prepare(
      "INSERT INTO products (id,slug,name,sku,primary_category_id,oem_part_number,condition,risk_class,sale_mode,price_paise,publish_status,is_demo,updated_at) VALUES ('p-pack','demo-48v-scooter-pack','Demo 48V pack','DEMO-PACK-48','pc-electric-scooter-batteries','DM-S1-PK-0001','new','high_voltage','installation_only',NULL,'published',1,0), ('p-chg','demo-scooter-charger','Demo charger','DEMO-CHG-1','pc-battery-chargers',NULL,'new','low','checkout',249900,'published',1,0), ('p-draft','demo-draft-product','Demo draft','DEMO-DRAFT-1','pc-battery-cells',NULL,'new','low','quote',NULL,'draft',1,0) ON CONFLICT DO NOTHING",
    ),
    db
      .prepare(
        `INSERT INTO product_compatibility (id,product_id,variant_id,pack_role,fitment_status,decision,source_id,evidence_notes,restrictions,verified_by,verified_at,review_due_at,is_demo) VALUES
        ('f1','p-pack','v-std','traction','verified','current','src1','PRIVATE note','Professional installation only.','u-rev',?1,?2,1),
        ('f2','p-pack','v-lr','traction','rejected','current',NULL,NULL,NULL,NULL,NULL,NULL,1),
        ('f3','p-chg','v-std','traction','pending','current',NULL,NULL,NULL,NULL,NULL,NULL,1),
        ('f4','p-chg','v-lr','traction','verified','current','src1',NULL,NULL,'u-rev',?1,?3,1) ON CONFLICT DO NOTHING`,
      )
      .bind(now, now + 180 * day, now - day),
  ]);
  await rebuildSearchIndex(db);
}
