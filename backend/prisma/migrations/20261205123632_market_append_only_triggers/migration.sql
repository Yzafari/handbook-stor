CREATE OR REPLACE FUNCTION market_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS market_audit_append_only ON "MarketAuditLog";
CREATE TRIGGER market_audit_append_only BEFORE UPDATE OR DELETE ON "MarketAuditLog" FOR EACH ROW EXECUTE FUNCTION market_append_only();
DROP TRIGGER IF EXISTS market_price_history_append_only ON "MarketPriceHistory";
CREATE TRIGGER market_price_history_append_only BEFORE UPDATE OR DELETE ON "MarketPriceHistory" FOR EACH ROW EXECUTE FUNCTION market_append_only();
