'use strict';
/* Bulut katmanı (Supabase REST, bağımlılıksız). config.js boşsa uygulama yerel modda kalır.
   Ana betikteki DB, validDB, uid, saveDB yalnızca çağrı anında kullanılır. */
const CFG = window.BK_CONFIG || {};
const CL = { on: !!(CFG.url && CFG.anonKey), sess: null, status: '', ok: true, last: null, lastSync: 0, syncing: null, refreshing: null, timer: 0, busy: false, again: false, listeners: [] };
const CL_KEY = 'birimkup.auth', CL_LAST = 'birimkup.sync';
const CL_TABLES = ['classes', 'students', 'results', 'tasks', 'works'];
const clUrl = () => String(CFG.url || '').replace(/\/+$/, '');
function clSet(status, ok) { CL.status = status; CL.ok = ok !== false; CL.listeners.forEach(f => { try { f(); } catch (e) { } }); }

async function clFetch(path, opt, token) {
  const o = opt || {};
  const r = await fetch(clUrl() + path, {
    method: o.method || 'GET',
    headers: Object.assign({ apikey: CFG.anonKey, Authorization: 'Bearer ' + (token || CFG.anonKey), 'Content-Type': 'application/json' }, o.headers || {}),
    body: o.body === undefined ? undefined : JSON.stringify(o.body)
  });
  const txt = await r.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
  if (!r.ok) { const m = data && (data.msg || data.message || data.error_description || data.error) || ('HTTP ' + r.status); const err = new Error(m); err.status = r.status; throw err; }
  return data;
}
/* ----- Oturum ----- */
function clStore(s) { CL.sess = s; try { if (s) localStorage.setItem(CL_KEY, JSON.stringify(s)); else localStorage.removeItem(CL_KEY); } catch (e) { } }
function clTake(d) { return { access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, email: d.user && d.user.email || '', uid: d.user && d.user.id || '' }; }
function clRestore() { try { const s = JSON.parse(localStorage.getItem(CL_KEY) || 'null'); if (s && s.refresh) CL.sess = s; } catch (e) { } }
async function clToken() {
  const s = CL.sess; if (!s) throw new Error('Oturum yok');
  if (s.exp - Date.now() > 60000) return s.access;
  /* Yenileme anahtarı tek kullanımlıktır: eşzamanlı istekler aynı yenilemeyi bekler */
  if (!CL.refreshing) CL.refreshing = clFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } }).then(d => clStore(clTake(d))).finally(() => { CL.refreshing = null; });
  await CL.refreshing; return CL.sess.access;
}
async function clLogin(email, pw) { const d = await clFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: pw } }); clStore(clTake(d)); }
async function clSignup(email, pw) {
  const d = await clFetch('/auth/v1/signup', { method: 'POST', body: { email, password: pw } });
  if (d && d.access_token) { clStore(clTake(d)); return true; }
  return false; // e-posta doğrulaması isteniyor
}
function clLogout() { clStore(null); CL.last = null; clSet(''); }
const clAuthed = () => CL.on && !!CL.sess;

