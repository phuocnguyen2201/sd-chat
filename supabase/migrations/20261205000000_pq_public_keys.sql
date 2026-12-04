-- Post-quantum public keys (documentation/pqc-remediation.md, step B).
--
-- profiles.kem_public_key         ML-KEM-1024 public key (1568 bytes), used to
--                                 wrap conversation keys hybrid (v2).
-- profiles.pq_signing_public_key  ML-DSA-87 public key (2592 bytes), checked
--                                 next to signing_public_key (Ed25519).
--
-- Regex bounds stop at 255 in PostgreSQL, so length and alphabet are checked
-- separately.
--
-- Both are derived by the app from the X25519 identity secret and published
-- by it; readers pin them on first use. Null until the owner's app publishes.
--
-- Writes: the same as signing_public_key (20261124000000) - the existing
-- "Users can update own profile" policy lets only the owner update their row.
-- No new grant or policy is needed; the format checks below are the change.

alter table public.profiles add column if not exists kem_public_key text;
alter table public.profiles add column if not exists pq_signing_public_key text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_kem_public_key_format'
  ) then
    -- 1568 bytes, base64: 2092 characters ending in one '='.
    alter table public.profiles
      add constraint profiles_kem_public_key_format
      check (kem_public_key is null
             or (char_length(kem_public_key) = 2092 and kem_public_key ~ '^[A-Za-z0-9+/]+=$'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_pq_signing_public_key_format'
  ) then
    -- 2592 bytes, base64: 3456 characters, no padding.
    alter table public.profiles
      add constraint profiles_pq_signing_public_key_format
      check (pq_signing_public_key is null
             or (char_length(pq_signing_public_key) = 3456 and pq_signing_public_key ~ '^[A-Za-z0-9+/]+$'));
  end if;
end $$;
