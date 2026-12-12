// scripts/call-test.ts — `npm run call:test -- <number> [--haan]`
// Places ONE short real test call through the running server (default http://localhost:4000, or CALL_TEST_SERVER).
// Same rules as the voice command: the number must be a saved contact (Settings → Phone contacts) AND on
// CALL_ALLOWLIST, and nothing is dialled unless you add --haan. Prints the live status and transcript text.
// Nothing is simulated: without credentials it prints the missing env names and stops.
const args = process.argv.slice(2);
const number = args.find((a) => !a.startsWith('--'));
const haan = args.includes('--haan');
const BASE = (process.env.CALL_TEST_SERVER || 'http://localhost:4000').replace(/\/$/, '');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = async (p: string, body: unknown) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) as any };
};

async function main() {
  if (!number) {
    console.log('Usage: npm run call:test -- <10-digit or +91 number> [--haan]');
    process.exit(2);
  }
  let setup: any;
  try { setup = await (await fetch(`${BASE}/api/calls/setup`)).json(); } catch {
    console.log(`CALL_SERVER_UNREACHABLE — no server at ${BASE}. Next step: start it (cd server && npx tsx index.ts).`);
    process.exit(1);
  }
  if (!setup.ready) {
    console.log(`CALL_NOT_SET_UP — missing: ${[...setup.missing, ...(setup.public_problem ? [setup.public_problem] : [])].join(', ')}`);
    console.log('Next step: add them to server/.env (see .env.example) and restart the server. No call was made.');
    process.exit(1);
  }
  if (setup.warning === 'tunnel') console.log('Note: PUBLIC_BASE_URL is a trycloudflare address; it changes when the tunnel restarts.');
  const plan = await post('/api/calls/test-plan', { phone: number, lang: 'en' });
  if (!plan.ok) {
    console.log(`${plan.j.error} — ${plan.j.message} Next step: ${plan.j.next_step}`);
    process.exit(1);
  }
  console.log(`Plan: ${plan.j.say}`);
  if (!haan) {
    await post(`/api/calls/${plan.j.call.id}/cancel`, {});
    console.log('Not dialled. Run again with --haan to place the call.');
    process.exit(0);
  }
  const d = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
  if (!d.ok) {
    console.log(`${d.j.error} — ${d.j.message} Next step: ${d.j.next_step}`);
    process.exit(1);
  }
  console.log(d.j.say);
  let lastStatus = '';
  let shown = 0;
  for (let i = 0; i < 180; i++) {
    await sleep(1000);
    const j = await (await fetch(`${BASE}/api/calls/${plan.j.call.id}`)).json() as any;
    const c = j.call;
    if (!c) break;
    if (c.status !== lastStatus) { console.log(`[status] ${c.status}${c.error_code ? ` (${c.error_code})` : ''}`); lastStatus = c.status; }
    for (const l of c.transcript.slice(shown)) console.log(`  ${l.who === 'ai' ? 'AI' : 'Them'}: ${l.text}`);
    shown = c.transcript.length;
    if (c.ended) {
      if (c.answer_text) console.log(`[answer] ${c.answer_text}${c.answer_date ? ` (date parsed by code: ${c.answer_date})` : ''}`);
      process.exit(c.status === 'completed' ? 0 : 1);
    }
  }
  console.log('Stopped watching after 3 minutes; check the call card in the app.');
  process.exit(1);
}
main().catch((e) => { console.error(e?.message || e); process.exit(1); });
