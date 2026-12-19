// Як маротиба кушодан: .../.netlify/functions/tgsetup?key=<TG_WH_SECRET>
export default async (req) => {
  const SEC = process.env.TG_WH_SECRET, BOT = process.env.TG_BOT_TOKEN;
  const k = new URL(req.url).searchParams.get('key');
  if (!SEC || !BOT || k !== SEC) return new Response('forbidden', { status: 403 });
  const host = new URL(req.url).origin;
  const r = await fetch(`https://api.telegram.org/bot${BOT}/setWebhook`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: host + '/.netlify/functions/tgwebhook', secret_token: SEC, allowed_updates: ['callback_query'], drop_pending_updates: true }) });
  const j = await r.json();
  return new Response(j.ok ? 'Tayyor ✅ (webhook set)' : 'Xato: ' + (j.description || r.status), { status: j.ok ? 200 : 500 });
};
