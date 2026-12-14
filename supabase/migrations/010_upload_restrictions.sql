-- 010_upload_restrictions.sql
--
-- The documents bucket is private and its objects are never executed, but the
-- app only knows how to read PDFs and a short list of image formats. Refusing
-- everything else at the storage layer keeps arbitrary files out of the bucket
-- and stops oversized uploads from filling the project.
--
-- The browser validates the same rules from the file's magic bytes before the
-- upload starts (src/lib/uploads.ts). This is the server-side counterpart.
--
-- Token note: storage.buckets is owned by Supabase's storage admin. On hosted
-- projects the SQL editor role can update it; if a role cannot, the migration
-- raises a notice and the same two values can be set in the dashboard under
-- Storage -> documents -> Settings.
--
-- Safe to run more than once.

DO $$
BEGIN
  UPDATE storage.buckets
  SET allowed_mime_types = ARRAY[
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/heic',
        'image/heif'
      ],
      file_size_limit = 52428800
  WHERE id = 'documents';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The documents bucket does not exist. Run 001_initial_schema.sql first.';
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Could not update storage.buckets from this role. Set the allowed MIME types and the 50 MB limit in Storage > documents in the dashboard.';
END $$;

NOTIFY pgrst, 'reload schema';
