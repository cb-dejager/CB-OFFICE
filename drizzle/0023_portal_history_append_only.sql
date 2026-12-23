-- The application history is evidence: rows may be added, never rewritten.
-- DELETE stays possible so that account erasure (ON DELETE CASCADE) keeps working.
CREATE OR REPLACE FUNCTION portal_events_reject_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'portal_events is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER portal_events_no_update BEFORE UPDATE ON "portal_events"
FOR EACH ROW EXECUTE FUNCTION portal_events_reject_update();
