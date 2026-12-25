-- Migration 003 added the content column but its backfill used
-- WHERE content IS NOT NULL, so nothing was copied and every old note
-- showed up empty. 003 has already run in production and must not be
-- edited, so this migration copies the text that 003 missed.
UPDATE notes SET content = body WHERE content IS NULL;