-- Post-quantum columns (documentation/pqc-remediation.md, steps B-E):
-- format checks, who may write them, the v1/v2 wrap rules on
-- conversation_participants, and the pairing tables staying function-only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- Base64 shapes of the right size: ML-KEM key / ciphertext, ML-DSA key, ML-DSA signature.
create function tests.kem() returns text language sql as $$ select repeat('A', 2091) || '=' $$;
create function tests.dsa_key() returns text language sql as $$ select repeat('A', 3456) $$;
create function tests.dsa_sig() returns text language sql as $$ select repeat('A', 6170) || '==' $$;
grant execute on all functions in schema tests to authenticated;

-- Columns ------------------------------------------------------------------
select has_column('public', 'profiles', 'kem_public_key', 'profiles.kem_public_key exists');
select has_column('public', 'profiles', 'pq_signing_public_key', 'profiles.pq_signing_public_key exists');
select has_column('public', 'conversation_participants', 'kem_ciphertext', 'participants.kem_ciphertext exists');
select col_default_is('public', 'conversation_participants', 'wrap_version', '1', 'wrap_version defaults to 1');
select has_column('public', 'messages', 'pq_signature', 'messages.pq_signature exists');
select has_column('public', 'device_pairing_requests', 'requesting_ephemeral_kem_public_key', 'pairing request KEM key exists');
select has_column('public', 'device_pairing_requests', 'kem_ciphertext', 'pairing request KEM ciphertext exists');
select has_column('public', 'local_pairing_codes', 'requester_ephemeral_kem_pub', 'local code KEM key exists');
select has_column('public', 'local_pairing_codes', 'kem_ciphertext', 'local code KEM ciphertext exists');

-- Grants -------------------------------------------------------------------
select ok(
  has_column_privilege('authenticated', 'public.conversation_participants', 'kem_ciphertext', 'update')
  and has_column_privilege('authenticated', 'public.conversation_participants', 'wrap_version', 'update'),
  'members can write the two new key columns');
select ok(
  not has_column_privilege('authenticated', 'public.local_pairing_codes', 'kem_ciphertext', 'select')
  and not has_column_privilege('authenticated', 'public.device_pairing_requests', 'kem_ciphertext', 'select'),
  'the pairing tables stay function-only');

-- Fixtures: A and B in a DM.
insert into auth.users (id, email) values
  ('a9000000-0000-0000-0000-000000000001', 'pq-a@test.local'),
  ('b9000000-0000-0000-0000-000000000002', 'pq-b@test.local');
insert into public.conversations (id, is_group, created_by) values
  ('c9000000-0000-0000-0000-000000000000', false, 'a9000000-0000-0000-0000-000000000001');
insert into public.conversation_participants (conversation_id, user_id) values
  ('c9000000-0000-0000-0000-000000000000', 'a9000000-0000-0000-0000-000000000001'),
  ('c9000000-0000-0000-0000-000000000000', 'b9000000-0000-0000-0000-000000000002');

-- Profiles (step B) ----------------------------------------------------------
select tests.login('a9000000-0000-0000-0000-000000000001');
select lives_ok(
  $$update public.profiles set kem_public_key = tests.kem(), pq_signing_public_key = tests.dsa_key()
     where id = 'a9000000-0000-0000-0000-000000000001'$$,
  'the owner publishes PQ keys of the right size');
select throws_ok(
  $$update public.profiles set kem_public_key = repeat('A', 2090) || '=='
     where id = 'a9000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a KEM key of the wrong size is refused');
select throws_ok(
  $$update public.profiles set pq_signing_public_key = repeat('A', 3455) || '!'
     where id = 'a9000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a PQ signing key that is not base64 is refused');
update public.profiles set kem_public_key = tests.kem() where id = 'b9000000-0000-0000-0000-000000000002';
reset role;
select is(
  (select kem_public_key from public.profiles where id = 'b9000000-0000-0000-0000-000000000002'),
  null, 'A cannot write B''s KEM key');

-- Conversation key rows (step C) -------------------------------------------
select tests.login('a9000000-0000-0000-0000-000000000001');
select lives_ok(
  $$update public.conversation_participants
       set wrapped_key = 'kB', key_nonce = 'nB', other_party_pub_key = 'pubA',
           kem_ciphertext = tests.kem(), wrap_version = 2
     where conversation_id = 'c9000000-0000-0000-0000-000000000000'
       and user_id = 'b9000000-0000-0000-0000-000000000002'$$,
  'A fills B''s empty row with a v2 wrap');
reset role;
select is(
  (select wrapped_by from public.conversation_participants
    where conversation_id = 'c9000000-0000-0000-0000-000000000000' and user_id = 'b9000000-0000-0000-0000-000000000002'),
  'a9000000-0000-0000-0000-000000000001'::uuid, 'a v2 wrap records its writer');

select tests.login('b9000000-0000-0000-0000-000000000002');
select throws_ok(
  $$update public.conversation_participants set kem_ciphertext = null
     where conversation_id = 'c9000000-0000-0000-0000-000000000000'
       and user_id = 'b9000000-0000-0000-0000-000000000002'$$,
  '23514', null, 'a v2 row without a KEM ciphertext is refused');
