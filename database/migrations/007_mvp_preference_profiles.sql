BEGIN;

CREATE TABLE IF NOT EXISTS mvp_preference_profiles (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 quiz_version text NOT NULL,
 quiz_answers jsonb NOT NULL CHECK (jsonb_typeof(quiz_answers) = 'object')
);

COMMIT;
