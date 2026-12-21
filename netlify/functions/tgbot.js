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

// ================= Харид, профил ва пур кардани баланс дар бот =================
let ORIGIN = SITE;
const SV = { '.sv': 'timestamp' };
const pad2 = n => String(n).padStart(2, '0');
function when() { const d = new Date(Date.now() + 5 * 3600e3); return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth()+1)}.${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; }
async function dbPost(p, v) { const t = await adminToken(); const r = await fetch(`${DB}/${p}.json?auth=${encodeURIComponent(t)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) }); if (!r.ok) { console.error('post', p, r.status, await r.text()); return null; } return (await r.json()).name; }
// транзаксия бо ETag барои баланс
async function casBal(uid, fn) {
  const t = await adminToken(), u = `${DB}/users/${uid}/bal.json?auth=${encodeURIComponent(t)}`;
  for (let i = 0; i < 6; i++) {
    const g = await fetch(u, { headers: { 'X-Firebase-ETag': 'true' } }); if (!g.ok) throw new Error('bal read');
    const et = g.headers.get('etag'), v = await g.json(), nv = fn(v);
    if (nv === undefined) return { ok: false, v };
    const p = await fetch(u, { method: 'PUT', headers: { 'if-match': et, 'content-type': 'application/json' }, body: JSON.stringify(nv) });
    if (p.ok) return { ok: true, v: nv };
    if (p.status !== 412) throw new Error('bal write ' + p.status);
  }
  throw new Error('bal conflict');
}
const stGet = id => dbGet('tgs/' + id), stSet = (id, v) => dbSet('tgs/' + id, v), stDel = id => dbDel('tgs/' + id);
const say = (chat, text, kb, extra = {}) => tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}), ...extra });

async function askLink(chat) {
  await tg('sendMessage', { chat_id: chat, text: '🔐 Барои харид ва баланс ҳисоби сайтро пайваст кунед.\n\nТугмаи «📱 Воридшавӣ бо рақам»-ро пахш кунед. Рақами Telegram-и шумо бо рақами ҳисоби сайт мувофиқат мекунад.\n\nАгар дар сайт ҳисоб надошта бошед, аввал дар сайт сабти ном кунед.',
    reply_markup: { keyboard: [[{ text: '📱 Воридшавӣ бо рақам', request_contact: true }], [{ text: B.price }]], resize_keyboard: true, one_time_keyboard: true } });
  await say(chat, '🌐 Сайт:', [[{ text: '🌐 Кушодани сайт', url: SITE }]]);
}
async function doLink(m) {
  const c = m.contact, chat = m.chat.id;
  if (!c || c.user_id !== m.from.id) { await tg('sendMessage', { chat_id: chat, text: '❌ Танҳо рақами худатонро фиристед (тугмаи «📱 Воридшавӣ бо рақам»).' }); return; }
  let ph = String(c.phone_number || '').replace(/\D/g, ''); if (ph.length === 9) ph = '992' + ph;
  const found = (await dbGet('users', `&orderBy="phone"&equalTo="${ph}"`)) || {};
  const uid = Object.keys(found)[0];
  if (!uid) { await say(chat, `❌ Бо рақами <b>+${esc(ph)}</b> дар сайт ҳисоб нест.\nАввал дар сайт сабти ном кунед, баъд бозгашта ин тугмаро пахш кунед.`, [[{ text: '🌐 Сабти ном дар сайт', url: SITE }]]); return; }
  await dbSet('tglink/' + m.from.id, { uid, phone: ph }); await dbSet('tgby/' + uid, m.from.id);
  await tg('sendMessage', { chat_id: chat, text: '✅ Ҳисоб пайваст шуд!', reply_markup: MENU(m.from.id) });
  await profile(chat, m.from.id);
}
const getLink = id => dbGet('tglink/' + id);

async function showProducts(chat) {
  const p = (await (await fetch(`${DB}/products.json`)).json()) || {};
  const ks = Object.keys(p).filter(k => p[k] && p[k].n).sort((a, b) => (p[a].o || 0) - (p[b].o || 0));
  if (!ks.length) return say(chat, 'Маҳсулот ҳоло нест.');
  const kb = ks.slice(0, 60).map(k => [{ text: `💎 ${(p[k].n + ' ' + (p[k].u || '')).trim()} — ${fmt(p[k].p)} с`, callback_data: 'p:' + k }]);
  kb.push([{ text: '🌐 Кушодани сайт', url: SITE }]);
  return say(chat, '💎 <b>Маҳсулотро интихоб кунед:</b>', kb);
}
async function profile(chat, tgid) {
  const L = await getLink(tgid); if (!L) return askLink(chat);
  const [u, od] = await Promise.all([dbGet('users/' + L.uid), dbGet('orders', `&orderBy="uid"&equalTo="${L.uid}"`)]);
  const list = Object.values(od || {}).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 5);
  const ic = { new: '⏳', done: '✅', refund: '↩️' };
  let t = `👤 <b>${esc((u && u.name) || 'Профил')}</b>\n📱 +${esc(L.phone)}\n💰 Баланс: <b>${fmt((u && u.bal) || 0)} сомонӣ</b>\n`;
  if (list.length) { t += '\n🧾 <b>Харидҳои охирин:</b>\n'; list.forEach(o => { t += `${ic[o.st] || '•'} ${esc(o.title)} — ${fmt(o.price)} с\n`; }); } else t += '\nҲанӯз харид нест.';
  return say(chat, t, [[{ text: '💰 Пур кардани баланс', callback_data: 'top' }], [{ text: '💎 Харидани алмос', callback_data: 'buy' }]]);
}
async function startTopup(chat, tgid) {
  const L = await getLink(tgid); if (!L) return askLink(chat);
  await stSet(tgid, { m: 'amt' });
  return say(chat, '💰 <b>Пур кардани баланс</b>\n\nМаблағро интихоб кунед ё рақам нависед (ҳадди ақал 2 сомонӣ):', [[5, 10, 20].map(x => ({ text: x + ' с', callback_data: 'a:' + x })), [50, 100, 200].map(x => ({ text: x + ' с', callback_data: 'a:' + x }))]);
}
async function pickCard(chat, tgid, amt) {
  const cards = (await dbGet('cards')) || {}, ks = Object.keys(cards);
  if (!ks.length) { await stDel(tgid); return say(chat, 'Кортҳо ҳоло нест. Бо админ тамос гиред.'); }
  if (ks.length === 1) return showCard(chat, tgid, amt, ks[0], cards[ks[0]]);
  await stSet(tgid, { m: 'card', amt });
  return say(chat, `💳 Маблағ: <b>${fmt(amt)} с</b>\nБонкро интихоб кунед:`, ks.map(k => [{ text: '🏦 ' + (cards[k].b || 'Корт'), callback_data: 'c:' + k }]));
}
async function showCard(chat, tgid, amt, ck, c) {
  await stSet(tgid, { m: 'photo', amt, ck });
  let t = `🏦 <b>${esc(c.b)}</b>\n💳 Корт: <code>${esc(c.n)}</code>\n`;
  if (c.h) t += `👤 ${esc(c.h)}\n`; if (c.ph) t += `📞 Телефон: <code>${esc(c.ph)}</code>\n`;
  t += `💰 Маблағ: <code>${fmt(amt)}</code> сомонӣ\n\n1️⃣ Маблағро ба корти боло гузаронед.\n2️⃣ Баъд <b>расми чекро ҳамин ҷо фиристед</b> 📸\n\nБарои бекор кардан: /cancel`;
  const kb = []; const d = String(c.n || '').replace(/\D/g, '');
  if (c.bk === 'dc' && d.length >= 12) kb.push([{ text: '📲 Кушодани Душанбе Сити', url: `https://pay.dc.tj/?a=${d}&s=${(+amt).toFixed(2)}&c=&f1=133` }]);
  return say(chat, t, kb.length ? kb : null);
}
async function adminNote(text, kb, fileId) {
  const adm = process.env.TG_ADMIN_ID; if (!adm) return;
  if (fileId) await tg('sendPhoto', { chat_id: adm, photo: fileId, caption: text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } });
  else await tg('sendMessage', { chat_id: adm, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } });
}
async function topPhoto(m, s, L) {
  const chat = m.chat.id; let fid = null, mime = 'image/jpeg';
  if (m.photo && m.photo.length) { const a = [...m.photo].sort((x, y) => (y.file_size || 0) - (x.file_size || 0)); const f = a.find(x => (x.file_size || 0) <= 420000) || a[a.length - 1]; fid = f.file_id; }
  else if (m.document && /^image\//.test(m.document.mime_type || '') && (m.document.file_size || 0) <= 420000) { fid = m.document.file_id; mime = m.document.mime_type; }
  if (!fid) { await tg('sendMessage', { chat_id: chat, text: 'Расмро ҳамчун акс (photo) фиристед, на ҳамчун файли калон.' }); return; }
  const gf = await tg('getFile', { file_id: fid }); if (!gf.ok) { await tg('sendMessage', { chat_id: chat, text: 'Расм кушода нашуд. Боз фиристед.' }); return; }
  const buf = Buffer.from(await (await fetch(`https://api.telegram.org/file/bot${process.env.TG_BOT_TOKEN}/${gf.result.file_path}`)).arrayBuffer());
  const img = `data:${mime};base64,` + buf.toString('base64');
  if (img.length > 590000) { await tg('sendMessage', { chat_id: chat, text: 'Расм хеле калон аст. Скриншот гиред ва боз фиристед.' }); return; }
  const card = (await dbGet('cards/' + s.ck)) || {};
  const id = await dbPost('checks', { uid: L.uid, phone: L.phone, amt: +s.amt, bank: card.b || '', cn: card.n || '', st: 'new', t: SV });
  if (!id) { await tg('sendMessage', { chat_id: chat, text: 'Хатогӣ. Боз кӯшиш кунед.' }); return; }
  await dbSet('checkImgs/' + id, img); await stDel(m.from.id);
  await adminNote(`💳 <b>ЧЕКИ НАВИ ПУРКУНИИ БАЛАНС</b> (бот)\n\n📱 Муштарӣ: +${esc(L.phone)}\n💰 Маблағ: <b>${fmt(s.amt)} TJS</b>\n🏦 Бонк: ${esc(card.b)} ${esc(card.n)}\n📅 ${when()}`, [[{ text: '✅ Қабул', callback_data: 'ck:ok:' + id }, { text: '❌ Хато', callback_data: 'ck:bad:' + id }]], fid);
  await say(chat, '✅ Чек фиристода шуд. Админ онро тафтиш мекунад ва баланс пур мешавад. Ба шумо хабар меояд.');
}
async function askGid(chat, tgid, pid) {
  const L = await getLink(tgid); if (!L) return askLink(chat);
  const p = await dbGet('products/' + pid); if (!p) return say(chat, 'Маҳсулот ёфт нашуд.');
  await stSet(tgid, { m: 'gid', pid });
  return say(chat, `💎 <b>${esc((p.n + ' ' + (p.u || '')).trim())}</b> — ${fmt(p.p)} с\n\n🎮 ID-и бозии Free Fire-ро нависед (танҳо рақамҳо):\n\nБарои бекор кардан: /cancel`);
}
async function gotGid(chat, tgid, s, text) {
  const gid = text.replace(/\s/g, '');
  if (!/^\d{6,14}$/.test(gid)) return say(chat, '❌ ID нодуруст аст. Танҳо рақамҳо (6–14 рақам). Боз нависед:');
  let nm = '';
  try { const r = await fetch(`${ORIGIN}/.netlify/functions/nick?id=${gid}`); if (r.status === 200) nm = (await r.json()).name || ''; else if (r.status === 404) return say(chat, '❌ Ин ID дар бозӣ ёфт нашуд. Санҷед ва боз нависед:'); } catch (e) {}
  const p = await dbGet('products/' + s.pid); if (!p) return say(chat, 'Маҳсулот ёфт нашуд.');
  const L = await getLink(tgid), bal = +(await dbGet('users/' + L.uid + '/bal')) || 0;
  await stSet(tgid, { m: 'conf', pid: s.pid, gid, nm });
  return say(chat, `🧾 <b>Харидро тасдиқ кунед</b>\n\n💎 ${esc((p.n + ' ' + (p.u || '')).trim())}\n💰 Нарх: <b>${fmt(p.p)} с</b>\n🎮 ID: <code>${esc(gid)}</code>${nm ? '\n👤 Ник: <b>' + esc(nm) + '</b>' : ''}\n\n💳 Баланси шумо: ${fmt(bal)} с`, [[{ text: '✅ Харидан', callback_data: 'y' }, { text: '❌ Бекор', callback_data: 'n' }]]);
}
async function doBuy(chat, tgid) {
  const s = await stGet(tgid); if (!s || s.m !== 'conf') return say(chat, 'Ин фармоиш аллакай коркард шудааст.');
  await stDel(tgid);
  const L = await getLink(tgid); if (!L) return askLink(chat);
  const p = await dbGet('products/' + s.pid); if (!p) return say(chat, 'Маҳсулот ёфт нашуд.');
  const price = +(+p.p).toFixed(2), title = (p.n + ' ' + (p.u || '')).trim();
  const r = await casBal(L.uid, v => (+v || 0) >= price ? +((+v) - price).toFixed(2) : undefined);
  if (!r.ok) return say(chat, `❌ Баланс кофӣ нест.\nНарх: ${fmt(price)} с, баланс: ${fmt(+r.v || 0)} с.`, [[{ text: '💰 Пур кардани баланс', callback_data: 'top' }]]);
  const id = await dbPost('orders', { uid: L.uid, phone: L.phone, gid: s.gid, name: s.nm || '', pid: s.pid, title, price, st: 'new', t: SV });
  if (!id) { await casBal(L.uid, v => +(((+v) || 0) + price).toFixed(2)); return say(chat, '❌ Хатогӣ шуд, пул баргардонида шуд. Боз кӯшиш кунед.'); }
  await adminNote(`🛒 <b>ХАРИДИ НАВ</b> (бот)\n\n📱 Муштарӣ: +${esc(L.phone)}\n💎 Маҳсулот: <b>${esc(title)}</b> (${fmt(price)} TJS)\n🎮 ID: <code>${esc(s.gid)}</code>${s.nm ? '\n👤 Ник: ' + esc(s.nm) : ''}\n📅 ${when()}`, [[{ text: '✅ Иҷро шуд', callback_data: 'od:done:' + id }, { text: '↩️ Баргардонидан', callback_data: 'od:ref:' + id }]]);
  return say(chat, `✅ <b>Фармоиш қабул шуд!</b>\n\n💎 ${esc(title)}\n🎮 ID: <code>${esc(s.gid)}</code>\n💳 Баланс: ${fmt(r.v)} с\n\nАлмос дар муддати кӯтоҳ мерасад. Ба шумо хабар меояд.`);
}
async function shopCb(q) {
  const chat = q.message.chat.id, id = q.from.id, d = String(q.data || '');
  if (d === 'buy') return showProducts(chat);
  if (d === 'top') return startTopup(chat, id);
  if (d.startsWith('p:')) return askGid(chat, id, d.slice(2));
  if (d === 'y') return doBuy(chat, id);
  if (d === 'n' || d === 'x') { await stDel(id); return say(chat, 'Бекор карда шуд.'); }
  if (d.startsWith('a:')) { const a = +d.slice(2); if (a >= 2) return pickCard(chat, id, a); }
  if (d.startsWith('c:')) { const s = await stGet(id); if (!s || !(s.amt >= 2)) return; const c = await dbGet('cards/' + d.slice(2)); if (c) return showCard(chat, id, s.amt, d.slice(2), c); }
}
const B = { buy: '💎 Харидани алмос', price: '📋 Нархнома', adm: '👨‍💻 Тамос бо Админ', rev: '⭐ Отзивҳо', prof: '👤 Профил', top: '💰 Пур кардани баланс' };
const MENU0 = { keyboard: [[{ text: B.buy }, { text: B.price }], [{ text: B.prof }, { text: B.top }], [{ text: B.adm }, { text: B.rev }]], resize_keyboard: true, is_persistent: true };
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
  if (text === B.buy) return showProducts(chat);
  if (text === B.prof) return profile(chat, uid);
  if (text === B.top) return startTopup(chat, uid);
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
  try { ORIGIN = new URL(req.url).origin; } catch (e) {}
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
      if (/^(p:|y$|n$|x$|a:|c:|top$|buy$)/.test(String(q.data || ''))) { await tg('answerCallbackQuery', { callback_query_id: q.id }); await shopCb(q); return ok; }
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
    if (m.contact) { await doLink(m); return ok; }
    if (m.photo || m.document) {
      const s = await stGet(m.from.id), L = await getLink(m.from.id);
      if (s && s.m === 'photo' && L) await topPhoto(m, s, L); else await tg('sendMessage', { chat_id: m.chat.id, text: 'Барои пур кардани баланс аввал «💰 Пур кардани баланс»-ро пахш кунед.' });
      return ok;
    }
    if (t === '/cancel') { await stDel(m.from.id); await tg('sendMessage', { chat_id: m.chat.id, text: 'Бекор карда шуд.', reply_markup: MENU(m.from.id) }); return ok; }
    if (t.startsWith('/start')) { await stDel(m.from.id); await regUser(m.from.id); await welcome(m.chat.id, m.from.id); return ok; }
    if (Object.values(B).includes(t)) { await stDel(m.from.id); await route(m.chat.id, m.from.id, t); return ok; }
    const s = await stGet(m.from.id);
    if (s && s.m === 'gid') await gotGid(m.chat.id, m.from.id, s, t);
    else if (s && s.m === 'amt') { const a = +(+t.replace(',', '.').replace(/[^\d.]/g, '')).toFixed(2); if (a >= 2 && a <= 100000) await pickCard(m.chat.id, m.from.id, a); else await tg('sendMessage', { chat_id: m.chat.id, text: 'Маблағ нодуруст аст. Ҳадди ақал 2 сомонӣ. Рақам нависед:' }); }
    else await route(m.chat.id, m.from.id, t);
  } catch (e) { console.error('bot', e.message); }
  return ok;
};
