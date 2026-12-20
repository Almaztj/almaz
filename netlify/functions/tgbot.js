// Боти муштариён: /start, санҷиши обуна, меню, нархнома аз сайт.
const DB = 'https://almaz-shop-tj-2026-default-rtdb.firebaseio.com';
const SITE = 'https://almaz-ff-shop-ddmn.netlify.app';
const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fmt = n => (Math.round(n * 100) / 100).toString();
const tg = (m, body) => fetch(`https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({}));

// ---- маълумот дар Firebase (бо вуруди админ) ----
const API_KEY = 'AIzaSyCaiZ9EfeiDZvZqJk_3C_yD3ErNyFgZEWA';
const ADMIN_EMAIL = '992870293988@almaz.app';
let _tok = null, _exp = 0;
async function adminToken() {
  if (_tok && Date.now() < _exp) return _tok;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: String(process.env.ADMIN_PASS || '').trim(), returnSecureToken: true }) });
  const j = await r.json(); if (!r.ok) throw new Error('admin login failed');
  _tok = j.idToken; _exp = Date.now() + 50 * 60e3; return _tok;
}
async function dbGet(p, q = '') { const t = await adminToken(); const r = await fetch(`${DB}/${p}.json?auth=${encodeURIComponent(t)}${q}`); return r.ok ? r.json() : null; }
async function dbSet(p, v) { const t = await adminToken(); await fetch(`${DB}/${p}.json?auth=${encodeURIComponent(t)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) }); }
async function dbDel(p) { const t = await adminToken(); await fetch(`${DB}/${p}.json?auth=${encodeURIComponent(t)}`, { method: 'DELETE' }); }
const isAdm = id => process.env.TG_ADMIN_ID && String(id) === String(process.env.TG_ADMIN_ID);
const BCB = '📢 Паём ба ҳама';
async function regUser(id) { try { await dbSet('tgusers/' + id, 1); } catch (e) { console.error('reg', e.message); } }
async function bcSend(chat, st) {
  const ids = Object.keys((await dbGet('tgusers', '&shallow=true')) || {}).sort();
  let i = st.cursor || 0, sent = st.sent || 0, fail = st.fail || 0; const t0 = Date.now();
  while (i < ids.length && Date.now() - t0 < 7000) {
    const r = await tg('sendMessage', { chat_id: ids[i], text: st.text, disable_web_page_preview: true });
    if (r.ok) sent++; else { fail++; if (r.error_code === 403 || r.error_code === 400) await dbDel('tgusers/' + ids[i]).catch(() => {}); }
    i++; await new Promise(r => setTimeout(r, 40));
  }
  if (i >= ids.length) { await dbDel('tgstate/bc'); await tg('sendMessage', { chat_id: chat, text: `✅ Тамом шуд.\nФиристода шуд: ${sent}\nНарасид: ${fail}` }); }
  else { await dbSet('tgstate/bc', { ...st, mode: 'send', cursor: i, sent, fail }); await tg('sendMessage', { chat_id: chat, text: `⏳ ${i} аз ${ids.length} фиристода шуд. Барои идома тугмаро пахш кунед.`, reply_markup: { inline_keyboard: [[{ text: '▶️ Идома', callback_data: 'bc:go' }]] } }); }
}
const B = { buy: '💎 Харидани алмос', price: '📋 Нархнома', adm: '👨‍💻 Тамос бо Админ', rev: '⭐ Отзивҳо' };
const MENU0 = { keyboard: [[{ text: B.buy }, { text: B.price }], [{ text: B.adm }, { text: B.rev }]], resize_keyboard: true, is_persistent: true };
const MENU = id => isAdm(id) ? { ...MENU0, keyboard: [...MENU0.keyboard, [{ text: BCB }]] } : MENU0;

