-- Additive migration. No remote application is performed by CI/build.
CREATE TABLE product_management(
 store_id TEXT NOT NULL, product_id TEXT NOT NULL,
 show_in_report INTEGER NOT NULL DEFAULT 0 CHECK(show_in_report IN(0,1)),
 manage_preparation INTEGER NOT NULL DEFAULT 0 CHECK(manage_preparation IN(0,1)),
 manage_waste INTEGER NOT NULL DEFAULT 0 CHECK(manage_waste IN(0,1)),
 manage_inventory INTEGER NOT NULL DEFAULT 0 CHECK(manage_inventory IN(0,1)),
 created_at INTEGER, updated_at INTEGER,
 PRIMARY KEY(store_id,product_id),
 FOREIGN KEY(store_id,product_id) REFERENCES products(store_id,id) ON DELETE CASCADE);
-- Existing products keep their previous report eligibility. Actual old creation times are unknown.
INSERT INTO product_management(store_id,product_id,show_in_report)
 SELECT store_id,id,1 FROM products;
ALTER TABLE report_items ADD COLUMN product_name TEXT;
ALTER TABLE report_items ADD COLUMN product_code TEXT;
-- Legacy names are unknown; do not invent historical names.
CREATE TABLE catalog_batches(
 store_id TEXT NOT NULL REFERENCES stores(id), id TEXT NOT NULL,
 checksum TEXT NOT NULL, file_hash TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES app_users(id),
 created_at INTEGER NOT NULL, new_count INTEGER NOT NULL, updated_count INTEGER NOT NULL,
 unchanged_count INTEGER NOT NULL, correction INTEGER NOT NULL CHECK(correction IN(0,1)),
 PRIMARY KEY(store_id,id));
CREATE INDEX catalog_batches_checksum ON catalog_batches(store_id,checksum);
CREATE INDEX catalog_batches_date ON catalog_batches(store_id,created_at);
CREATE TABLE air_catalog(
 store_id TEXT NOT NULL, external_product_id TEXT NOT NULL, variation_id TEXT NOT NULL DEFAULT '',
 product_id TEXT NOT NULL, source_json TEXT NOT NULL CHECK(json_valid(source_json)),
 fingerprint TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 batch_id TEXT NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY(store_id,external_product_id,variation_id),
 FOREIGN KEY(store_id,product_id) REFERENCES products(store_id,id),
 FOREIGN KEY(store_id,batch_id) REFERENCES catalog_batches(store_id,id));
CREATE UNIQUE INDEX catalog_one_external_per_product ON air_catalog(store_id,product_id);
-- Unset imported cost is NULL, distinct from an explicitly entered zero.
ALTER TABLE product_costs RENAME TO product_costs_v11;
CREATE TABLE product_costs(
 store_id TEXT NOT NULL,product_id TEXT NOT NULL,amount INTEGER CHECK(amount IS NULL OR amount>=0),
 PRIMARY KEY(store_id,product_id),FOREIGN KEY(store_id,product_id) REFERENCES products(store_id,id) ON DELETE CASCADE);
INSERT INTO product_costs SELECT * FROM product_costs_v11;
DROP TABLE product_costs_v11;
