-- Store a KV key for each immutable project source bundle; D1 remains metadata-only.
ALTER TABLE project_revisions ADD COLUMN source_key TEXT;
