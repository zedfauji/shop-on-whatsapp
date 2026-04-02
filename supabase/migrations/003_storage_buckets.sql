-- =============================================================================
-- Migration: 003_storage_buckets.sql
-- Creates the product-images public storage bucket and associated RLS policies.
-- =============================================================================

-- Create product-images public bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,  -- 5MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
) ON CONFLICT (id) DO NOTHING;

-- RLS: authenticated users can upload to their tenant's folder
CREATE POLICY IF NOT EXISTS "Tenants upload own images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = current_setting('app.current_tenant'));

-- Public read
CREATE POLICY IF NOT EXISTS "Public read product images"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'product-images');