select throws_ok(
  $$update public.conversation_participants set wrap_version = 1
     where conversation_id = 'c9000000-0000-0000-0000-000000000000'
       and user_id = 'b9000000-0000-0000-0000-000000000002'$$,
  '23514', null, 'a v1 row with a KEM ciphertext is refused');
select throws_ok(
  $$update public.conversation_participants set kem_ciphertext = 'short'
     where conversation_id = 'c9000000-0000-0000-0000-000000000000'
       and user_id = 'b9000000-0000-0000-0000-000000000002'$$,
  '23514', null, 'a KEM ciphertext of the wrong size is refused');

-- B corrects other_party_pub_key only: still v2, still A's wrap.
update public.conversation_participants set other_party_pub_key = 'pubA2'
 where conversation_id = 'c9000000-0000-0000-0000-000000000000'
   and user_id = 'b9000000-0000-0000-0000-000000000002';
reset role;
select is(
  (select (wrap_version, wrapped_by)::text from public.conversation_participants
    where conversation_id = 'c9000000-0000-0000-0000-000000000000' and user_id = 'b9000000-0000-0000-0000-000000000002'),
  '(2,a9000000-0000-0000-0000-000000000001)', 'correcting the public key keeps v2 and wrapped_by');

-- An older app re-wraps B's row the v1 way (wrapped_key / key_nonce only).
select tests.login('b9000000-0000-0000-0000-000000000002');
update public.conversation_participants
   set wrapped_key = 'kB-v1', key_nonce = 'nB-v1', other_party_pub_key = 'pubB'
 where conversation_id = 'c9000000-0000-0000-0000-000000000000'
   and user_id = 'b9000000-0000-0000-0000-000000000002';
reset role;
select is(
  (select (wrap_version, kem_ciphertext is null, wrapped_by)::text from public.conversation_participants
    where conversation_id = 'c9000000-0000-0000-0000-000000000000' and user_id = 'b9000000-0000-0000-0000-000000000002'),
  '(1,t,b9000000-0000-0000-0000-000000000002)', 'a v1-style write over a v2 row marks it v1');

-- A new KEM ciphertext alone is a new wrap too.
select tests.login('a9000000-0000-0000-0000-000000000001');
update public.conversation_participants
   set wrapped_key = 'kA', key_nonce = 'nA', other_party_pub_key = 'pubA',
       kem_ciphertext = tests.kem(), wrap_version = 2
 where conversation_id = 'c9000000-0000-0000-0000-000000000000'
   and user_id = 'a9000000-0000-0000-0000-000000000001';
reset role;
select tests.login('b9000000-0000-0000-0000-000000000002');
-- B can't touch A's filled row (participants_update_key_columns).
update public.conversation_participants set kem_ciphertext = repeat('B', 2091) || '='
 where conversation_id = 'c9000000-0000-0000-0000-000000000000'
   and user_id = 'a9000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select kem_ciphertext from public.conversation_participants
    where conversation_id = 'c9000000-0000-0000-0000-000000000000' and user_id = 'a9000000-0000-0000-0000-000000000001'),
  tests.kem(), 'another member cannot replace a filled row''s KEM ciphertext');
select is(
  (select wrapped_by from public.conversation_participants
    where conversation_id = 'c9000000-0000-0000-0000-000000000000' and user_id = 'a9000000-0000-0000-0000-000000000001'),
  'a9000000-0000-0000-0000-000000000001'::uuid, 'the owner''s own v2 wrap records them');

-- Messages (step E) ----------------------------------------------------------
select tests.login('a9000000-0000-0000-0000-000000000001');
select lives_ok(
  $$insert into public.messages (id, conversation_id, sender_id, message_type, content, signature, pq_signature)
    values ('e9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000000',
            'a9000000-0000-0000-0000-000000000001', 'text', 'c', null, tests.dsa_sig())$$,
  'a message with an ML-DSA-87 signature of the right size is accepted');
select throws_ok(
  $$insert into public.messages (conversation_id, sender_id, message_type, content, pq_signature)
    values ('c9000000-0000-0000-0000-000000000000', 'a9000000-0000-0000-0000-000000000001', 'text', 'c', repeat('A', 86) || '==')$$,
  '23514', null, 'a PQ signature of the wrong size is refused');
select is(
  (select pq_signature from public.get_messages_with_reactions('c9000000-0000-0000-0000-000000000000')
    where id = 'e9000000-0000-0000-0000-000000000001'),
  tests.dsa_sig(), 'get_messages_with_reactions returns pq_signature');
select ok(
  not has_function_privilege('anon', 'public.get_messages_with_reactions(uuid)', 'execute'),
  'the recreated RPC is still closed to anon');
reset role;

-- Pairing (step D) -----------------------------------------------------------
select throws_ok(
  $$insert into public.local_pairing_codes (user_id, code_hash, kem_ciphertext)
    values ('a9000000-0000-0000-0000-000000000001', 'h', 'short')$$,
  '23514', null, 'a local code KEM ciphertext of the wrong size is refused');

select * from finish();
rollback;
