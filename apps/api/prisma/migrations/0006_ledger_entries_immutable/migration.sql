-- Enforce append-only immutability on ledger_entries.
-- Blocks UPDATE, DELETE, and TRUNCATE at the PostgreSQL layer.
-- Outgoing FKs on ledger_entries (order_id, sub_order_id, seller_id) all use
-- ON DELETE RESTRICT, and no table references ledger_entries, so no CASCADE
-- actions conflict with these triggers.

CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only: % operations are forbidden', TG_OP
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER trg_ledger_entries_no_update
  BEFORE UPDATE ON "ledger_entries"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_ledger_entry_mutation();

CREATE TRIGGER trg_ledger_entries_no_delete
  BEFORE DELETE ON "ledger_entries"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_ledger_entry_mutation();

CREATE TRIGGER trg_ledger_entries_no_truncate
  BEFORE TRUNCATE ON "ledger_entries"
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_ledger_entry_mutation();
