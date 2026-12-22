(() => {
const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BUCKET = 'hub-files';
let user = null;
const S = { shortcuts: [], notebooks: [], notes: [], files: [], nb: null, note: null };

/* ---------- utilidades ---------- */
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); }
function fmtSize(b) { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; const i = Math.min(3, Math.floor(Math.log(b) / Math.log(1024))); return (b / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + u[i]; }
function fixUrl(u) { u = u.trim(); return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; }
function safeHref(u) { try { const p = new URL(u).protocol; return ['http:', 'https:', 'mailto:', 'file:'].includes(p) ? u : '#'; } catch { return '#'; } }
function ask(title, fields) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgTitle').textContent = title;
    $('#dlgBody').innerHTML = fields.map(f => `<label>${esc(f.label)}</label><input name="${f.name}" value="${esc(f.value || '')}" ${f.req ? 'required' : ''} placeholder="${esc(f.ph || '')}">`).join('');
    const form = $('#dlgForm');
    const done = ok => { d.close(); form.onsubmit = null; res(ok ? Object.fromEntries(fields.map(f => [f.name, form.elements[f.name].value.trim()])) : null); };
    form.onsubmit = e => { e.preventDefault(); done(true); };
    $('#dlgCancel').onclick = () => done(false);
    d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal(); form.elements[fields[0].name].focus();
  });
}
const confirmDlg = async msg => { const r = await ask(msg, [{ name: 'x', label: 'Escribe SI para confirmar', req: true }]); return r && r.x.toLowerCase() === 'si'; };

/* ---------- reloj ---------- */
function tick() {
  const n = new Date();
  $('#clk').textContent = n.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  $('#dt').textContent = n.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = n.getHours();
  $('#greet').textContent = (h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches') + ', Ingeniero';
}
setInterval(tick, 20000); tick();

/* ---------- auth ---------- */
const showLogin = on => { $('#login').classList.toggle('hidden', !on); $('#app').classList.toggle('hidden', on); };
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const m = $('#loginMsg'); m.textContent = 'Verificando…';
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value, password: $('#pass').value });
  m.textContent = error ? (error.message.includes('Email not confirmed') ? 'Confirma tu correo (revisa tu bandeja) y vuelve a intentar.' : 'Error: ' + error.message) : '';
});
$('#btnSignup').addEventListener('click', async () => {
  const m = $('#loginMsg'); const email = $('#email').value, password = $('#pass').value;
  if (!email || password.length < 6) { m.textContent = 'Escribe correo y contraseña (mín. 6).'; return; }
  m.textContent = 'Creando cuenta…';
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } });
  m.textContent = error ? 'Error: ' + error.message : (data.session ? '' : 'Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.');
});
$('#btnLogout').addEventListener('click', () => sb.auth.signOut());
sb.auth.onAuthStateChange((_ev, session) => {
  const nu = session?.user || null;
  if (nu?.id === user?.id) return;
  user = nu;
  if (user) { showLogin(false); $('#who').textContent = user.email; $('#acct').textContent = 'Sesión: ' + user.email; loadAll(); }
  else showLogin(true);
});
sb.auth.getSession().then(({ data }) => { if (!data.session) showLogin(true); });

/* ---------- datos ---------- */
async function loadAll() {
  const [a, b, c, d] = await Promise.all([
    sb.from('shortcuts').select('*').order('created_at'),
    sb.from('notebooks').select('*').order('created_at'),
    sb.from('notes').select('*').order('updated_at', { ascending: false }),
    sb.from('files').select('*').order('created_at', { ascending: false })]);
  const err = [a, b, c, d].find(r => r.error);
  if (err) { toast('Error de base de datos: ' + err.error.message + ' (¿corriste setup.sql?)'); }
  S.shortcuts = a.data || []; S.notebooks = b.data || []; S.notes = c.data || []; S.files = d.data || [];
  if (!S.nb && S.notebooks.length) S.nb = S.notebooks[0].id;
  renderAll();
}
function renderAll() { renderHome(); renderNotebooks(); renderNotes(); renderEditor(); renderFilter(); renderFiles(); }

/* ---------- navegación ---------- */
$('#nav').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#nav button').forEach(x => x.classList.toggle('on', x === b));
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'v-' + b.dataset.v));
});

