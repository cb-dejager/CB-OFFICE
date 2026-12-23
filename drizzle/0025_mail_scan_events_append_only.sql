-- The scan log is an audit trail: rows may be added, never changed or removed.
CREATE OR REPLACE FUNCTION mail_scan_events_reject_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'mail_scan_events is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER mail_scan_events_append_only BEFORE UPDATE OR DELETE ON "mail_scan_events"
FOR EACH ROW EXECUTE FUNCTION mail_scan_events_reject_change();
