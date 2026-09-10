-- Configuração necessária; não contém dados de usuários ou objetos armazenados.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('article-covers', 'article-covers', true, null, null),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/jpg','image/png','image/webp']),
  ('chat-attachments', 'chat-attachments', true, 52428800, array['image/jpeg','image/jpg','image/png','image/gif','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm','video/avi','video/mov','video/mpeg','audio/m4a','audio/mp4','audio/mpeg','audio/mp3','audio/ogg','audio/wav','audio/webm','audio/aac','audio/x-m4a','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream','text/plain','text/csv']),
  ('cvs', 'cvs', false, 10485760, array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('post-images', 'post-images', true, 5242880, array['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('post-pdfs', 'post-pdfs', true, 52428800, array['application/pdf']),
  ('post-videos', 'post-videos', true, null, null),
  ('presentation-slides', 'presentation-slides', false, null, null),
  ('stories', 'stories', true, 52428800, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime'])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
declare t text;
begin
  foreach t in array array[
    'comments','connections','conversation_participants','conversations','likes',
    'market_brasil_imports','market_brasil_imports_staging_202606','market_global',
    'message_reactions','messages','notifications','posts','stories'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;