/* ---------- INICIO / accesos ---------- */
function renderHome() {
  $('#stats').innerHTML = [['ACCESOS', S.shortcuts.length], ['LIBRETAS', S.notebooks.length], ['NOTAS', S.notes.length], ['ARCHIVOS', S.files.length]]
    .map(([l, n]) => `<div class="panel stat"><b>${n}</b><span>${l}</span></div>`).join('');
  $('#shortcuts').innerHTML = S.shortcuts.length ? S.shortcuts.map(s =>
    `<a class="panel card" href="${esc(safeHref(s.url))}" target="_blank" rel="noopener noreferrer">
      <span class="ic">${esc(s.icon || '🔗')}</span><span class="tt">${esc(s.title)}</span>
      <span class="x"><button data-e="${s.id}" title="Editar">✎</button><button data-d="${s.id}" title="Borrar">✕</button></span></a>`).join('')
    : '<p class="sub">Aún no hay accesos. Agrega el primero.</p>';
}
const scFields = (s = {}) => [
  { name: 'title', label: 'Nombre', value: s.title, req: true, ph: 'Mastercam' },
  { name: 'url', label: 'Link (web, carpeta de red o file:///)', value: s.url, req: true, ph: 'https://…' },
  { name: 'icon', label: 'Icono (emoji)', value: s.icon || '🔗' }];
$('#addShortcut').onclick = async () => {
  const r = await ask('Nuevo acceso', scFields()); if (!r) return;
  const { error } = await sb.from('shortcuts').insert({ title: r.title, url: fixUrl(r.url), icon: r.icon || '🔗' });
  error ? toast(error.message) : loadAll();
};
$('#shortcuts').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation();
  if (b.dataset.d) { if (await confirmDlg('¿Borrar este acceso?')) { await sb.from('shortcuts').delete().eq('id', b.dataset.d); loadAll(); } }
  if (b.dataset.e) {
    const s = S.shortcuts.find(x => x.id === b.dataset.e); const r = await ask('Editar acceso', scFields(s)); if (!r) return;
    await sb.from('shortcuts').update({ title: r.title, url: fixUrl(r.url), icon: r.icon || '🔗' }).eq('id', s.id); loadAll();
  }
});

/* ---------- LIBRETAS ---------- */
function renderNotebooks() {
  $('#nbList').innerHTML = S.notebooks.map(n =>
    `<li data-id="${n.id}" class="${n.id === S.nb ? 'on' : ''}"><span>📓 ${esc(n.name)}</span><button class="del" data-del="${n.id}">✕</button></li>`).join('')
    || '<li class="sub">Crea tu primera libreta</li>';
}
function renderNotes() {
  const nb = S.notebooks.find(n => n.id === S.nb);
  $('#nbTitle').textContent = nb ? nb.name : 'NOTAS';
  const list = S.notes.filter(n => n.notebook_id === S.nb);
  $('#noteList').innerHTML = list.map(n =>
    `<li data-id="${n.id}" class="${n.id === S.note ? 'on' : ''}"><span>${esc(n.title || 'Sin título')}<small>${new Date(n.updated_at).toLocaleDateString('es-MX')}</small></span><button class="del" data-del="${n.id}">✕</button></li>`).join('')
    || '<li class="sub">Sin notas</li>';
}
function renderEditor() {
  const n = S.notes.find(x => x.id === S.note); const ed = $('#editor');
  if (!n) { ed.innerHTML = '<p class="empty">Selecciona o crea una nota.</p>'; return; }
  ed.innerHTML = `<input class="t" id="nTitle" placeholder="Título" value="${esc(n.title)}">
    <textarea id="nBody" placeholder="Escribe aquí…">${esc(n.content)}</textarea><div class="status" id="nStat">GUARDADO</div>`;
  let h; const save = () => {
    $('#nStat').textContent = 'GUARDANDO…'; clearTimeout(h);
    h = setTimeout(async () => {
      n.title = $('#nTitle').value; n.content = $('#nBody').value; n.updated_at = new Date().toISOString();
      const { error } = await sb.from('notes').update({ title: n.title, content: n.content, updated_at: n.updated_at }).eq('id', n.id);
      $('#nStat').textContent = error ? 'ERROR AL GUARDAR' : 'GUARDADO'; renderNotes();
    }, 700);
  };
  $('#nTitle').oninput = save; $('#nBody').oninput = save;
}
$('#nbList').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]'), li = e.target.closest('li[data-id]');
  if (del) { e.stopPropagation(); if (await confirmDlg('¿Borrar libreta y todas sus notas?')) { await sb.from('notebooks').delete().eq('id', del.dataset.del); if (S.nb === del.dataset.del) { S.nb = null; S.note = null; } await loadAll(); } return; }
  if (li) { S.nb = li.dataset.id; S.note = null; renderNotebooks(); renderNotes(); renderEditor(); }
});
$('#noteList').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]'), li = e.target.closest('li[data-id]');
  if (del) { e.stopPropagation(); if (await confirmDlg('¿Borrar nota?')) { await sb.from('notes').delete().eq('id', del.dataset.del); if (S.note === del.dataset.del) S.note = null; await loadAll(); } return; }
  if (li) { S.note = li.dataset.id; renderNotes(); renderEditor(); }
});
$('#addNb').onclick = async () => {
  const r = await ask('Nueva libreta', [{ name: 'name', label: 'Tema', req: true, ph: 'CNC, Calidad, Proyectos…' }]); if (!r) return;
  const { data, error } = await sb.from('notebooks').insert({ name: r.name }).select().single();
  if (error) return toast(error.message); S.nb = data.id; S.note = null; loadAll();
};
$('#addNote').onclick = async () => {
  if (!S.nb) return toast('Primero crea una libreta');
  const { data, error } = await sb.from('notes').insert({ notebook_id: S.nb, title: 'Nueva nota', content: '' }).select().single();
  if (error) return toast(error.message); S.note = data.id; await loadAll(); $('#nTitle')?.select();
};

