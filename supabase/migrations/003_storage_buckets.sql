-- AI DIGITAL STUDIO — Supabase Storage Buckets & Access Policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('user-documents', 'user-documents', FALSE, 52428800, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain']),
  ('generated-images', 'generated-images', FALSE, 20971520, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('generated-videos', 'generated-videos', FALSE, 262144000, ARRAY['video/mp4', 'audio/wav', 'audio/mpeg']),
  ('user-avatars', 'user-avatars', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- User Documents (private, scoped to /{user_id}/*)
CREATE POLICY "user_documents_owner_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'user-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "user_documents_owner_insert" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'user-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "user_documents_owner_delete" ON storage.objects
  FOR DELETE USING (bucket_id = 'user-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Generated Images (private, signed URLs for downloads)
CREATE POLICY "generated_images_owner_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'generated-images' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "generated_images_owner_delete" ON storage.objects
  FOR DELETE USING (bucket_id = 'generated-images' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Generated Videos (private, signed URLs for streaming/MP4 download)
CREATE POLICY "generated_videos_owner_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'generated-videos' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "generated_videos_owner_delete" ON storage.objects
  FOR DELETE USING (bucket_id = 'generated-videos' AND auth.uid()::text = (storage.foldername(name))[1]);

-- User Avatars (public read, owner write)
CREATE POLICY "user_avatars_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'user-avatars');
CREATE POLICY "user_avatars_owner_write" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'user-avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "user_avatars_owner_update" ON storage.objects
  FOR UPDATE USING (bucket_id = 'user-avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
