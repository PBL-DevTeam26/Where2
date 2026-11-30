BEGIN;

ALTER TABLE pilot_places ADD COLUMN IF NOT EXISTS mvp_snapshot jsonb;
ALTER TABLE places ADD COLUMN IF NOT EXISTS mvp_only boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS mvp_catalog_state (
 singleton boolean PRIMARY KEY CHECK (singleton),
 version text REFERENCES pilot_versions(id)
);
INSERT INTO mvp_catalog_state(singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION protect_mvp_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.definition->>'type' = 'mvp_catalog' AND OLD.definition->>'status' = 'sealed' THEN
   RAISE EXCEPTION 'Sealed MVP catalog version is immutable';
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION protect_mvp_place() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 parent_definition jsonb;
BEGIN
 IF TG_OP <> 'INSERT' THEN
   SELECT definition INTO parent_definition FROM pilot_versions WHERE id=OLD.version FOR SHARE;
   IF parent_definition->>'type'='mvp_catalog' AND parent_definition->>'status'='sealed' THEN
     RAISE EXCEPTION 'Sealed MVP place snapshot is immutable';
   END IF;
 END IF;
 IF TG_OP <> 'DELETE' THEN
   SELECT definition INTO parent_definition FROM pilot_versions WHERE id=NEW.version FOR SHARE;
   IF parent_definition->>'type'='mvp_catalog' AND parent_definition->>'status'='sealed' THEN
     RAISE EXCEPTION 'Sealed MVP catalog cannot receive places';
   END IF;
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER protect_mvp_version BEFORE UPDATE OR DELETE ON pilot_versions
 FOR EACH ROW EXECUTE FUNCTION protect_mvp_version();
CREATE OR REPLACE TRIGGER protect_mvp_place BEFORE INSERT OR UPDATE OR DELETE ON pilot_places
 FOR EACH ROW EXECUTE FUNCTION protect_mvp_place();

CREATE OR REPLACE FUNCTION check_active_mvp_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.version IS NOT NULL AND NOT EXISTS (
   SELECT FROM pilot_versions WHERE id=NEW.version
     AND definition->>'type'='mvp_catalog' AND definition->>'status'='sealed'
 ) THEN RAISE EXCEPTION 'Active MVP catalog must reference a sealed catalog'; END IF;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER check_active_mvp_catalog BEFORE INSERT OR UPDATE ON mvp_catalog_state
 FOR EACH ROW EXECUTE FUNCTION check_active_mvp_catalog();

COMMIT;