/* ----- DB ⇄ tablolar ----- */
function clRows(db) {
  const t = { classes: {}, students: {}, results: {}, tasks: {}, works: {} };
  db.classes.forEach(c => { t.classes[c.id] = { id: c.id, name: c.name, demo: !!c.demo }; c.students.forEach(s => { t.students[s.id] = { id: s.id, class_id: c.id, name: s.name }; }); });
  db.results.forEach(r => { t.results[r.id] = { id: r.id, class_id: r.classId, student_id: r.studentId, task_id: r.taskId, skill: r.skill, level: r.level || 1, outcome: r.outcome, day: r.day, tries: r.tries || 0, secs: r.secs || 0 }; });
  Object.keys(db.tasks || {}).forEach(id => { t.tasks[id] = { id, def: db.tasks[id] }; });
  (db.works || []).forEach(w => { t.works[w.id] = { id: w.id, name: w.name, grid: w.grid, at: w.at }; });
  return t;
}
function clBuild(rows, active) {
  const classes = rows.classes.map(c => ({ id: c.id, name: c.name, demo: !!c.demo, students: rows.students.filter(s => s.class_id === c.id).map(s => ({ id: s.id, name: s.name })) }));
  const results = rows.results.map(r => ({ id: r.id, studentId: r.student_id, classId: r.class_id, taskId: r.task_id, skill: r.skill, level: r.level, outcome: r.outcome, day: r.day, tries: r.tries, secs: r.secs }));
  const tasks = {}; rows.tasks.forEach(t => { tasks[t.id] = t.def; });
  const works = rows.works.map(w => ({ id: w.id, name: w.name, grid: w.grid, at: w.at })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { v: 1, classes, results, active: classes.some(c => c.id === active) ? active : (classes[0] ? classes[0].id : null), tasks, works };
}
const clSnap = t => { const o = {}; CL_TABLES.forEach(k => { o[k] = {}; Object.keys(t[k]).forEach(id => { o[k][id] = JSON.stringify(t[k][id]); }); }); return o; };

async function clReq(path, opt) { return clFetch(path, opt, await clToken()); }
async function clPullAll() {
  const rows = {};
  for (const t of CL_TABLES) {
    let all = [], from = 0;
    for (;;) { // 1000'lik sayfalar
      const part = await clReq('/rest/v1/' + t + '?select=*&order=id.asc', { headers: { Range: from + '-' + (from + 999), 'Range-Unit': 'items' } });
      all = all.concat(part); if (part.length < 1000) break; from += 1000;
    }
    rows[t] = all;
  }
  return rows;
}
/* Son eşitlenen durum tarayıcıda da tutulur: çevrimdışı yapılan değişiklikler sayfa yenilense de bulunur */
function clSaveLast() { try { if (CL.sess && CL.last) localStorage.setItem(CL_LAST, JSON.stringify({ uid: CL.sess.uid, last: CL.last })); } catch (e) { } }
function clStored() { try { const s = JSON.parse(localStorage.getItem(CL_LAST) || 'null'); return s && s.last && CL_TABLES.every(t => s.last[t]) ? s : null; } catch (e) { return null; } }
const clStoredLast = u => { const s = clStored(); return s && s.uid === u ? s.last : null; };
/* Üç yönlü birleştirme: buluttaki satırlar + son eşitlemeden beri bu tarayıcıda değişenler */
function clMerge(remote, local, base) {
  const m = {}, now = clSnap(local);
  CL_TABLES.forEach(t => {
    m[t] = Object.assign({}, remote[t]);
    Object.keys(local[t]).forEach(id => { if (now[t][id] !== base[t][id]) m[t][id] = local[t][id]; });
    Object.keys(base[t]).forEach(id => { if (!(id in local[t])) delete m[t][id]; });
  });
  Object.keys(m.students).forEach(id => { if (!m.classes[m.students[id].class_id]) delete m.students[id]; });
  Object.keys(m.results).forEach(id => { if (!m.students[m.results[id].student_id]) delete m.results[id]; });
  return m;
}
/* Buluttaki veriyi alır, yerel değişikliklerle birleştirir. extra: hesapta olmayan yerel veri (yalnızca ilk girişte) */
function clSync() { if (!CL.syncing) CL.syncing = clSyncRun().finally(() => { CL.syncing = null; }); return CL.syncing; }
async function clSyncRun() {
  while (CL.busy) await new Promise(r => setTimeout(r, 100));
  CL.busy = true; clSet('Eşitleniyor…');
  try {
    const rows = await clPullAll(), vals = o => CL_TABLES.reduce((a, t) => { a[t] = Object.values(o[t]); return a; }, {});
    const remote = clRows(clBuild(rows, null)), base = CL.last || clStoredLast(CL.sess.uid), st = clStored();
    const extra = base ? null : clExtra(DB, remote, st && st.last);
    const db = clBuild(vals(base ? clMerge(remote, clRows(DB), base) : remote), DB.active);
    Object.keys(DB).forEach(k => delete DB[k]); Object.assign(DB, db); taskCache.clear();
    CL.last = clSnap(remote); CL.lastSync = Date.now(); saveLocalOnly(); clSaveLast(); clSet('Eşitlendi');
    CL.again = true; return { extra };
  } finally { CL.busy = false; if (CL.again) { CL.again = false; clQueue(); } }
}
function saveLocalOnly() { try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) { } }

