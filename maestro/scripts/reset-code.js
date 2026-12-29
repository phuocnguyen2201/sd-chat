// Waits for the SD Chat password reset email in a mail.tm inbox.
// Needs: INBOX_EMAIL, INBOX_PASSWORD. Output: output.RESET_CODE
// GraalJS: no async/await, no fetch, no sleep - http.* and json() only.
var API = 'https://api.mail.tm';
var TIMEOUT_MS = 90000;
var POLL_MS = 3000;

function pause(ms) {
  var until = new Date().getTime() + ms;
  while (new Date().getTime() < until) { /* no sleep in GraalJS */ }
}

var login = http.post(API + '/token', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ address: INBOX_EMAIL, password: INBOX_PASSWORD }),
});
if (!login.ok) throw new Error('mail.tm login failed: ' + login.status);
var auth = { Authorization: 'Bearer ' + json(login.body).token };

var code = null;
var found = false;
var deadline = new Date().getTime() + TIMEOUT_MS;
while (!found && new Date().getTime() < deadline) {
  var list = http.get(API + '/messages', { headers: auth });
  if (list.ok) {
    // Newest first.
    var messages = json(list.body)['hydra:member'];
    for (var i = 0; i < messages.length && !found; i++) {
      if (!/reset/i.test(messages[i].subject)) continue;
      var full = http.get(API + '/messages/' + messages[i].id, { headers: auth });
      if (!full.ok) continue;
      found = true;
      var match = (json(full.body).text || '').match(/\b\d{6,10}\b/);
      if (match) code = match[0];
    }
  }
  if (!found) pause(POLL_MS);
}
if (!found) throw new Error('No password reset email within ' + TIMEOUT_MS / 1000 + 's (hourly email limit?)');
if (!code) throw new Error('The reset email has no code: paste supabase/templates/recovery.html into the dashboard template.');
output.RESET_CODE = code;
