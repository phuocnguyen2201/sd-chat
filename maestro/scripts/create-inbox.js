// Picks a throwaway inbox for a sign-up that has to be confirmed: mail.tm, or
// testmail.app when mail.tm is down or has no domains. testmail.app needs
// MAESTRO_TESTMAIL_NAMESPACE and MAESTRO_TESTMAIL_API_KEY.
// Outputs: output.INBOX_EMAIL, output.INBOX_PASSWORD
// GraalJS: no async/await, no fetch - http.* and json() only.
var API = 'https://api.mail.tm';
var suffix = String(new Date().getTime()) + String(Math.floor(Math.random() * 1e6));
var name = 'sdchat-e2e-' + suffix;

function mailtm() {
  var domains = http.get(API + '/domains');
  if (!domains.ok) throw new Error('domains failed: ' + domains.status);
  var available = json(domains.body)['hydra:member'];
  if (!available.length) throw new Error('no domains right now');

  var address = name + '@' + available[0].domain;
  var password = 'Pw-' + suffix + '-' + Math.random().toString(36).slice(2);
  var created = http.post(API + '/accounts', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: address, password: password }),
  });
  if (created.status !== 201) throw new Error('account failed: ' + created.status);
  output.INBOX_EMAIL = address;
  output.INBOX_PASSWORD = password;
}

// Any tag is an inbox here, so nothing to create; the API key is what reads it.
function testmail() {
  if (typeof MAESTRO_TESTMAIL_NAMESPACE === 'undefined' || typeof MAESTRO_TESTMAIL_API_KEY === 'undefined') {
    throw new Error('MAESTRO_TESTMAIL_NAMESPACE / MAESTRO_TESTMAIL_API_KEY not set');
  }
  var check = http.get('https://api.testmail.app/api/json?apikey=' + MAESTRO_TESTMAIL_API_KEY +
    '&namespace=' + MAESTRO_TESTMAIL_NAMESPACE + '&limit=1');
  if (!check.ok || json(check.body).result !== 'success') throw new Error('check failed: ' + check.status);
  output.INBOX_EMAIL = MAESTRO_TESTMAIL_NAMESPACE + '.' + name + '@inbox.testmail.app';
  output.INBOX_PASSWORD = MAESTRO_TESTMAIL_API_KEY;
}

try {
  mailtm();
} catch (mailtmError) {
  try {
    testmail();
  } catch (testmailError) {
    throw new Error('No inbox. mail.tm: ' + mailtmError.message + '; testmail.app: ' + testmailError.message);
  }
}
