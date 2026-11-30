BEGIN;

CREATE TABLE IF NOT EXISTS mvp_pilot_runs (
 version text PRIMARY KEY,
 catalog_version text NOT NULL REFERENCES pilot_versions(id),
 definition jsonb NOT NULL,
 UNIQUE (version, catalog_version)
);

CREATE TABLE IF NOT EXISTS mvp_pilot_participants (
 version text NOT NULL REFERENCES mvp_pilot_runs(version),
 user_id uuid NOT NULL REFERENCES users(id),
 consented_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 quiz_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
 preferences jsonb,
 profile_as_of timestamptz,
 PRIMARY KEY (version, user_id),
 CHECK (jsonb_typeof(quiz_answers) = 'object'),
 CHECK ((preferences IS NULL AND profile_as_of IS NULL) OR
        (preferences IS NOT NULL AND jsonb_typeof(preferences) = 'object' AND profile_as_of IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS mvp_pilot_assignments (
 version text NOT NULL,
 user_id uuid NOT NULL,
 position integer NOT NULL CHECK (position BETWEEN 1 AND 15),
 catalog_version text NOT NULL,
 place_id uuid NOT NULL,
 response text CHECK (response IN ('yes','no','skip')),
 rated_at timestamptz,
 preferences jsonb,
 profile_as_of timestamptz,
 PRIMARY KEY (version, user_id, position),
 UNIQUE (version, user_id, place_id),
 FOREIGN KEY (version,user_id) REFERENCES mvp_pilot_participants(version,user_id),
 FOREIGN KEY (version,catalog_version) REFERENCES mvp_pilot_runs(version,catalog_version),
 FOREIGN KEY (catalog_version,place_id) REFERENCES pilot_places(version,place_id),
 CHECK (
   (response IS NULL AND rated_at IS NULL AND preferences IS NULL AND profile_as_of IS NULL) OR
   (response = 'skip' AND response IS NOT NULL AND rated_at IS NOT NULL AND preferences IS NULL AND profile_as_of IS NULL) OR
   (response IN ('yes','no') AND response IS NOT NULL AND rated_at IS NOT NULL AND preferences IS NOT NULL
    AND jsonb_typeof(preferences) = 'object' AND profile_as_of IS NOT NULL AND profile_as_of < rated_at)
 )
);

CREATE INDEX IF NOT EXISTS mvp_pilot_assignment_exposure ON mvp_pilot_assignments(version,place_id);

CREATE OR REPLACE FUNCTION protect_mvp_pilot_input() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME = 'mvp_pilot_runs' OR TG_OP = 'DELETE' THEN
   RAISE EXCEPTION 'MVP pilot record is immutable';
 END IF;
 IF OLD.profile_as_of IS NOT NULL OR
    (OLD.version, OLD.user_id, OLD.consented_at) IS DISTINCT FROM (NEW.version, NEW.user_id, NEW.consented_at)
    OR NOT (NEW.quiz_answers @> OLD.quiz_answers) THEN
   RAISE EXCEPTION 'MVP consent, saved quiz answers and final profile are immutable';
 END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER mvp_pilot_run_immutable BEFORE UPDATE OR DELETE ON mvp_pilot_runs
 FOR EACH ROW EXECUTE FUNCTION protect_mvp_pilot_input();
CREATE OR REPLACE TRIGGER mvp_pilot_profile_immutable BEFORE UPDATE OR DELETE ON mvp_pilot_participants
 FOR EACH ROW EXECUTE FUNCTION protect_mvp_pilot_input();

CREATE OR REPLACE FUNCTION protect_mvp_pilot_rating() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 profile mvp_pilot_participants%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND (OLD.response IS NOT NULL OR
   (OLD.version,OLD.user_id,OLD.position,OLD.catalog_version,OLD.place_id) IS DISTINCT FROM
   (NEW.version,NEW.user_id,NEW.position,NEW.catalog_version,NEW.place_id))) THEN
   RAISE EXCEPTION 'MVP assignment or response is immutable';
 END IF;
 IF NEW.response IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO profile FROM mvp_pilot_participants
   WHERE version=NEW.version AND user_id=NEW.user_id;
 IF profile.profile_as_of IS NULL OR profile.profile_as_of >= NEW.rated_at OR
   (NEW.response IN ('yes','no') AND
    (NEW.preferences,NEW.profile_as_of) IS DISTINCT FROM (profile.preferences,profile.profile_as_of)) THEN
   RAISE EXCEPTION 'MVP response requires the frozen pre-label profile';
 END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER mvp_pilot_rating_immutable BEFORE INSERT OR UPDATE OR DELETE ON mvp_pilot_assignments
 FOR EACH ROW EXECUTE FUNCTION protect_mvp_pilot_rating();
COMMIT;
