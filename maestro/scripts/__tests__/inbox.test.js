/** The mail scripts use mail.tm, and testmail.app when mail.tm has no inbox. */
import { expect, it } from '@jest/globals';
const { readFileSync } = require('fs');
const { join } = require('path');

const reply = (body, status = 200) => ({ ok: status < 300, status, body: JSON.stringify(body) });
const testmailKeys = { MAESTRO_TESTMAIL_NAMESPACE: 'ns1', MAESTRO_TESTMAIL_API_KEY: 'key1' };

/** Runs a script the way Maestro does: http, json, output and the env are globals. */
function run(script, env, routes) {
  const output = {};
  const calls = [];
  const send = (url, options) => {
    calls.push({ url, body: options?.body });
    const route = Object.keys(routes).find((part) => url.includes(part));
    if (!route) throw new Error('unexpected request: ' + url);
    return routes[route];
  };
  const globals = { http: { get: send, post: send }, json: JSON.parse, output, ...env };
  new Function(...Object.keys(globals), readFileSync(join(__dirname, '..', script), 'utf8'))(...Object.values(globals));
  return { output, calls };
}

const noDomains = { 'mail.tm/domains': reply({ 'hydra:member': [] }) };
const testmailUp = { 'testmail.app/api/json': reply({ result: 'success', emails: [] }) };

it('uses mail.tm when it has a domain, without touching testmail.app', () => {
  const { output } = run('create-inbox.js', testmailKeys, {
    'mail.tm/domains': reply({ 'hydra:member': [{ domain: 'mail.example' }] }),
    'mail.tm/accounts': reply({}, 201),
  });
  expect(output.INBOX_EMAIL).toMatch(/@mail\.example$/);
});

it('falls back to testmail.app when mail.tm has no domains', () => {
  const { output } = run('create-inbox.js', testmailKeys, { ...noDomains, ...testmailUp });
  expect(output.INBOX_EMAIL).toMatch(/^ns1\.sdchat-e2e-\d+@inbox\.testmail\.app$/);
  expect(output.INBOX_PASSWORD).toBe('key1');
});

it('says why when neither can be used', () => {
  expect(() => run('create-inbox.js', {}, noDomains)).toThrow(/no domains right now; testmail\.app: .* not set/);
});

const testmailInbox = { INBOX_EMAIL: 'ns1.sdchat-ci-1@inbox.testmail.app', INBOX_PASSWORD: 'key1' };
const supabase = { SUPABASE_URL: 'https://db.example', SUPABASE_KEY: 'pub' };
const link = '<a href="https://c.example/?token_hash=abc_1&amp;type=email">Confirm</a>';

it('confirms from a testmail.app inbox', () => {
  const { output, calls } = run('confirm-email.js', { ...testmailInbox, ...supabase }, {
    'testmail.app/api/json': reply({ result: 'success', emails: [{ subject: 'Confirm', html: link }] }),
    '/auth/v1/verify': reply({}),
  });
  expect(calls[0].url).toContain('namespace=ns1&tag=sdchat-ci-1');
  expect(JSON.parse(calls[1].body).token_hash).toBe('abc_1');
  expect(output.EMAIL_CONFIRMED).toBe('true');
});

it('still confirms from a mail.tm inbox', () => {
  const { output } = run('confirm-email.js', { INBOX_EMAIL: 'a@mail.example', INBOX_PASSWORD: 'p', ...supabase }, {
    'mail.tm/token': reply({ token: 't' }),
    'mail.tm/messages/1': reply({ subject: 'Confirm', text: '', html: [link] }),
    'mail.tm/messages': reply({ 'hydra:member': [{ id: '1' }] }),
    '/auth/v1/verify': reply({}),
  });
  expect(output.EMAIL_CONFIRMED).toBe('true');
});

it('reads the newest reset code from a testmail.app inbox', () => {
  const { output } = run('reset-code.js', testmailInbox, {
    'testmail.app/api/json': reply({
      result: 'success',
      emails: [{ subject: 'Your password reset code', text: 'Code: 12345678' }, { subject: 'Confirm', text: '99999999' }],
    }),
  });
  expect(output.RESET_CODE).toBe('12345678');
});
