// Fails the flow when Supabase has refused to send another confirmation email.
// The limit is set in Supabase: Authentication > Rate Limits. A run over it
// gets this error on sign-up. Called from a `when: visible` branch in the
// sign-up subflows; it only throws, so the failure shows in the run report.
// GraalJS: no async/await, no fetch.
throw new Error(
  'Email rate exceeded. The hourly limit is in Supabase: Authentication > Rate Limits. ' +
  'Please re-run the failed flow in one hour.'
);
