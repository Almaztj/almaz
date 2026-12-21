// Тугмаҳои Қабул/Хато ва Иҷро шуд/Баргардонидан аз Telegram. Танҳо админ.
const DB = 'https://almaz-shop-tj-2026-default-rtdb.firebaseio.com';
const API_KEY = 'AIzaSyCaiZ9EfeiDZvZqJk_3C_yD3ErNyFgZEWA'; // калиди оммавии Firebase (ҳамон, ки дар сайт аст)
const ADMIN_EMAIL = '992870293988@almaz.app';
const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fmt = n => (Math.round(n * 100) / 100).toString();
const pad = n => String(n).padStart(2, '0');
function when(t) {
  const d = new Date((t || Date.now()) + 5 * 3600e3);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth()+1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
let tok = null, tokExp = 0;
async function adminToken() {
  if (tok && Date.now() < tokExp) return tok;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: String(process.env.ADMIN_PASS || '').trim(), returnSecureToken: true })
  });
  const j = await r.json();
  if (!r.ok) throw new Error('admin login failed: ' + ((j.error && j.error.message) || r.status)); tok = j.idToken; tokExp = Date.now() + 50 * 60e3; return tok;
}
const url = (p, t, q = '') => `${DB}/${p}.json?auth=${encodeURIComponent(t)}${q}`;
// транзаксияи оддӣ бо ETag: fn(val) -> арзиши нав ё undefined
async function cas(path, t, fn) {
  for (let i = 0; i < 6; i++) {
    const g = await fetch(url(path, t), { headers: { 'X-Firebase-ETag': 'true' } });
    if (!g.ok) throw new Error('read ' + path + ' ' + g.status);
    const etag = g.headers.get('etag'), val = await g.json(), nv = fn(val);
    if (nv === undefined) return { committed: false, val };
    const p = await fetch(url(path, t), { method: 'PUT', headers: { 'if-match': etag, 'content-type': 'application/json' }, body: JSON.stringify(nv) });
    if (p.ok) return { committed: true, val: nv };
    if (p.status !== 412) throw new Error('write ' + path + ' ' + p.status);
  }
  throw new Error('conflict ' + path);
}
const getj = async (path, t, q) => { const r = await fetch(url(path, t, q)); if (!r.ok) throw new Error('read ' + path + ' ' + r.status); return r.json(); };
const tg = (m, body, tokenName = 'TG_ADMIN_BOT') => fetch(`https://api.telegram.org/bot${process.env[tokenName]}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// хабар ба муштарӣ дар бот (агар ҳисобаш пайваст бошад)
async function tell(uid, text, t) {
  try {
    const id = await getj('tgby/' + uid, t);
    if (id) await tg('sendMessage', { chat_id: id, text, parse_mode: 'HTML' }, 'TG_BOT_TOKEN');
  } catch (e) { console.error('tell failed', e.message); }
}

// бонуси реферал: баъди аввалин харидии иҷрошудаи дӯсти даъватшуда
async function refReward(o, t) {
  try {
    const tgid = await getj('tgby/' + o.uid, t); if (!tgid) return;
    const r = await getj('tgref/' + tgid, t); if (!r || r.paid) return;
    const c = (await getj('tgcfg', t)) || {}, bonus = +c.ref || 0; if (!c.ref_on || !(bonus > 0)) return;
    const L = await getj('tglink/' + r.by, t); if (!L) return;
    const res = await cas(`tgref/${tgid}/paid`, t, cur => cur ? undefined : true); if (!res.committed) return;
    await cas(`users/${L.uid}/bal`, t, v => +(((+v || 0) + bonus)).toFixed(2));
    await fetch(url(`tgref/${tgid}/amt`, t), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(bonus) });
    await tg('sendMessage', { chat_id: r.by, text: `🎁 Дӯсти шумо аввалин харидашро анҷом дод!\n<b>+${fmt(bonus)} сомонӣ</b> ба баланси шумо илова шуд. Ташаккур!`, parse_mode: 'HTML' }, 'TG_BOT_TOKEN');
  } catch (e) { console.error('ref reward failed', e.message); }
}

async function handle(d, t) {
  const [kind, act, id] = d.split(':');
  if (kind === 'ck') {
    const c = await getj('checks/' + id, t);
    if (!c) return { msg: 'Чек ёфт нашуд', label: '⚠️ Чек нест' };
    const res = await cas(`checks/${id}/st`, t, cur => cur === 'new' ? (act === 'ok' ? 'ok' : 'bad') : undefined);
    if (!res.committed) return { msg: 'Аллакай коркард шудааст', label: res.val === 'ok' ? '✅ Қабул шуд' : '❌ Хато' };
    if (act === 'ok') await cas(`users/${c.uid}/bal`, t, v => +(((+v || 0) + c.amt)).toFixed(2));
    if (act === 'ok') await tell(c.uid, `✅ Баланс пур шуд: <b>+${fmt(c.amt)} сомонӣ</b>. Харид кунед 💎`, t); else await tell(c.uid, '❌ Чеки шумо қабул нашуд. Санҷед ва боз фиристед, ё бо админ тамос гиред.', t);
    return act === 'ok' ? { msg: `Қабул шуд: +${fmt(c.amt)} с`, label: `✅ Қабул шуд (+${fmt(c.amt)} с)` } : { msg: 'Чек рад карда шуд', label: '❌ Хато (рад карда шуд)' };
  }
  if (kind === 'od') {
    const o = await getj('orders/' + id, t);
    if (!o) return { msg: 'Харид ёфт нашуд', label: '⚠️ Харид нест' };
    const to = act === 'done' ? 'done' : 'refund';
    const res = await cas(`orders/${id}/st`, t, cur => cur === 'new' ? to : undefined);
    if (!res.committed) return { msg: 'Аллакай коркард шудааст', label: res.val === 'done' ? '✅ Иҷро шуд' : '↩️ Баргардонида шуд' };
    if (to === 'refund') {
      await cas(`users/${o.uid}/bal`, t, v => +(((+v || 0) + o.price)).toFixed(2));
      await tell(o.uid, `↩️ Фармоиши «${esc(o.title)}» баргардонида шуд: <b>+${fmt(o.price)} сомонӣ</b> ба баланс.`, t);
      return { msg: 'Пул баргардонида шуд', label: `↩️ Баргардонида шуд (+${fmt(o.price)} с)` };
    }
    // иҷро шуд: паёми отзыв ба муштарӣ + хабар ба канал (мисли панели админ)
    try {
      const all = (await getj('orders', t, `&orderBy="uid"&equalTo="${o.uid}"`)) || {};
      const L = Object.keys(all).map(k => ({ id: k, ...all[k] })).filter(x => x.st === 'done' || x.id === id);
      const sum = +L.reduce((q, x) => q + (+x.price || 0), 0).toFixed(2);
      await fetch(url('inbox/' + o.uid, t), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        ti: o.title, nm: o.name || '', pr: o.price, cnt: L.length, sum,
        x: 'Муштарии азиз! 🌟\n\nХариди шумо (' + o.title + ') бомуваффақият иҷро шуд. Ташаккури самимӣ, ки моро интихоб кардед 💎\n\nАгар аз хизмат розӣ бошед, лутфан отзыв ва баҳо гузоред. Фикри шумо барои мо хеле муҳим аст ва ба дигар муштариён кумак мекунад. 🙏',
        t: { '.sv': 'timestamp' }, o: id, k: 'rv' }) });
      if (process.env.TG_CHAT_ID) {
        let text = `✅ <b>ХАРИД ИҶРО ШУД!</b>\n\n👤 Мизоҷ: ${esc(o.name || 'Мизоҷ')}\n💎 Харид: ${esc(o.title)} (${fmt(o.price)} TJS)\n📊 Харидҳои умумӣ: ${L.length} маротиба\n💰 Маблағи умумии сарфшуда: ${fmt(sum)} TJS\n📅 Сана: ${when()}`;
        if (process.env.TG_FOOTER) text += '\n\n🤖 ' + esc(process.env.TG_FOOTER);
        await tg('sendMessage', { chat_id: process.env.TG_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }, 'TG_BOT_TOKEN');
      }
    } catch (e) { console.error('post-done failed', e.message); }
    await tell(o.uid, `✅ Фармоиши шумо иҷро шуд: <b>${esc(o.title)}</b> 💎\nАлмос ба ID-и <code>${esc(o.gid)}</code> расид. Ташаккур!`, t);
    await refReward(o, t);
    return { msg: 'Иҷро шуд', label: '✅ Иҷро шуд' };
  }
  return { msg: 'Амал номаълум', label: '' };
}

export default async (req) => {
  const ok = new Response('ok');
  const SEC = process.env.TG_WH_SECRET, ADM = process.env.TG_ADMIN_ID;
  if (!SEC || !ADM || !process.env.ADMIN_PASS || !process.env.TG_ADMIN_BOT) return new Response('not configured', { status: 500 });
  if (req.headers.get('x-telegram-bot-api-secret-token') !== SEC) return new Response('forbidden', { status: 403 });
  let u; try { u = await req.json(); } catch (e) { return ok; }
  const q = u && u.callback_query;
  if (!q) return ok;
  if (String(q.from && q.from.id) !== String(ADM)) { await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Иҷозат нест', show_alert: true }); return ok; }
  const d = String(q.data || '');
  if (!/^(ck:(ok|bad)|od:(done|ref)):[-\w]{10,40}$/.test(d)) { await tg('answerCallbackQuery', { callback_query_id: q.id }); return ok; }
  let r;
  try { r = await handle(d, await adminToken()); } catch (e) { console.error('handle failed', e.message); await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Хато: ' + e.message.slice(0, 150), show_alert: true }); return ok; }
  await tg('answerCallbackQuery', { callback_query_id: q.id, text: r.msg });
  if (r.label && q.message) await tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: r.label, callback_data: 'noop' }]] } });
  return ok;
};
