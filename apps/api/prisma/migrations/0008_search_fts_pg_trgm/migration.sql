-- Enable pg_trgm for typo-tolerant product title similarity search (PostgresSearchService).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Full-text search GIN index matching the exact expression in PostgresSearchService.
CREATE INDEX IF NOT EXISTS "products_search_fts_idx"
  ON "products"
  USING GIN (to_tsvector('english', coalesce("title", '') || ' ' || coalesce("description", '')));

-- Trigram GIN index supporting similarity(p.title, q) and ILIKE acceleration.
CREATE INDEX IF NOT EXISTS "products_title_trgm_idx"
  ON "products"
  USING GIN ("title" gin_trgm_ops);

-- Composite catalog filter index (idempotent; also created in 0001_initial_migration).
CREATE INDEX IF NOT EXISTS "products_status_species_category_id_min_price_paise_idx"
  ON "products" ("status", "species", "category_id", "min_price_paise");
