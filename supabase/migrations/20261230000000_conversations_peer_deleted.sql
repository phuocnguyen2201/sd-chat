-- Marks 1-1 chats whose other person deleted their account. The app hides them
-- from Chats and lists them under Settings > Archived chats.
--
-- Set by the delete-account function (service role). Clients can read it but not
-- change it: authenticated may only update name and avatar_url (20261126000100).
--
-- Apply BEFORE deploying the matching delete-account, which writes this column.

alter table public.conversations add column if not exists peer_deleted_at timestamptz;

-- Chats from before this column, only where it can be proved: one participant is
-- left and the creator's account is gone. created_by keeps a deleted creator's id;
-- an older delete-account set it to null. Chats started by the person who is left
-- are not marked: the other person may only have deleted the chat.
update public.conversations c
   set peer_deleted_at = now()
 where c.is_group is not true
   and c.peer_deleted_at is null
   and (select count(*) from public.conversation_participants cp where cp.conversation_id = c.id) = 1
   and not exists (select 1 from public.profiles p where p.id = c.created_by);
