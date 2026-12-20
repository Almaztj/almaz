// Паёми шахсӣ ба админ: чеки нав ва харидҳои нав (бо тугмаҳо). Ба муштариён ва канал намеравад.
const DB = 'https://almaz-shop-tj-2026-default-rtdb.firebaseio.com';
const seen = new Set();
const last = {};
const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fmt = n => (Math.round(n * 100) / 100).toString();
const pad = n => String(n).padStart(2, '0');
function when(t) {
  const d = new Date((t || Date.now()) + 5 * 3600e3);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth()+1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
const claims = t => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); } catch (e) { return {}; } };
const out = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const mine = async (col, uid, token) => {
  const r = await fetch(`${DB}/${col}.json?orderBy="uid"&equalTo="${uid}"&auth=${encodeURIComponent(token)}`);
  if (!r.ok) return null;
  return (await r.json()) || {};
};

export default async (req) => {
  if (req.method !== 'POST') return out({ error: 'post only' }, 405);
  const BOT = process.env.TG_ADMIN_BOT, ADM = process.env.TG_ADMIN_ID;
  if (!BOT || !ADM) return out({ error: 'not configured' }, 500);
  let b; try { b = await req.json(); } catch (e) { return out({ error: 'bad json' }, 400); }
  const token = String(b.token || ''), uid = claims(token).user_id || '';
  if (!uid) return out({ error: 'bad token' }, 401);
  const id = String(b.id || '');
  if (!/^[-\w]{10,40}$/.test(id)) return out({ error: 'bad id' }, 400);
  const key = b.type + id;
  if (seen.has(key)) return out({ ok: 1, skipped: 1 });
  const L = (last[uid] = (last[uid] || []).filter(t => Date.now() - t < 60000));
  if (L.length >= 30) return out({ error: 'slow down' }, 429);
  L.push(Date.now());

  let text = '', kb = null, photo = null;
  if (b.type === 'check') {
    const all = await mine('checks', uid, token);
    const c = all && all[id];
    if (!c || c.st !== 'new') return out({ error: 'no such check' }, 404);
    text = `💳 <b>ЧЕКИ НАВИ ПУРКУНИИ БАЛАНС</b>\n\n📱 Муштарӣ: +${esc(c.phone)}\n💰 Маблағ: <b>${fmt(c.amt)} TJS</b>\n🏦 Бонк: ${esc(c.bank)} ${esc(c.cn)}\n📅 ${when()}`;
    kb = [[{ text: '✅ Қабул', callback_data: 'ck:ok:' + id }, { text: '❌ Хато', callback_data: 'ck:bad:' + id }]];
    if (typeof b.img === 'string' && /^data:image\/jpeg;base64,/.test(b.img) && b.img.length < 700000) photo = b.img;
  } else if (b.type === 'order') {
    const all = await mine('orders', uid, token);
    const o = all && all[id];
    if (!o || o.st !== 'new') return out({ error: 'no such order' }, 404);
    text = `🛒 <b>ХАРИДИ НАВ</b>\n\n📱 Муштарӣ: +${esc(o.phone)}\n💎 Маҳсулот: <b>${esc(o.title)}</b> (${fmt(o.price)} TJS)\n🎮 ID: <code>${esc(o.gid)}</code>${o.name ? '\n👤 Ник: ' + esc(o.name) : ''}\n📅 ${when()}`;
    kb = [[{ text: '✅ Иҷро шуд', callback_data: 'od:done:' + id }, { text: '↩️ Баргардонидан', callback_data: 'od:ref:' + id }]];
  } else return out({ error: 'bad type' }, 400);
  seen.add(key);

  let tg;
  if (photo) {
    const fd = new FormData();
    fd.append('chat_id', ADM); fd.append('caption', text); fd.append('parse_mode', 'HTML');
    fd.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
    fd.append('photo', new Blob([Buffer.from(photo.split(',')[1], 'base64')], { type: 'image/jpeg' }), 'check.jpg');
    tg = await fetch(`https://api.telegram.org/bot${BOT}/sendPhoto`, { method: 'POST', body: fd });
  } else {
    tg = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: ADM, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } })
    });
  }
  if (!tg.ok) console.error('telegram failed', tg.status, await tg.text());
  return out({ ok: tg.ok }, tg.ok ? 200 : 502);
};