/* ----- Gönderme (fark bazlı) ----- */
const clChunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
async function clPush() {
  if (!clAuthed() || !CL.last) return;
  if (CL.busy) { CL.again = true; return; }
  CL.busy = true; clSet('Kaydediliyor…');
  try {
    const cur = clRows(DB), snap = clSnap(cur), conf = { classes: 'id', students: 'id', results: 'id', tasks: 'owner,id', works: 'id' };
    for (const t of CL_TABLES) {
      const up = Object.keys(cur[t]).filter(id => CL.last[t][id] !== snap[t][id]).map(id => cur[t][id]);
      for (const ch of clChunks(up, 200)) await clReq('/rest/v1/' + t + '?on_conflict=' + (t === 'tasks' ? 'owner,id' : 'id'), { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: ch.map(r => t === 'tasks' ? Object.assign({ owner: CL.sess.uid }, r) : r) });
      CL.last[t] = Object.assign({}, CL.last[t]); up.forEach(r => { CL.last[t][r.id] = snap[t][r.id]; });
    }
    for (const t of CL_TABLES.slice().reverse()) {
      const del = Object.keys(CL.last[t]).filter(id => !(id in cur[t]));
      for (const ch of clChunks(del, 100)) await clReq('/rest/v1/' + t + '?id=in.(' + ch.map(encodeURIComponent).join(',') + ')', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      del.forEach(id => { delete CL.last[t][id]; });
    }
    clSet('Kaydedildi');
  } catch (e) { clSet('Kaydedilemedi: ' + e.message, false); }
  clSaveLast(); CL.busy = false; if (CL.again) { CL.again = false; clQueue(); }
}
function clQueue() { if (!clAuthed() || !CL.last) return; clearTimeout(CL.timer); CL.timer = setTimeout(clPush, 1200); }
async function clFlush() { clearTimeout(CL.timer); while (CL.busy) await new Promise(r => setTimeout(r, 100)); await clPush(); }
/* Girişten önce bu tarayıcıda tutulan, hesapta olmayan veri (örnek sınıf ve başka hesaba ait satırlar hariç) */
function clExtra(db, remote, foreign) {
  const own = (t, id) => !remote[t][id] && !(foreign && foreign[t] && foreign[t][id]);
  const classes = db.classes.filter(c => !c.demo && own('classes', c.id)), cid = new Set(classes.map(c => c.id));
  const tasks = {}; Object.keys(db.tasks || {}).forEach(id => { if (own('tasks', id)) tasks[id] = db.tasks[id]; });
  const x = { classes, results: db.results.filter(r => cid.has(r.classId)), tasks, works: (db.works || []).filter(w => own('works', w.id)) };
  return classes.length || Object.keys(tasks).length || x.works.length ? JSON.parse(JSON.stringify(x)) : null;
}
/* Yerel veriyi yeni kimliklerle hesaba ekler; kimlikler tüm hesaplarda benzersiz olmalıdır */
function clAdopt(x) {
  const m = {}, nid = (p, id) => m[p + id] || (m[p + id] = uid(p));
  x.classes.forEach(c => DB.classes.push({ id: nid('c', c.id), name: c.name, demo: false, students: c.students.map(s => ({ id: nid('s', s.id), name: s.name })) }));
  x.results.forEach(r => { if (m['s' + r.studentId]) DB.results.push(Object.assign({}, r, { id: uid('r'), classId: nid('c', r.classId), studentId: nid('s', r.studentId) })); });
  Object.keys(x.tasks).forEach(id => { if (!DB.tasks[id]) DB.tasks[id] = x.tasks[id]; });
  x.works.forEach(w => DB.works.push(Object.assign({}, w, { id: uid('w') })));
  if (!DB.active && DB.classes[0]) DB.active = DB.classes[0].id;
  taskCache.clear(); saveDB();
}
/* Çıkış: bekleyen değişiklikleri gönderir, sonra öğrenci verisini bu bilgisayardan siler.
   Gönderilemezse false döner ve oturum açık kalır; force ile yine de çıkılır. */
async function clSignOut(force) {
  if (!force) { await clFlush(); if (!CL.ok || !CL.last) return false; }
  clLogout(); try { localStorage.removeItem(CL_LAST); } catch (e) { }
  DB = seedDB(); taskCache.clear(); saveLocalOnly(); return true;
}
/* Sonuç sayfaları açılınca öğrencilerin gönderdiği yeni sonuçları getirir */
function clRefresh() {
  if (!clAuthed() || Date.now() - CL.lastSync < 15000) return;
  const page = UI.page; clSync().then(() => { if (UI.page === page) render(); }, e => clSet('Çevrimdışı: ' + e.message, false));
}
window.addEventListener('online', () => { if (clAuthed()) clSync().catch(() => { }); });

/* ----- Bulut etkinlik kodu + öğrenci işlemleri ----- */
const CL_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const clNewCode = () => Array.from({ length: 6 }, () => CL_ALPHA[Math.floor(Math.random() * CL_ALPHA.length)]).join('');
const clIsCode = s => /^[A-Za-z0-9]{6}$/.test(String(s || '').trim());
async function clMakeActivity(classId, set) {
  await clFlush();
  for (let i = 0; i < 5; i++) {
    const code = clNewCode();
    try { await clReq('/rest/v1/activities', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { code, class_id: classId, set } }); return code; }
    catch (e) { if (e.status !== 409) throw e; }
  }
  throw new Error('Kod üretilemedi');
}
const clGetActivity = code => clFetch('/rest/v1/rpc/get_activity', { method: 'POST', body: { p_code: String(code).trim() } });
const clSubmit = (code, name, results) => clFetch('/rest/v1/rpc/submit_activity', { method: 'POST', body: { p_code: String(code).trim(), p_name: name, p_results: results } });
const clOpenActivities = () => clReq('/rest/v1/activities?select=code,class_id,set,created_at&closed=eq.false&order=created_at.desc&limit=20');
async function clCloseActivity(code) { await clReq('/rest/v1/activities?code=eq.' + encodeURIComponent(code), { method: 'PATCH', body: { closed: true }, headers: { Prefer: 'return=minimal' } }); }

/* Başlangıç: kayıtlı oturum varsa sessizce eşitle */
async function clInit() {
  if (!CL.on) return;
  clRestore(); if (!CL.sess) return;
  CL.last = clStoredLast(CL.sess.uid); /* bağlantı yokken yapılan değişiklikler de izlensin */
  try { await clToken(); CLU.extra = (await clSync()).extra; } catch (e) { if (e.status === 400 || e.status === 401) clLogout(); else clSet('Çevrimdışı: ' + e.message, false); }
}
