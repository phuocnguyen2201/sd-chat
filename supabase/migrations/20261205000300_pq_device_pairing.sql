-- Hybrid device pairing (documentation/pqc-remediation.md, step D).
--
-- The one-time pairing key becomes a pair: X25519 plus ML-KEM-1024. Both
-- are 1568-byte ML-KEM blobs in base64 (2092 characters):
--
-- device_pairing_requests (remote pairing)
--   requesting_ephemeral_kem_public_key  the new device's one-time KEM key,
--                                        next to requesting_ephemeral_public_key;
--                                        bound into requester_commitment (v2)
--   kem_ciphertext                       the old device's encapsulation, next to
--                                        sender_ephemeral_public_key / ciphertext
-- local_pairing_codes (local QR pairing)
--   requester_ephemeral_kem_pub          the new device's one-time KEM key, sent
--                                        with the code; covered by requester_key_proof
--   kem_ciphertext                       the old device's encapsulation: too big
--                                        for the QR, so it waits here
--
-- All four are public values. The tables stay function-only: no client grants
-- (20261126000200), so the new columns get none either.
-- Regex bounds stop at 255 in PostgreSQL, so the length is checked separately.

alter table public.device_pairing_requests
  add column if not exists requesting_ephemeral_kem_public_key text,
  add column if not exists kem_ciphertext text;

alter table public.local_pairing_codes
  add column if not exists requester_ephemeral_kem_pub text,
  add column if not exists kem_ciphertext text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pairing_requests_kem_pub_format') then
    alter table public.device_pairing_requests
      add constraint pairing_requests_kem_pub_format
      check (requesting_ephemeral_kem_public_key is null or (char_length(requesting_ephemeral_kem_public_key) = 2092 and requesting_ephemeral_kem_public_key ~ '^[A-Za-z0-9+/]+=$'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'pairing_requests_kem_ct_format') then
    alter table public.device_pairing_requests
      add constraint pairing_requests_kem_ct_format
      check (kem_ciphertext is null or (char_length(kem_ciphertext) = 2092 and kem_ciphertext ~ '^[A-Za-z0-9+/]+=$'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'local_codes_kem_pub_format') then
    alter table public.local_pairing_codes
      add constraint local_codes_kem_pub_format
      check (requester_ephemeral_kem_pub is null or (char_length(requester_ephemeral_kem_pub) = 2092 and requester_ephemeral_kem_pub ~ '^[A-Za-z0-9+/]+=$'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'local_codes_kem_ct_format') then
    alter table public.local_pairing_codes
      add constraint local_codes_kem_ct_format
      check (kem_ciphertext is null or (char_length(kem_ciphertext) = 2092 and kem_ciphertext ~ '^[A-Za-z0-9+/]+=$'));
  end if;
end $$;
