// Як маротиба кушодан: .../.netlify/functions/tgsetup?key=<TG_WH_SECRET>
export default async (req) => {
  const SEC = process.env.TG_WH_SECRET, BOT = process.env.TG_ADMIN_BOT;
  const k = new URL(req.url).searchParams.get('key');
  if (!SEC || !BOT || k !== SEC) return new Response('forbidden', { status: 403 });
  if (process.env.TG_BOT_TOKEN && process.env.TG_BOT_TOKEN === BOT) return new Response('Xato: TG_ADMIN_BOT va TG_BOT_TOKEN yak xel hastand. TG_ADMIN_BOT bayad tokeni boti NAV (admin) boshad.', { status: 500 });
  const host = new URL(req.url).origin;
  const r = await fetch(`https://api.telegram.org/bot${BOT}/setWebhook`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: host + '/.netlify/functions/tgwebhook', secret_token: SEC, allowed_updates: ['callback_query'], drop_pending_updates: true }) });
  const j = await r.json();
  let j2 = { ok: true };
  if (process.env.TG_BOT_TOKEN) {
    await new Promise(r => setTimeout(r, 2000));
    const r2 = await fetch(`https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}/setWebhook`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: host + '/.netlify/functions/tgbot', secret_token: SEC, allowed_updates: ['message', 'callback_query'] }) });
    j2 = await r2.json();
  }
  const ok = j.ok && j2.ok;
  return new Response(ok ? 'Tayyor ✅ (admin bot + mijoz bot)' : 'Xato: ' + (j.description || '') + ' | ' + (j2.description || ''), { status: ok ? 200 : 500 });
};
