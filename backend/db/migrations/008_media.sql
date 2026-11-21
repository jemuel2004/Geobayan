-- 008_media.sql
-- Uploaded images (profile pictures, the custom logo) stored in the database,
-- so API instances stay stateless and need no shared file storage.
-- Images are validated (type, dimensions) by the API before they are stored.

CREATE TABLE media (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose      text NOT NULL CHECK (purpose IN ('avatar', 'logo')),
  content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
  width        integer NOT NULL CHECK (width > 0),
  height       integer NOT NULL CHECK (height > 0),
  byte_size    integer NOT NULL CHECK (byte_size > 0),
  sha256       text NOT NULL,
  data         bytea NOT NULL,
  uploaded_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN avatar_id uuid REFERENCES media(id) ON DELETE SET NULL;

INSERT INTO system_settings (key, value, description, is_public) VALUES
  ('branding.logo',       'null'::jsonb,      'Custom logo (media id); null = the built-in GeoBayan mark.', true),
  ('branding.show_name',  'true'::jsonb,      'Show the site name next to the logo.', true),
  ('map.default_basemap', '"streets"'::jsonb, 'Basemap shown first on every map (people can switch it).', true)
ON CONFLICT (key) DO NOTHING;
