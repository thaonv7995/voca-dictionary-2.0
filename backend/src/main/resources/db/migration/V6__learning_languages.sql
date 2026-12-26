-- Languages the user chose to learn (JSON array of codes such as ["en","ja"]).
-- NULL means "not chosen yet": clients ask on first use.
ALTER TABLE user_settings
    ADD COLUMN learning_languages JSONB;
