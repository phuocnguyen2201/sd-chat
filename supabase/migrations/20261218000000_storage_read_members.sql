-- Storage reads limited to the people a file belongs to (#33). Tested by
-- supabase/tests/storage_rls.test.sql.
--
-- Before: app_objects_select let every signed-in user list and download every
-- object in the three buckets. Signup is open, so that meant anyone. It exposed
-- attachments uploaded before #5 (plaintext), group avatars, and every
-- conversation's id, file count, sizes and upload times.
--
-- After, a signed-in user can read an object when:
--   - they uploaded it (owner_id), whatever its path, or
--   - it is in a profile picture folder: avatars/<user id>/ (shown in user lists), or
--   - it is in a conversation folder they are a member of:
--     storage-msg/<conversation id>/, chat-files/<conversation id>/,
--     avatars/<conversation id>/ (group avatars).
--
-- The app shows files through signed URLs stored in files, files_group and
-- files_profiles (utility/handleStorage.ts), and those don't go through this
-- policy. Creating a signed URL does, which the uploader can always do.
-- Legacy objects at old filename-based paths stay readable by their uploader and
-- through their signed URLs only.
--
-- profiles is readable by every signed-in user, so the exists() below sees every
-- profile id. conversations is not, so group folders are checked with
-- is_conversation_member (security definer).

drop policy if exists "app_objects_select" on storage.objects;

-- CASE keeps the uuid cast from running on a malformed folder name.
create policy "app_objects_select"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('avatars', 'chat-files', 'storage-msg')
    and (
      owner_id = (select auth.uid())::text
      or (
        (storage.foldername(name))[1] = bucket_id
        and case
          when (storage.foldername(name))[2] !~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$' then false
          when bucket_id = 'avatars' and exists (
            select 1 from public.profiles p where p.id = ((storage.foldername(name))[2])::uuid
          ) then true
          else public.is_conversation_member(((storage.foldername(name))[2])::uuid)
        end
      )
    )
  );
