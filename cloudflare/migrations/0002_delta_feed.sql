CREATE TABLE change_events(seq INTEGER PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),version INTEGER NOT NULL,entity TEXT NOT NULL,entity_id TEXT NOT NULL,deleted INTEGER NOT NULL CHECK(deleted IN(0,1)));
CREATE INDEX change_by_store_version ON change_events(store_id,version);