/* ---------- ARCHIVOS ---------- */
function renderFilter() {
  const f = $('#fileFilter'), cur = f.value;
  f.innerHTML = '<option value="">Todos</option>' + S.notebooks.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('') + '<option value="none">Sin libreta</option>';
  f.value = cur;
}
$('#fileFilter').onchange = renderFiles;
async function renderFiles() {
  const f = $('#fileFilter').value;
  const list = S.files.filter(x => !f || (f === 'none' ? !x.notebook_id : x.notebook_id === f));
  const imgs = list.filter(x => (x.type || '').startsWith('image/'));
  let urls = {};
  if (imgs.length) { const { data } = await sb.storage.from(BUCKET).createSignedUrls(imgs.map(i => i.path), 3600); (data || []).forEach(d => { if (d.signedUrl) urls[d.path] = d.signedUrl; }); }
  $('#fileGrid').innerHTML = list.map(x => `<div class="panel card" data-id="${x.id}">
    <div class="thumb">${urls[x.path] ? `<img src="${esc(urls[x.path])}" alt="">` : fileIcon(x)}</div>
    <div class="tt">${esc(x.name)}</div><small>${fmtSize(x.size)}</small>
    <div class="act"><button class="btn small" data-dl="${x.id}">⬇</button><button class="btn small danger" data-rm="${x.id}">✕</button></div></div>`).join('')
    || '<p class="sub">Sin archivos.</p>';
}
const fileIcon = x => { const t = x.type || '', n = x.name.toLowerCase();
  return t.includes('pdf') ? '📕' : /xls|csv/.test(n) ? '📊' : /doc/.test(n) ? '📄' : /ppt/.test(n) ? '📽' : /zip|rar|7z/.test(n) ? '🗜' : /dwg|dxf|step|stp|igs|nc|tap/.test(n) ? '⚙' : t.startsWith('video') ? '🎞' : '📎'; };
async function upload(fileList) {
  const f = $('#fileFilter').value, nbid = f && f !== 'none' ? f : null;
  for (const file of fileList) {
    toast('Subiendo ' + file.name + '…');
    const path = `${user.id}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (up.error) { toast('Error: ' + up.error.message); continue; }
    const ins = await sb.from('files').insert({ name: file.name, path, size: file.size, type: file.type, notebook_id: nbid });
    if (ins.error) toast(ins.error.message);
  }
  toast('Listo'); loadAll();
}
$('#upBtn').onclick = () => $('#upInput').click();
$('#upInput').onchange = e => { upload([...e.target.files]); e.target.value = ''; };
const drop = $('#drop');
['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => upload([...e.dataTransfer.files]));
$('#fileGrid').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.dl) { const x = S.files.find(y => y.id === b.dataset.dl); const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(x.path, 120, { download: x.name }); error ? toast(error.message) : (location.href = data.signedUrl); }
  if (b.dataset.rm) { const x = S.files.find(y => y.id === b.dataset.rm); if (await confirmDlg('¿Borrar ' + x.name + '?')) { await sb.storage.from(BUCKET).remove([x.path]); await sb.from('files').delete().eq('id', x.id); loadAll(); } }
});

/* ---------- respaldo ---------- */
$('#btnBackup').onclick = () => {
  const blob = new Blob([JSON.stringify({ exportado: new Date().toISOString(), accesos: S.shortcuts, libretas: S.notebooks, notas: S.notes, archivos: S.files.map(({ name, size, type, notebook_id }) => ({ name, size, type, notebook_id })) }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jarvis-hub-respaldo-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
};
})();