function link(v) { v = String(v || '').trim(); if (!v) return ''; if (/^https?:\/\//.test(v)) return v; return 'https://t.me/' + v.replace(/^@/, ''); }
async function chanLink() {
  if (process.env.TG_CHAN_LINK) return link(process.env.TG_CHAN_LINK);
  const c = await tg('getChat', { chat_id: process.env.TG_CHAT_ID });
  const r = c && c.result; return r && r.username ? 'https://t.me/' + r.username : (r && r.invite_link) || '';
}
async function supportLink() {
  if (process.env.TG_ADMIN_LINK) return link(process.env.TG_ADMIN_LINK);
  try { const s = await (await fetch(`${DB}/settings/support.json`)).json(); if (s && s.tg) return link(s.tg); } catch (e) {}
  return SITE;
}
// санҷиши обуна: канали асосӣ (+ канали отзивҳо, агар TG_REV_CHAT гузошта шуда бошад)
async function subscribed(uid) {
  const ids = [process.env.TG_CHAT_ID, process.env.TG_REV_CHAT].filter(Boolean);
  for (const id of ids) {
    const r = await tg('getChatMember', { chat_id: id, user_id: uid });
    if (!r.ok) return true; // бот дар канал админ нест -> монеъ намешавем
    if (!['creator', 'administrator', 'member', 'restricted'].includes(r.result.status)) return false;
    if (r.result.status === 'restricted' && r.result.is_member === false) return false;
  }
  return true;
}
async function subMsg(chat) {
  const row = [], cl = await chanLink();
  if (cl) row.push([{ text: '📢 Канали мо', url: cl }]);
  if (process.env.TG_REV_LINK) row.push([{ text: '⭐ Канали отзивҳо', url: link(process.env.TG_REV_LINK) }]);
  row.push([{ text: '✅ Санҷиш', callback_data: 'sub' }]);
  await tg('sendMessage', { chat_id: chat, text: '👋 Хуш омадед!\n\nБарои истифодаи бот аввал ба каналҳои мо обуна шавед, баъд тугмаи «✅ Санҷиш»-ро пахш кунед.', reply_markup: { inline_keyboard: row } });
}
async function welcome(chat, uid) {
  await tg('sendMessage', { chat_id: chat, text: '💎 <b>Almaz Shop TJ</b>\n\nАлмоси Free Fire бо нархи арзон, зуд ва бехатар.\nАз меню чизи лозимаро интихоб кунед 👇', parse_mode: 'HTML', reply_markup: MENU(uid) });
}
async function prices(chat) {
  let p = {}; try { p = await (await fetch(`${DB}/products.json`)).json() || {}; } catch (e) {}
  const list = Object.values(p).filter(x => x && x.n).sort((a, b) => (a.o || 0) - (b.o || 0));
  if (!list.length) { await tg('sendMessage', { chat_id: chat, text: 'Нархнома ҳоло холӣ аст.' }); return; }
  const g = {}; list.forEach(x => (g[x.c || 'Дигар'] = g[x.c || 'Дигар'] || []).push(x));
  let t = '📋 <b>НАРХНОМА</b>\n';
  for (const c in g) { t += `\n<b>${esc(c)}</b>\n`; g[c].forEach(x => { t += `▫️ ${esc(x.n)} — <b>${fmt(x.p)} сомонӣ</b>\n`; }); }
  t += '\n💎 Барои харид тугмаи «Харидани алмос»-ро пахш кунед.';
  await tg('sendMessage', { chat_id: chat, text: t.slice(0, 4000), parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '💎 Харидан дар сайт', url: SITE }]] } });
}
async function route(chat, uid, text) {
  if (text === B.buy) return tg('sendMessage', { chat_id: chat, text: '💎 Харид дар сайт — осон ва зуд:', reply_markup: { inline_keyboard: [[{ text: '💎 Кушодани сайт', url: SITE }]] } });
  if (text === B.price) return prices(chat);
  if (text === B.adm) return tg('sendMessage', { chat_id: chat, text: '👨‍💻 Бо админ тамос гиред:', reply_markup: { inline_keyboard: [[{ text: '💬 Навиштан ба админ', url: await supportLink() }]] } });
  if (text === B.rev) {
    const l = process.env.TG_REV_LINK ? link(process.env.TG_REV_LINK) : await chanLink();
    return tg('sendMessage', { chat_id: chat, text: '⭐ Фикри харидорони мо:', reply_markup: { inline_keyboard: [[{ text: '⭐ Кушодани отзивҳо', url: l || SITE }]] } });
  }
  return welcome(chat);
}
export default async (req) => {
  const ok = new Response('ok');
  const SEC = process.env.TG_WH_SECRET;
  if (!SEC || !process.env.TG_BOT_TOKEN) return new Response('not configured', { status: 500 });
  if (req.headers.get('x-telegram-bot-api-secret-token') !== SEC) return new Response('forbidden', { status: 403 });
  let u; try { u = await req.json(); } catch (e) { return ok; }
  try {
    const q = u.callback_query;
    if (q) {
      if (/^(ck|od):/.test(String(q.data || ''))) { // тугмаҳои админ -> tgwebhook
        await fetch(new URL(req.url).origin + '/.netlify/functions/tgwebhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SEC }, body: JSON.stringify(u) });
        return ok;
      }
      if (/^bc:/.test(String(q.data || ''))) {
        await tg('answerCallbackQuery', { callback_query_id: q.id });
        if (!isAdm(q.from.id)) return ok;
        const st = await dbGet('tgstate/bc');
        if (q.data === 'bc:no') { await dbDel('tgstate/bc'); await tg('sendMessage', { chat_id: q.message.chat.id, text: 'Бекор карда шуд.' }); }
        else if (st && st.text && (st.mode === 'prev' || st.mode === 'send')) await bcSend(q.message.chat.id, st);
        return ok;
      }
      if (q.data === 'sub') {
        if (await subscribed(q.from.id)) { await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Ташаккур! ✅' }); await regUser(q.from.id); await welcome(q.message.chat.id, q.from.id); }
        else await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Ҳанӯз обуна нашудаед ❗', show_alert: true });
      } else await tg('answerCallbackQuery', { callback_query_id: q.id });
      return ok;
    }
    const m = u.message;
    if (!m || !m.chat || m.chat.type !== 'private' || !m.from || m.from.is_bot) return ok;
    const t = String(m.text || '');
    if (isAdm(m.from.id)) {
      if (t === BCB) { await dbSet('tgstate/bc', { mode: 'wait' }); await tg('sendMessage', { chat_id: m.chat.id, text: '✍️ Матни паёмро нависед. Ин паём ба ҳамаи муштариёни бот меравад.\nБарои бекор кардан: /cancel' }); return ok; }
      if (t === '/cancel') { await dbDel('tgstate/bc'); await tg('sendMessage', { chat_id: m.chat.id, text: 'Бекор карда шуд.' }); return ok; }
      const st = await dbGet('tgstate/bc');
      if (st && st.mode === 'wait' && t && !t.startsWith('/') && !Object.values(B).includes(t)) {
        await dbSet('tgstate/bc', { mode: 'prev', text: t.slice(0, 3500) });
        const n = Object.keys((await dbGet('tgusers', '&shallow=true')) || {}).length;
        await tg('sendMessage', { chat_id: m.chat.id, text: `👀 Пешнамоиш:\n\n${t.slice(0, 3500)}\n\n— Гирандагон: ${n}`, reply_markup: { inline_keyboard: [[{ text: '✅ Фиристодан', callback_data: 'bc:go' }, { text: '❌ Бекор', callback_data: 'bc:no' }]] } });
        return ok;
      }
    }
    if (!isAdm(m.from.id) && !(await subscribed(m.from.id))) { await subMsg(m.chat.id); return ok; }
    if (t.startsWith('/start')) { await regUser(m.from.id); await welcome(m.chat.id, m.from.id); } else await route(m.chat.id, m.from.id, t);
  } catch (e) { console.error('bot', e.message); }
  return ok;
};
