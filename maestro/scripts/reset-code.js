// Waits for the SD Chat password reset email in a mail.tm or testmail.app inbox.
// Needs: INBOX_EMAIL, INBOX_PASSWORD. Output: output.RESET_CODE
// GraalJS: no async/await, no fetch, no sleep - http.* and json() only.
var API = 'https://api.mail.tm';
var TIMEOUT_MS = 90000;
var POLL_MS = 3000;

function pause(ms) {
  var until = new Date().getTime() + ms;
  while (new Date().getTime() < until) { /* no sleep in GraalJS */ }
}

// Newest first, as [{ subject, text, html }]. INBOX_PASSWORD is the mailbox
// password for mail.tm and the API key for testmail.app.
var auth = null;
function fetchMessages() {
  var testmail = INBOX_EMAIL.match(/^([^.@]+)\.(.+)@inbox\.testmail\.app$/);
  if (testmail) {
    var res = http.get('https://api.testmail.app/api/json?apikey=' + INBOX_PASSWORD +
      '&namespace=' + testmail[1] + '&tag=' + encodeURIComponent(testmail[2]));
    return res.ok ? json(res.body).emails || [] : [];
  }

  if (!auth) {
    var login = http.post(API + '/token', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: INBOX_EMAIL, password: INBOX_PASSWORD }),
    });
    if (!login.ok) throw new Error('mail.tm login failed: ' + login.status);
    auth = { Authorization: 'Bearer ' + json(login.body).token };
  }
  var list = http.get(API + '/messages', { headers: auth });
  if (!list.ok) return [];
  var messages = [];
  json(list.body)['hydra:member'].forEach(function (item) {
    var full = http.get(API + '/messages/' + item.id, { headers: auth });
    if (!full.ok) return;
    var msg = json(full.body);
    messages.push({ subject: msg.subject, text: msg.text, html: msg.html ? msg.html.join(' ') : '' });
  });
  return messages;
}

var code = null;
var found = false;
var deadline = new Date().getTime() + TIMEOUT_MS;
while (!found && new Date().getTime() < deadline) {
  var messages = fetchMessages();
  for (var i = 0; i < messages.length && !found; i++) {
    if (!/reset/i.test(messages[i].subject)) continue;
    found = true;
    var match = (messages[i].text || '').match(/\b\d{6,10}\b/);
    if (match) code = match[0];
  }
  if (!found) pause(POLL_MS);
}
if (!found) throw new Error('No password reset email within ' + TIMEOUT_MS / 1000 + 's (hourly email limit?)');
if (!code) throw new Error('The reset email has no code: paste supabase/templates/recovery.html into the dashboard template.');
output.RESET_CODE = code;
