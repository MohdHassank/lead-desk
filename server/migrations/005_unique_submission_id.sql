-- The enquiry form sends a submission_id so double taps can be recognised,
-- but nothing enforced it, so duplicates were created. Remove existing
-- duplicates (keeping the earliest lead and moving its notes), then make
-- submission_id unique so a duplicate can never be inserted again.
UPDATE notes
SET lead_id = (
  SELECT MIN(l2.id) FROM leads l2
  WHERE l2.submission_id = (SELECT submission_id FROM leads WHERE id = notes.lead_id)
)
WHERE lead_id IN (
  SELECT id FROM leads
  WHERE submission_id IS NOT NULL
    AND id NOT IN (SELECT MIN(id) FROM leads WHERE submission_id IS NOT NULL GROUP BY submission_id)
);
DELETE FROM leads
WHERE submission_id IS NOT NULL
  AND id NOT IN (SELECT MIN(id) FROM leads WHERE submission_id IS NOT NULL GROUP BY submission_id);
CREATE UNIQUE INDEX idx_leads_submission_id
  ON leads (submission_id)
  WHERE submission_id IS NOT NULL;