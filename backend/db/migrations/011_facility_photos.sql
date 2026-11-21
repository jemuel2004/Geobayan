-- 011_facility_photos.sql
-- One photo per facility (e.g. taken during a field visit), uploaded by LGU staff and stored with the other
-- images in `media`. Facilities without one show a photo linked from OpenStreetMap (Wikimedia Commons) or a
-- satellite view of the location; both are looked up by the browser, nothing is stored for them.

ALTER TABLE media DROP CONSTRAINT media_purpose_check;
ALTER TABLE media ADD CONSTRAINT media_purpose_check CHECK (purpose IN ('avatar', 'logo', 'facility'));

ALTER TABLE facilities ADD COLUMN photo_id uuid REFERENCES media(id) ON DELETE SET NULL;
-- Few facilities have a photo; the index keeps photo lookups (and media deletes) from scanning the table.
CREATE INDEX facilities_photo_idx ON facilities (photo_id) WHERE photo_id IS NOT NULL;

-- The photo is deleted with its facility, also when a whole dataset is deleted.
CREATE OR REPLACE FUNCTION facilities_delete_photo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM media WHERE id = OLD.photo_id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER facilities_delete_photo_trg AFTER DELETE ON facilities
  FOR EACH ROW WHEN (OLD.photo_id IS NOT NULL) EXECUTE FUNCTION facilities_delete_photo();
