-- Hybrid message signatures (documentation/pqc-remediation.md, step E).
--
-- messages.pq_signature  ML-DSA-87 signature by the sender over the same
--                        fields as `signature` (Ed25519), with its own domain
--                        prefix. Null on messages sent before this change.
--
-- About 6.2 KB per row. It stays in the row (the chat screen reads it through
-- get_messages_with_reactions and realtime); the push function selects its
-- columns by name and leaves it out, since FCM data is capped at 4 KB.
--
-- get_messages_with_reactions is recreated to return it: its return type
-- changes, which CREATE OR REPLACE can't do.

alter table public.messages add column if not exists pq_signature text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'messages_pq_signature_format'
  ) then
    -- 4627 bytes, base64: 6172 characters ending in '=='. Regex bounds stop
    -- at 255 in PostgreSQL, so the length is checked separately.
    alter table public.messages
      add constraint messages_pq_signature_format
      check (pq_signature is null
             or (char_length(pq_signature) = 6172 and pq_signature ~ '^[A-Za-z0-9+/]+==$'));
  end if;
end $$;

drop function if exists public.get_messages_with_reactions(uuid);

create function public.get_messages_with_reactions(convo_id uuid)
returns table(
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  displayname text,
  content text,
  message_type text,
  metadata jsonb,
  created_at timestamp with time zone,
  read_by uuid[],
  nonce text,
  wrapped_key text,
  key_nonce text,
  is_forward boolean,
  reactions jsonb,
  files jsonb,
  signature text,
  pq_signature text
)
language sql
-- Kept from 20261123000100_pin_search_path (security #14): dropping the
-- function drops that setting too. The body names every table with its schema.
set search_path = ''
as $$
  with limited_msgs as (
    select *
    from public.messages
    where conversation_id = convo_id
    order by created_at desc
    limit 25
  ), reactions_agg as (
    select
      r.message_id,
      jsonb_agg(
        to_jsonb(r) - 'message_id'
        order by r.created_at asc, r.id asc
      ) as reactions
    from public.reactions r
    where r.message_id is not null
    group by r.message_id
  ), files_agg as (
    select
      f.message_id,
      jsonb_agg(
        (to_jsonb(f) - 'message_id' - 'conversation_id')
        order by f.created_at asc, f.id asc
      ) as files
    from public.files f
    where f.message_id is not null
    group by f.message_id
  ), msgs as (
    select
      m.id,
      m.conversation_id,
      m.sender_id,
      coalesce(p.displayname, '') as displayname,
      m.content,
      m.message_type,
      m.metadata,
      m.created_at,
      m.read_by,
      m.nonce,
      m.wrapped_key,
      m.key_nonce,
      m.is_forward,
      coalesce(ra.reactions, '[]'::jsonb) as reactions,
      coalesce(fa.files, '[]'::jsonb) as files,
      m.signature,
      m.pq_signature
    from limited_msgs m
    left join public.profiles p on p.id = m.sender_id
    left join reactions_agg ra on ra.message_id = m.id
    left join files_agg fa on fa.message_id = m.id
  )
  select *
  from msgs
  order by created_at asc;
$$;

alter function public.get_messages_with_reactions(uuid) owner to postgres;

-- A new function is executable by PUBLIC by default; only signed-in users
-- need it (RLS on messages still applies, it is not SECURITY DEFINER).
-- Same grants as 20261124000000_message_signatures.
revoke execute on function public.get_messages_with_reactions(uuid) from public, anon;
grant execute on function public.get_messages_with_reactions(uuid) to authenticated, service_role;
