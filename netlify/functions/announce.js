const DB = 'https://almaz-shop-tj-2026-default-rtdb.firebaseio.com';
const ADMIN = '992870293988@almaz.app';
const seen = new Set();   // ҳимояи ибтидоӣ аз такрор
const last = {};          // маҳдудияти суръат

const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fmt = n => (Math.round(n * 100) / 100).toString();
const pad = n => String(n).padStart(2, '0');
function when(t) {
  const d = new Date((t || Date.now()) + 5 * 3600e3); // Душанбе UTC+5
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth()+1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
function claims(token) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); } catch (e) { return {}; }
}
const out = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const userOrders = async (uid, token) => {
  const r = await fetch(`${DB}/orders.json?orderBy="uid"&equalTo="${uid}"&auth=${encodeURIComponent(token)}`);
  if (!r.ok) return null;
  const all = (await r.json()) || {};
  return Object.keys(all).map(k => Object.assign({ id: k }, all[k]));
};

export default async (req) => {
  if (req.method !== 'POST') return out({ error: 'post only' }, 405);
  const BOT = process.env.TG_BOT_TOKEN, CHAT = process.env.TG_CHAT_ID;
  if (!BOT || !CHAT) return out({ error: 'not configured' }, 500);
  let b; try { b = await req.json(); } catch (e) { return out({ error: 'bad json' }, 400); }
  const token = String(b.token || ''), c = claims(token), uid = c.user_id || '';
  if (!uid) return out({ error: 'bad token' }, 401);
  if (last[uid] && Date.now() - last[uid] < 1500) return out({ error: 'slow down' }, 429);
  last[uid] = Date.now();

  let text = '';
  if (b.type === 'done') {
    // Танҳо админ: харид иҷро шуд
    if (String(c.email || '').toLowerCase() !== ADMIN) return out({ error: 'admin only' }, 403);
    const id = String(b.id || '');
    if (!id || seen.has(id)) return out({ ok: 1, skipped: 1 });
    const r = await fetch(`${DB}/orders/${encodeURIComponent(id)}.json?auth=${encodeURIComponent(token)}`);
    const o = r.ok ? await r.json() : null;
    if (!o || o.st !== 'done') return out({ error: 'not done' }, 409);
    seen.add(id);
    const list = (await userOrders(o.uid, token)) || [];
    const done = list.filter(x => x.st === 'done');
    const total = done.reduce((s, x) => s + (+x.price || 0), 0);
    text = `✅ <b>ХАРИД ИҶРО ШУД!</b>\n\n👤 Мизоҷ: ${esc(o.name || 'Мизоҷ')}\n💎 Харид: ${esc(o.title)} (${fmt(o.price)} TJS)\n📊 Харидҳои умумӣ: ${done.length} маротиба\n💰 Маблағи умумии сарфшуда: ${fmt(total)} TJS\n📅 Сана: ${when()}`;
    if (process.env.TG_FOOTER) text += '\n\n🤖 ' + esc(process.env.TG_FOOTER);
  } else if (b.type === 'review') {
    // Отзыви воқеии муштарӣ бо баҳои худаш
    const list = await userOrders(uid, token);
    if (!list) return out({ error: 'auth failed' }, 401);
    const done = list.filter(x => x.st === 'done');
    if (!done.length) return out({ error: 'no completed orders' }, 403);
    const rate = Math.min(5, Math.max(1, parseInt(b.rate, 10) || 5));
    const total = done.reduce((s, x) => s + (+x.price || 0), 0);
    let o = done.sort((x, y) => (y.t || 0) - (x.t || 0))[0];
    if (b.oid) {
      o = done.find(x => x.id === String(b.oid));
      if (!o) return out({ error: 'order not done' }, 403);
      if (seen.has('rv' + o.id)) return out({ ok: 1, skipped: 1 });
      seen.add('rv' + o.id);
    }
    text = `💬 <b>ОТЗЫВИ НАВИ МУШТАРӢ!</b>\n\n⭐ Баҳо: ${'⭐'.repeat(rate)} ${rate}/5\n👤 Мизоҷ: ${esc(o.name || 'Мизоҷ')}\n🛒 Харид: ${esc(o.title)}\n📊 Харидҳои умумӣ: ${done.length} маротиба\n💰 Маблағи умумии сарфшуда: ${fmt(total)} TJS\n✍️ Отзыв: ${esc(String(b.text || '').slice(0, 300)) || '—'}\n📅 Сана: ${when()}`;
    if (process.env.TG_FOOTER) text += '\n\n✅ Харидори тасдиқшуда · ' + esc(process.env.TG_FOOTER);
  } else return out({ error: 'bad type' }, 400);

  const tg = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  return out({ ok: tg.ok }, tg.ok ? 200 : 502);
};
