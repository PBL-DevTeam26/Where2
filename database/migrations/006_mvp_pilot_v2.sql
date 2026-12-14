
BEGIN;

-- Startup replays this migration, so both ordinal rounds must pass on every run.
ALTER TABLE mvp_pilot_participants ADD COLUMN IF NOT EXISTS slot text;
ALTER TABLE mvp_pilot_participants DROP CONSTRAINT IF EXISTS mvp_pilot_participants_slot_check;
ALTER TABLE mvp_pilot_participants ADD CONSTRAINT mvp_pilot_participants_slot_check CHECK (
  (version NOT IN ('explorexp-pilot-2026-12-07-v2','explorexp-pilot-v2.3-round-3') AND slot IS NULL) OR
  (version = 'explorexp-pilot-2026-12-07-v2' AND slot IS NOT NULL AND slot ~ '^P(0[1-9]|10)$') OR
  (version = 'explorexp-pilot-v2.3-round-3' AND slot IS NOT NULL AND slot ~ '^P(1[1-9]|2[0-9]|30)$')
);
CREATE UNIQUE INDEX IF NOT EXISTS mvp_pilot_slot_unique ON mvp_pilot_participants(version,slot) WHERE slot IS NOT NULL;

ALTER TABLE mvp_pilot_assignments ADD COLUMN IF NOT EXISTS rating smallint;
ALTER TABLE mvp_pilot_assignments DROP CONSTRAINT IF EXISTS mvp_pilot_assignments_response_check;
ALTER TABLE mvp_pilot_assignments DROP CONSTRAINT IF EXISTS mvp_pilot_assignments_check;
ALTER TABLE mvp_pilot_assignments DROP CONSTRAINT IF EXISTS mvp_pilot_assignments_rating_v2_check;
ALTER TABLE mvp_pilot_assignments ADD CONSTRAINT mvp_pilot_assignments_rating_v2_check CHECK (
  ((response IS NULL AND rated_at IS NULL AND preferences IS NULL AND profile_as_of IS NULL AND rating IS NULL) OR
   (response IS NOT NULL AND response IN ('unknown','skip') AND rated_at IS NOT NULL AND preferences IS NULL AND profile_as_of IS NULL AND rating IS NULL) OR
   (response IS NOT NULL AND response IN ('yes','no','rated') AND rated_at IS NOT NULL AND preferences IS NOT NULL
     AND jsonb_typeof(preferences) = 'object' AND profile_as_of IS NOT NULL AND profile_as_of < rated_at
     AND ((response IN ('yes','no') AND rating IS NULL) OR (response = 'rated' AND rating IS NOT NULL AND rating BETWEEN 1 AND 5))))
  AND (response IS NULL OR
    (version IN ('explorexp-pilot-2026-12-07-v2','explorexp-pilot-v2.3-round-3') AND response IN ('rated','unknown','skip')) OR
    (version NOT IN ('explorexp-pilot-2026-12-07-v2','explorexp-pilot-v2.3-round-3') AND response IN ('yes','no','skip')))
);

CREATE TABLE IF NOT EXISTS mvp_pilot_reflections (
 version text NOT NULL,
 user_id uuid NOT NULL,
 place_id uuid NOT NULL,
 note text CHECK (char_length(note) <= 2000),
 PRIMARY KEY (version,user_id),
 FOREIGN KEY (version,user_id,place_id) REFERENCES mvp_pilot_assignments(version,user_id,place_id)
);

CREATE OR REPLACE FUNCTION protect_mvp_pilot_input() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME = 'mvp_pilot_runs' OR TG_OP = 'DELETE' THEN
   RAISE EXCEPTION 'MVP pilot record is immutable';
 END IF;
 IF OLD.profile_as_of IS NOT NULL OR
    (OLD.version, OLD.user_id, OLD.consented_at, OLD.slot) IS DISTINCT FROM
    (NEW.version, NEW.user_id, NEW.consented_at, NEW.slot)
    OR NOT (NEW.quiz_answers @> OLD.quiz_answers) THEN
   RAISE EXCEPTION 'MVP consent, saved quiz answers and final profile are immutable';
 END IF;
 RETURN NEW;
END;
$$;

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
   (NEW.response IN ('yes','no','rated') AND
    (NEW.preferences,NEW.profile_as_of) IS DISTINCT FROM (profile.preferences,profile.profile_as_of)) THEN
   RAISE EXCEPTION 'MVP response requires the frozen pre-label profile';
 END IF;
 RETURN NEW;
END;
$$;

COMMIT;
