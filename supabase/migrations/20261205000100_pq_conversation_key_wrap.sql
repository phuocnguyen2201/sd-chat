-- Hybrid conversation-key wrapping (documentation/pqc-remediation.md, step C).
--
-- conversation_participants.wrap_version   1 = X25519 only (every row so far),
--                                          2 = X25519 + ML-KEM-1024.
-- conversation_participants.kem_ciphertext The ML-KEM-1024 encapsulation for a
--                                          v2 row (1568 bytes, base64); null on v1.
--
-- Only conversation_participants needs this. messages.wrapped_key / key_nonce
-- are the per-message key sealed with the (symmetric) conversation key, not
-- an X25519 wrap, so they are already quantum-safe and stay as they are.
--
-- Policies: participants_update_key_columns (20261009000000) decides which
-- rows a member may write, not which columns, so it is unchanged. The column
-- grant gains the two new columns.

alter table public.conversation_participants
  add column if not exists kem_ciphertext text,
  add column if not exists wrap_version smallint not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'conversation_participants_wrap_version_check'
  ) then
    -- v1 has no KEM ciphertext; v2 always has one of the right size. Regex
    -- bounds stop at 255 in PostgreSQL, so the length is checked separately.
    -- `is not null` is needed: char_length(null) = 2092 is null, not false,
    -- and a CHECK lets null through.
    alter table public.conversation_participants
      add constraint conversation_participants_wrap_version_check
      check (
        (wrap_version = 1 and kem_ciphertext is null)
        or (wrap_version = 2
            and kem_ciphertext is not null
            and char_length(kem_ciphertext) = 2092
            and kem_ciphertext ~ '^[A-Za-z0-9+/]+=$')
      );
  end if;
end $$;

grant update (wrapped_key, key_nonce, other_party_pub_key, kem_ciphertext, wrap_version)
  on public.conversation_participants to authenticated;

-- wrapped_by (security #22, 20261124000100): a new KEM ciphertext is a new
-- wrap as much as a new wrapped_key is.
--
-- An app from before this change writes wrapped_key / key_nonce only. Over a
-- v2 row that would leave wrap_version = 2 next to a v1 wrap, which nobody
-- can open. A real v2 write always brings a fresh KEM ciphertext (ML-KEM
-- encapsulation is randomised), so a new wrapped_key with an unchanged
-- ciphertext is a v1 write: mark it as one.
create or replace function public.set_conversation_participant_wrapped_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.wrapped_key is distinct from old.wrapped_key
     and new.kem_ciphertext is not distinct from old.kem_ciphertext
     and old.wrap_version = 2 then
    new.wrap_version := 1;
    new.kem_ciphertext := null;
  end if;

  if tg_op = 'INSERT'
     or new.wrapped_key is distinct from old.wrapped_key
     or new.key_nonce is distinct from old.key_nonce
     or new.kem_ciphertext is distinct from old.kem_ciphertext then
    new.wrapped_by := case when new.wrapped_key is null then null else auth.uid() end;
  else
    new.wrapped_by := old.wrapped_by;
  end if;
  return new;
end;
$$;

-- CREATE OR REPLACE keeps the grants from 20261124000100; restated so this
-- file stands on its own. A trigger fires without checking EXECUTE (#14).
revoke execute on function public.set_conversation_participant_wrapped_by() from public, anon, authenticated;
grant execute on function public.set_conversation_participant_wrapped_by() to service_role;
