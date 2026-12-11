// Keep the same opaque survey code used by Google Forms; never expose it in host listings.
export async function surveyToken(name, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  return tokenForKey(name, key);
}
async function tokenForKey(name, key) {
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('travel-survey-v1:' + name.trim().toLowerCase()));
  return Array.from(new Uint8Array(signature), value => value.toString(16).padStart(2,'0')).join('');
}
export async function surveyStatuses(db, secret, names) {
  const unavailable = () => new Map(names.map(name => [name, {surveyStatus:'unavailable',surveySubmittedAt:null}]));
  if (!names.length) return new Map();
  if (!secret) return unavailable();
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
    const tokens = await Promise.all(names.map(name => tokenForKey(name,key)));
    const {results} = await db.prepare(`SELECT token, response_id, strftime('%Y-%m-%dT%H:%M:%fZ', submitted_at) AS submitted_at
      FROM survey_receipts WHERE token IN (${tokens.map(() => '?').join(',')})`).bind(...tokens).all();
    const receipts = new Map(results.map(row => [row.token,row]));
    return new Map(names.map((name,index) => {
      const row=receipts.get(tokens[index]);
      return [name,{surveyStatus:row?.response_id ? 'submitted' : 'not_submitted',surveySubmittedAt:row?.response_id ? row.submitted_at || null : null}];
    }));
  } catch { return unavailable(); }
}
