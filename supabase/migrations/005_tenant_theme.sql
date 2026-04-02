-- =============================================================================
-- Migration: 005_tenant_theme.sql
-- Adds theme JSONB column and logo_url to tenants for per-tenant customisation.
-- =============================================================================

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS theme JSONB DEFAULT '{"primary_color":"#C84B31","accent_color":"#F5A623","bg_color":"#FFF8F0","font":"Inter"}';

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- Create tenant-logos public bucket for logo uploads
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tenant-logos',
  'tenant-logos',
  true,
  2097152,  -- 2MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
) ON CONFLICT (id) DO NOTHING;

-- RLS: authenticated users can upload to their tenant's logo folder
CREATE POLICY IF NOT EXISTS "Tenants upload own logos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'tenant-logos' AND (storage.foldername(name))[1] = current_setting('app.current_tenant'));

-- RLS: authenticated users can update/replace their own logos
CREATE POLICY IF NOT EXISTS "Tenants update own logos"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'tenant-logos' AND (storage.foldername(name))[1] = current_setting('app.current_tenant'));

-- Public read for logos
CREATE POLICY IF NOT EXISTS "Public read tenant logos"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'tenant-logos');
