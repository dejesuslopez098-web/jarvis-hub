(() => {
const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BUCKET = 'hub-files';
let user = null;
const S = { shortcuts: [], notebooks: [], notes: [], files: [], folders: [], cwd: null, nb: null, note: null };

/* ---------- utilidades ---------- */
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); }
function fmtSize(b) { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; const i = Math.min(3, Math.floor(Math.log(b) / Math.log(1024))); return (b / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + u[i]; }
function fixUrl(u) { u = u.trim(); return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; }
function safeHref(u) { try { const p = new URL(u).protocol; return ['http:', 'https:', 'mailto:', 'file:'].includes(p) ? u : '#'; } catch { return '#'; } }
function ask(title, fields) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgTitle').textContent = title;
    $('#dlgBody').innerHTML = fields.map(f => `<label>${esc(f.label)}</label>` + (f.options
      ? `<select name="${f.name}">${f.options.map(([v, t]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
      : `<input name="${f.name}" value="${esc(f.value || '')}" ${f.req ? 'required' : ''} placeholder="${esc(f.ph || '')}">`)).join('');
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
  const [a, b, c, d, f] = await Promise.all([
    sb.from('shortcuts').select('*').order('created_at'),
    sb.from('notebooks').select('*').order('created_at'),
    sb.from('notes').select('*').order('updated_at', { ascending: false }),
    sb.from('files').select('*').order('created_at', { ascending: false }),
    sb.from('folders').select('*').order('name')]);
  const err = [a, b, c, d].find(r => r.error);
  if (err) toast('Error de base de datos: ' + err.error.message + ' (¿corriste setup.sql?)');
  S.shortcuts = a.data || []; S.notebooks = b.data || []; S.notes = c.data || []; S.files = d.data || []; S.folders = f.data || [];
  if (f.error) showErr('Falta ejecutar setup2.sql en Supabase (SQL Editor) para activar las carpetas.');
  if (!S.notebooks.length && !S._seeded && !b.error) {   // primera vez: libreta y nota de ejemplo
    S._seeded = true;
    const nb = await sb.from('notebooks').insert({ name: 'General' }).select().single();
    if (nb.data) { await sb.from('notes').insert({ notebook_id: nb.data.id, title: 'Mi primera nota', content: 'Una LIBRETA es un tema (ej. CNC, Calidad, Proyectos).\nDentro de cada libreta creas NOTAS con el botón + NOTA.\nLo que escribas aquí se guarda solo.' }); S.nb = nb.data.id; return loadAll(); }
  }
  if (!S.nb && S.notebooks.length) S.nb = S.notebooks[0].id;
  renderAll();
}
function renderAll() { renderHome(); renderNotebooks(); renderNotes(); renderEditor(); renderExplorer(); }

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
  if (!n) { ed.innerHTML = '<p class="empty">① Una <b>libreta</b> es un tema (CNC, Calidad…).<br>② Elige una libreta a la izquierda.<br>③ Crea una nota con <b>+ NOTA</b> y escribe.<br><br>Para subir PDF o imágenes usa la sección <b>MI PC</b>.</p>'; return; }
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

/* ---------- EXPLORADOR (estilo archivos de PC) ---------- */
let mode = 'grid', renderTok = 0;
const kids = id => S.folders.filter(f => (f.parent_id || null) === (id || null));
const pathOf = id => { const a = []; let c = S.folders.find(f => f.id === id); while (c) { a.unshift(c); c = S.folders.find(f => f.id === c.parent_id); } return a; };
const descendants = id => [id, ...kids(id).flatMap(k => descendants(k.id))];
const showErr = m => { const e = $('#xErr'); e.textContent = '⚠ ' + niceErr(String(m)) + '   (clic para cerrar)'; e.classList.remove('hidden'); };
const niceErr = m => /maximum allowed size|too large|413/i.test(m) ? 'El archivo es demasiado grande (límite 50 MB en el plan gratis).' : /folder_id|"folders"|folders/.test(m) && /column|relation|schema|exist/i.test(m) ? 'Falta ejecutar setup2.sql en Supabase (SQL Editor).' : m;
$('#xErr').onclick = () => $('#xErr').classList.add('hidden');
const fileIcon = x => { const t = x.type || '', n = x.name.toLowerCase();
  return t.includes('pdf') || n.endsWith('.pdf') ? '📕' : /\.(xls|xlsx|csv)$/.test(n) ? '📊' : /\.(doc|docx)$/.test(n) ? '📄' : /\.(ppt|pptx)$/.test(n) ? '📽' : /\.(zip|rar|7z)$/.test(n) ? '🗜' : /\.(dwg|dxf|step|stp|igs|nc|tap|mcam|sldprt)$/.test(n) ? '⚙' : t.startsWith('video') ? '🎞' : t.startsWith('audio') ? '🎵' : t.startsWith('image') ? '🖼' : '📎'; };

async function renderExplorer() {
  const tok = ++renderTok;
  if (S.cwd && !S.folders.some(f => f.id === S.cwd)) S.cwd = null;
  const tree = (pid, d) => kids(pid).map(f => `<div class="tn ${f.id === S.cwd ? 'on' : ''}" style="padding-left:${10 + d * 14}px" data-go="${f.id}" data-drop="${f.id}">📁 ${esc(f.name)}</div>${tree(f.id, d + 1)}`).join('');
  $('#xTree').innerHTML = `<div class="tn ${!S.cwd ? 'on' : ''}" data-go="root" data-drop="root">🖥 Mi PC</div>` + tree(null, 1);
  $('#crumbs').innerHTML = [`<span data-go="root" data-drop="root">🖥 Mi PC</span>`, ...pathOf(S.cwd).map(f => `<span data-go="${f.id}" data-drop="${f.id}">${esc(f.name)}</span>`)].join('<i>›</i>');

  const q = $('#xSearch').value.trim().toLowerCase();
  const folders = q ? S.folders.filter(f => f.name.toLowerCase().includes(q)) : kids(S.cwd);
  const files = q ? S.files.filter(f => f.name.toLowerCase().includes(q)) : S.files.filter(f => (f.folder_id || null) === (S.cwd || null));
  const imgs = files.filter(x => (x.type || '').startsWith('image/'));
  const urls = {};
  if (imgs.length) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(imgs.map(i => i.path), 3600);
    (data || []).forEach(d => { if (d.signedUrl) urls[d.path] = d.signedUrl; });
  }
  if (tok !== renderTok) return;

  const item = (kind, o, icon, meta) => `<div class="xi" draggable="true" data-kind="${kind}" data-id="${o.id}" ${kind === 'folder' ? `data-drop="${o.id}"` : ''}>
    <div class="xic">${icon}</div><div class="xn" title="${esc(o.name)}">${esc(o.name)}</div><div class="xm">${meta}</div>
    <div class="xa">${kind === 'file' ? '<button data-act="dl" title="Descargar">⬇</button>' : ''}<button data-act="ren" title="Renombrar">✎</button><button data-act="mv" title="Mover a…">➜</button><button data-act="rm" title="Borrar">✕</button></div></div>`;
  const html = folders.map(f => item('folder', f, '📁', (kids(f.id).length + S.files.filter(x => x.folder_id === f.id).length) + ' elementos')).join('')
    + files.map(x => item('file', x, urls[x.path] ? `<img src="${esc(urls[x.path])}" alt="">` : fileIcon(x), fmtSize(x.size) + ' · ' + new Date(x.created_at).toLocaleDateString('es-MX'))).join('');
  $('#xList').className = 'xlist ' + mode;
  $('#xList').innerHTML = html || `<p class="xempty">${q ? 'Sin resultados.' : 'Carpeta vacía.<br>Arrastra archivos aquí, o usa <b>⬆ SUBIR</b> / <b>+ CARPETA</b>.'}</p>`;
}

/* navegación */
const vf = $('#v-files');
vf.addEventListener('click', e => {
  const go = e.target.closest('[data-go]'); if (!go) return;
  S.cwd = go.dataset.go === 'root' ? null : go.dataset.go; $('#xSearch').value = ''; renderExplorer();
});
$('#xUp').onclick = () => { const c = S.folders.find(f => f.id === S.cwd); S.cwd = c ? c.parent_id || null : null; renderExplorer(); };
$('#xSearch').oninput = renderExplorer;
$('#xView').onclick = () => { mode = mode === 'grid' ? 'list' : 'grid'; $('#xView').textContent = mode === 'grid' ? '☰ LISTA' : '▦ ICONOS'; renderExplorer(); };
$('#xNewF').onclick = async () => {
  const r = await ask('Nueva carpeta', [{ name: 'name', label: 'Nombre', req: true, ph: 'Planos, Manuales, Proveedores…' }]); if (!r) return;
  const { error } = await sb.from('folders').insert({ name: r.name, parent_id: S.cwd }); error ? showErr(error.message) : loadAll();
};

/* acciones por elemento */
$('#xList').addEventListener('click', async e => {
  const it = e.target.closest('.xi'); if (!it) return;
  const kind = it.dataset.kind, id = it.dataset.id, b = e.target.closest('button');
  const o = (kind === 'folder' ? S.folders : S.files).find(x => x.id === id); if (!o) return;
  if (!b) { if (kind === 'folder') { S.cwd = id; $('#xSearch').value = ''; renderExplorer(); } else preview(o); return; }
  const act = b.dataset.act;
  if (act === 'dl') return download(o);
  if (act === 'ren') {
    const r = await ask('Renombrar', [{ name: 'name', label: 'Nuevo nombre', value: o.name, req: true }]); if (!r) return;
    const { error } = await sb.from(kind === 'folder' ? 'folders' : 'files').update({ name: r.name }).eq('id', id); return error ? showErr(error.message) : loadAll();
  }
  if (act === 'mv') {
    const bad = kind === 'folder' ? descendants(id) : [];
    const opts = [['root', '🖥 Mi PC'], ...S.folders.filter(f => !bad.includes(f.id)).map(f => [f.id, '📁 ' + pathOf(f.id).map(n => n.name).join(' / ')])];
    const r = await ask('Mover a…', [{ name: 'to', label: 'Carpeta destino', options: opts, value: (o.parent_id || o.folder_id || 'root') }]); if (!r) return;
    return moveItem(kind, id, r.to === 'root' ? null : r.to);
  }
  if (act === 'rm') {
    if (!await confirmDlg(kind === 'folder' ? `¿Borrar la carpeta "${o.name}" y TODO su contenido?` : `¿Borrar "${o.name}"?`)) return;
    const paths = kind === 'folder' ? S.files.filter(x => descendants(id).includes(x.folder_id)).map(x => x.path) : [o.path];
    if (paths.length) await sb.storage.from(BUCKET).remove(paths);
    const { error } = await sb.from(kind === 'folder' ? 'folders' : 'files').delete().eq('id', id);
    error ? showErr(error.message) : loadAll();
  }
});
async function moveItem(kind, id, target) {
  if (kind === 'folder' && descendants(id).includes(target)) return showErr('No puedes mover una carpeta dentro de sí misma.');
  const { error } = kind === 'folder' ? await sb.from('folders').update({ parent_id: target }).eq('id', id) : await sb.from('files').update({ folder_id: target }).eq('id', id);
  error ? showErr(error.message) : loadAll();
}
async function download(x) {
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(x.path, 120, { download: x.name });
  error ? showErr(error.message) : (location.href = data.signedUrl);
}

/* vista previa */
let pvUrl = null;
const pv = $('#pv');
function closePv() { if (pvUrl) URL.revokeObjectURL(pvUrl); pvUrl = null; $('#pvBody').innerHTML = ''; pv.close(); }
$('#pvX').onclick = closePv; pv.addEventListener('cancel', e => { e.preventDefault(); closePv(); });
async function preview(x) {
  $('#pvName').textContent = x.name; $('#pvDl').onclick = () => download(x);
  $('#pvBody').innerHTML = '<p class="xempty">Cargando…</p>'; pv.showModal();
  const t = x.type || '', n = x.name.toLowerCase();
  try {
    if (t.startsWith('image/') || t.startsWith('video/') || t.startsWith('audio/')) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(x.path, 600); if (error) throw error;
      $('#pvBody').innerHTML = t.startsWith('image/') ? `<img src="${esc(data.signedUrl)}" alt="">` : `<${t.startsWith('video/') ? 'video' : 'audio'} src="${esc(data.signedUrl)}" controls autoplay></${t.startsWith('video/') ? 'video' : 'audio'}>`;
    } else if (t.includes('pdf') || n.endsWith('.pdf')) {
      const { data, error } = await sb.storage.from(BUCKET).download(x.path); if (error) throw error;
      pvUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      $('#pvBody').innerHTML = `<iframe src="${pvUrl}"></iframe>`;
    } else if ((/\.(txt|csv|json|md|nc|tap|log)$/.test(n)) && x.size < 2e6) {
      const { data, error } = await sb.storage.from(BUCKET).download(x.path); if (error) throw error;
      $('#pvBody').innerHTML = `<pre>${esc(await data.text())}</pre>`;
    } else $('#pvBody').innerHTML = `<p class="xempty">${fileIcon(x)}<br>Sin vista previa para este tipo.<br>Usa ⬇ para descargarlo.</p>`;
  } catch (er) { $('#pvBody').innerHTML = `<p class="xempty">No se pudo abrir: ${esc(er.message || er)}</p>`; }
}

/* subir */
async function upload(fileList, target = S.cwd) {
  for (const file of fileList) {
    toast('Subiendo ' + file.name + '…');
    const path = `${user.id}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (up.error) { showErr(file.name + ': ' + up.error.message); continue; }
    const ins = await sb.from('files').insert({ name: file.name, path, size: file.size, type: file.type, folder_id: target });
    if (ins.error) { await sb.storage.from(BUCKET).remove([path]); showErr(ins.error.message); }
  }
  toast('Listo'); loadAll();
}
$('#upBtn').onclick = () => $('#upInput').click();
$('#upInput').onchange = e => { upload([...e.target.files]); e.target.value = ''; };

/* arrastrar y soltar (mover dentro y subir desde la PC) */
const clearOver = () => $$('.over').forEach(x => x.classList.remove('over'));
vf.addEventListener('dragstart', e => { const it = e.target.closest('.xi'); if (it) e.dataTransfer.setData('text/x-hub', it.dataset.kind + ':' + it.dataset.id); });
vf.addEventListener('dragover', e => { e.preventDefault(); clearOver(); (e.target.closest('[data-drop]') || $('#xMain')).classList.add('over'); });
vf.addEventListener('dragleave', e => { if (!e.relatedTarget) clearOver(); });
vf.addEventListener('dragend', clearOver);
vf.addEventListener('drop', e => {
  e.preventDefault(); clearOver();
  const t = e.target.closest('[data-drop]'), target = t ? (t.dataset.drop === 'root' ? null : t.dataset.drop) : S.cwd;
  const hub = e.dataTransfer.getData('text/x-hub');
  if (hub) { const [k, id] = hub.split(':'); return moveItem(k, id, target); }
  if (e.dataTransfer.files.length) upload([...e.dataTransfer.files], target);
});
['dragover', 'drop'].forEach(ev => window.addEventListener(ev, e => e.preventDefault()));

/* ---------- respaldo ---------- */
$('#btnBackup').onclick = () => {
  const blob = new Blob([JSON.stringify({ exportado: new Date().toISOString(), accesos: S.shortcuts, libretas: S.notebooks, notas: S.notes, archivos: S.files.map(({ name, size, type, notebook_id }) => ({ name, size, type, notebook_id })) }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jarvis-hub-respaldo-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
};
})();
