-- API performance pass: cheap change detection, background card generation, usable indexes.

-- ---------- Change tracking ----------
-- /v1/cards?ifChangedSince used to hydrate every card just to hash it. A per-row revision bumped
-- by a trigger makes the version one aggregate (count, max id, sum of revisions): an insert raises
-- max(id), a delete lowers count, any update raises the sum — whichever code path wrote the row.
ALTER TABLE cards ADD COLUMN revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE cards ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE cards SET updated_at = created_at;

CREATE FUNCTION cards_touch() RETURNS trigger AS $$
BEGIN
    NEW.revision := OLD.revision + 1;
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cards_touch
    BEFORE UPDATE ON cards
    FOR EACH ROW EXECUTE FUNCTION cards_touch();

-- ---------- Background card generation ----------
-- ready   = content is complete (every pre-existing card)
-- pending = saved immediately, the LLM is still writing the content
-- failed  = the LLM call failed; creating the same word again retries it
ALTER TABLE cards ADD COLUMN generation_status VARCHAR(16) NOT NULL DEFAULT 'ready';

-- ---------- Case-insensitive lookups ----------
-- Spring Data's IgnoreCase finders compare upper(column) = upper(?), which the old lower(word)
-- index could never serve, so every lookup/duplicate check scanned the table.
CREATE INDEX idx_cards_owner_upper_word ON cards (owner_id, upper(word));
CREATE INDEX idx_cards_owner_upper_slug ON cards (owner_id, upper(slug));
CREATE INDEX idx_cards_language_upper_word ON cards (language, upper(word));
DROP INDEX IF EXISTS idx_cards_word_lower;
