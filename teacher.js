/* =====================================================================
   CaseQuery — TEACHER DASHBOARD
   Reports · Learners (user management) · Modules (content management) · Review (question validation)

   Everything here reads and writes the real Firestore data through window.CQAuth.
   Hiding a button is only a convenience: firestore.rules enforce who may read/write each collection,
   so a learner who opens this screen by other means still gets "permission denied" from the server.
   ===================================================================== */

const TD = { tab:'reports', users:null, cases:null, loading:false, error:'', q:'', caseFilter:'all', reportSort:'points' };
const STATUS_LABEL = { draft:'Draft', pending:'Pending review', approved:'Approved', rejected:'Rejected', builtin:'Built-in' };
const h = uiEsc;
const fmtDate = t => t ? new Date(t).toLocaleDateString(undefined, { year:'numeric', month:'short', day:'numeric' }) : '—';
const fmtAgo = t => { if (!t) return 'never'; const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
const linesOf = txt => String(txt || '').split('\n').map(x => x.trim()).filter(Boolean);
const myUid = () => (currentUser && currentUser.uid) || '';

function staffError(err) {
  const code = (err && err.code) || '';
  if (/permission-denied/.test(code)) return 'The server refused this action: your account does not have permission. Ask an administrator to check your role, and make sure the latest firestore.rules are published.';
  if (/unavailable|network/.test(code)) return 'Could not reach Firebase. Check your connection and try again.';
  if (code === 'cq/not-configured') return 'Firebase is not connected yet, so the Teacher Dashboard has no data to show. Add your web app config to firebase-config.js (see FIREBASE_SETUP.md).';
  return (err && err.message) || 'Something went wrong.';
}

/* ------------------------------- data ------------------------------- */
async function teacherLoad(force) {
  if (TD.loading) return;
  if (!force && TD.users && TD.cases) return;
  TD.loading = true; TD.error = ''; paintTeacher();
  try {
    const [users, cases] = await Promise.all([CQAuth.listUsers(), CQAuth.listCases('all')]);
    TD.users = users; TD.cases = cases;
  } catch (err) { TD.error = staffError(err); console.warn('CaseQuery: teacher data load failed', err); }
  TD.loading = false; paintTeacher();
}
const learnersOnly = () => (TD.users || []).filter(u => u.role === 'learner');

function metricsFor(u) {
  const ids = Object.keys(u.progress || {}).filter(id => u.progress[id] && u.progress[id].completed);
  let points = 0, hints = 0, wrong = 0, sql = 0, bug = 0, lastAt = Math.max(u.lastSeen || 0, u.updatedAt || 0); const ratios = [];
  ids.forEach(id => {
    const p = u.progress[id], c = caseById(id);
    const earned = Math.min(p.earned || 0, c ? maxFor(c) : (p.earned || 0));
    points += earned; hints += p.hints || 0; wrong += p.wrong || 0; lastAt = Math.max(lastAt, p.at || 0);
    if (c) ratios.push(Math.min(1, earned / baseFor(c)));
    if (sqlCases[id]) sql++; else bug++;
  });
  const avg = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;
  return { solved:ids.length, sql, bug, points, hints, wrong, avg, grade:avg === null ? '—' : gradeFromRatio(avg), lastAt, ids };
}
function caseRows() {
  const learners = learnersOnly();
  return [...Object.values(sqlCases).map(c => ({ c, kind:'sql' })), ...Object.values(bugCases).map(c => ({ c, kind:'bug' }))].map(({ c, kind }) => {
    const done = learners.map(u => u.progress && u.progress[c.id]).filter(p => p && p.completed);
    const n = done.length, avg = f => n ? done.reduce((s, p) => s + (f(p) || 0), 0) / n : null;
    return { id:c.id, title:c.title, kind, difficulty:c.difficulty, completions:n, rate:learners.length ? n / learners.length : 0,
             avgPoints:avg(p => Math.min(p.earned || 0, maxFor(c))), avgHints:avg(p => p.hints), avgWrong:avg(p => p.wrong) };
  }).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'sql' ? -1 : 1) || a.id - b.id);
}

/* ------------------------------- CSV / print ------------------------------- */
function csvCell(v) { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function downloadCSV(name, rows) {
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type:'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
function downloadLearnerReport() {
  const rows = [['Learner', 'Email', 'Cases closed', 'SQL cases', 'Java cases', 'Total points', 'Average grade', 'Hints used', 'Wrong submissions', 'Last active']];
  learnersOnly().map(u => ({ u, m:metricsFor(u) })).sort((a, b) => b.m.points - a.m.points)
    .forEach(({ u, m }) => rows.push([u.displayName, u.email, m.solved, m.sql, m.bug, m.points, m.grade, m.hints, m.wrong, m.lastAt ? new Date(m.lastAt).toISOString().slice(0, 10) : '']));
  downloadCSV('casequery-learner-report-' + stamp() + '.csv', rows);
}
function downloadCaseReport() {
  const rows = [['Case', 'Title', 'Track', 'Difficulty', 'Learners who closed it', 'Completion rate %', 'Average points', 'Average hints', 'Average wrong submissions']];
  caseRows().forEach(r => rows.push([r.id, r.title, r.kind === 'sql' ? 'SQL Detective' : 'Bug Hunter', r.difficulty, r.completions, Math.round(r.rate * 100),
    r.avgPoints === null ? '' : r.avgPoints.toFixed(1), r.avgHints === null ? '' : r.avgHints.toFixed(2), r.avgWrong === null ? '' : r.avgWrong.toFixed(2)]));
  downloadCSV('casequery-case-analysis-' + stamp() + '.csv', rows);
}
function downloadOneLearner(uid) {
  const u = (TD.users || []).find(x => x.uid === uid); if (!u) return;
  const rows = [['Case', 'Title', 'Difficulty', 'Points', 'Grade', 'Hints', 'Wrong submissions', 'Closed on']];
  Object.keys(u.progress || {}).filter(id => u.progress[id].completed).forEach(id => {
    const p = u.progress[id], c = caseById(id);
    rows.push([id, c ? c.title : '(removed)', c ? c.difficulty : '', p.earned || 0, p.grade || '', p.hints == null ? '' : p.hints, p.wrong == null ? '' : p.wrong, p.at ? new Date(p.at).toISOString().slice(0, 10) : '']);
  });
  downloadCSV('casequery-' + (u.displayName || 'learner').replace(/\W+/g, '-').toLowerCase() + '-' + stamp() + '.csv', rows);
}

/* ------------------------------- painting ------------------------------- */
/* entry point called by the app shell whenever the Teacher screen is shown */
function renderTeacher() {
  if (!isStaff()) return;
  paintTeacher();
  if (window.CQAuth && CQAuth.configured && !TD.users && !TD.loading && !TD.error) teacherLoad();
}
function setTDTab(t) { TD.tab = t; TD.q = ''; paintTeacher(); }
const pendingForMe = () => (TD.cases || []).filter(c => !c.builtIn && c.status === 'pending');

function paintTeacher() {
  const root = document.getElementById('teacherMain'); if (!root) return;
  const pend = pendingForMe().length;
  const tabs = [['reports', 'Reports'], ['learners', 'Learners'], ['modules', 'Modules'], ['review', 'Review' + (pend ? ' (' + pend + ')' : '')]];
  let body;
  if (!window.CQAuth || !CQAuth.configured) body = `<div class="lb-state">${h(staffError({ code:'cq/not-configured' }))}</div>`;
  else if (TD.loading && !TD.users) body = spinnerHTML('Loading learners and modules…');
  else if (TD.error) body = `<div class="lb-state bad-state"><p>${h(TD.error)}</p><button class="btn2 solid" onclick="teacherLoad(true)">Try again</button></div>`;
  else if (!TD.users) body = spinnerHTML('Loading…');
  else body = { reports:reportsHTML, learners:learnersHTML, modules:modulesHTML, review:reviewHTML }[TD.tab]();
  root.innerHTML = `<div class="t-sql teach">
    <div class="crumb mono">INSTRUCTOR CONSOLE / ${h(roleLabel(currentUser && currentUser.role).toUpperCase())}</div>
    <div class="dash-head"><div><h1 class="dash-title">Teacher Dashboard</h1><p class="dash-tag">Monitor learners, manage learning modules and validate questions before learners see them.</p></div>
      <button class="btn2 ghost" onclick="teacherLoad(true)" ${TD.loading ? 'disabled' : ''}>${TD.loading ? 'Refreshing…' : '↻ Refresh data'}</button></div>
    <div class="seg td-tabs" role="tablist">${tabs.map(([id, label]) => `<button class="${TD.tab === id ? 'on t-sql' : ''}" onclick="setTDTab('${id}')">${h(label)}</button>`).join('')}</div>
    <div class="td-body">${body}</div></div>`;
}

/* ------------------------------- Reports ------------------------------- */
function reportsHTML() {
  const learners = learnersOnly(), ms = learners.map(metricsFor);
  const week = Date.now() - 7 * 86400000;
  const active = ms.filter(m => m.lastAt >= week).length;
  const closed = ms.reduce((s, m) => s + m.solved, 0);
  const totalPts = ms.reduce((s, m) => s + m.points, 0);
  const withAvg = ms.filter(m => m.avg !== null);
  const avgAll = withAvg.length ? withAvg.reduce((s, m) => s + m.avg, 0) / withAvg.length : null;
  const playable = Object.keys(sqlCases).length + Object.keys(bugCases).length;
  const rate = learners.length ? Math.round(closed / (learners.length * playable) * 100) : 0;
  const card = (label, val, sub) => `<div class="coach-card"><span class="mono coach-h">${label}</span><b class="coach-big">${val}</b><span class="coach-sub">${sub}</span></div>`;
  const q = TD.q.trim().toLowerCase();
  const sorted = learners.map((u, i) => ({ u, m:ms[i] })).filter(x => !q || (x.u.displayName + ' ' + x.u.email).toLowerCase().includes(q))
    .sort((a, b) => TD.reportSort === 'name' ? a.u.displayName.localeCompare(b.u.displayName) : TD.reportSort === 'recent' ? b.m.lastAt - a.m.lastAt : b.m.points - a.m.points);
  const cr = caseRows();
  return `<div class="td-summary">
      ${card('LEARNERS', learners.length, active + ' active in the last 7 days')}
      ${card('CASES CLOSED', closed, 'completion rate ' + rate + '%')}
      ${card('AVERAGE POINTS', learners.length ? Math.round(totalPts / learners.length) : 0, 'per learner')}
      ${card('AVERAGE GRADE', avgAll === null ? '—' : gradeFromRatio(avgAll), withAvg.length + ' learners with closed cases')}
    </div>
    <div class="td-bar"><h3>Learner performance</h3><div class="td-tools">
      <label class="search">${ic('search', 14)}<input type="text" placeholder="Search learners…" value="${h(TD.q)}" oninput="TD.q=this.value;paintTDKeepFocus()"></label>
      <select class="select2" onchange="TD.reportSort=this.value;paintTeacher()" aria-label="Sort"><option value="points" ${TD.reportSort === 'points' ? 'selected' : ''}>Sort: points</option><option value="name" ${TD.reportSort === 'name' ? 'selected' : ''}>Sort: name</option><option value="recent" ${TD.reportSort === 'recent' ? 'selected' : ''}>Sort: last active</option></select>
      <button class="btn2 solid" onclick="downloadLearnerReport()">⭳ Download CSV</button>
      <button class="btn2 ghost" onclick="window.print()">Print / save PDF</button></div></div>
    <div class="td-table-wrap"><table class="td-table"><thead><tr><th>Learner</th><th>Closed</th><th>SQL</th><th>Java</th><th>Points</th><th>Avg grade</th><th>Hints</th><th>Wrong</th><th>Last active</th></tr></thead><tbody>
      ${sorted.length ? sorted.map(({ u, m }) => `<tr><td><b>${h(u.displayName || 'Unnamed')}</b><small>${h(u.email)}</small></td><td>${m.solved}</td><td>${m.sql}</td><td>${m.bug}</td><td class="num">${m.points.toLocaleString()}</td><td><span class="grade-pill g${m.grade}">${m.grade}</span></td><td>${m.hints}</td><td>${m.wrong}</td><td>${fmtAgo(m.lastAt)}</td></tr>`).join('')
        : `<tr><td colspan="9" class="td-empty">${learners.length ? 'No learners match your search.' : 'No learners have registered yet.'}</td></tr>`}
    </tbody></table></div>
    <div class="td-bar"><h3>Performance by case</h3><div class="td-tools"><button class="btn2 ghost" onclick="downloadCaseReport()">⭳ Download CSV</button></div></div>
    <p class="td-note">Use this to spot cases that are too hard (low completion, many wrong submissions) or too easy for their difficulty level.</p>
    <div class="td-table-wrap"><table class="td-table"><thead><tr><th>Case</th><th>Track</th><th>Level</th><th>Closed by</th><th>Completion</th><th>Avg points</th><th>Avg hints</th><th>Avg wrong</th></tr></thead><tbody>
      ${cr.map(r => `<tr><td><b>#${r.id} ${h(r.title)}</b></td><td>${r.kind === 'sql' ? 'SQL' : 'Java'}</td><td>${h(r.difficulty)}</td><td>${r.completions}</td><td><div class="mini-bar"><i style="width:${Math.round(r.rate * 100)}%"></i></div> ${Math.round(r.rate * 100)}%</td><td>${r.avgPoints === null ? '—' : r.avgPoints.toFixed(0)}</td><td>${r.avgHints === null ? '—' : r.avgHints.toFixed(1)}</td><td>${r.avgWrong === null ? '—' : r.avgWrong.toFixed(1)}</td></tr>`).join('')}
    </tbody></table></div>`;
}
function paintTDKeepFocus() {
  const el = document.activeElement, pos = el && el.selectionStart; paintTeacher();
  const inp = document.querySelector('#teacherMain .search input'); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (e) {} }
}

/* ------------------------------- Learners (user management) ------------------------------- */
function learnersHTML() {
  const q = TD.q.trim().toLowerCase();
  const list = (TD.users || []).filter(u => isAdmin() || u.role === 'learner')
    .filter(u => !q || (u.displayName + ' ' + u.email).toLowerCase().includes(q))
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'learner' ? 1 : -1) || (a.displayName || '').localeCompare(b.displayName || ''));
  return `<div class="td-bar"><h3>${isAdmin() ? 'All users' : 'Registered learners'} <span class="mono">${list.length}</span></h3><div class="td-tools">
      <label class="search">${ic('search', 14)}<input type="text" placeholder="Search by name or email…" value="${h(TD.q)}" oninput="TD.q=this.value;paintTDKeepFocus()"></label></div></div>
    ${isAdmin() ? '<p class="td-note">As an administrator you can promote a user to Teacher or Administrator. Teachers can only switch learner access on or off.</p>' : '<p class="td-note">You can view each learner’s progress and switch a learner’s access on or off. Only an administrator can change roles.</p>'}
    <div class="td-table-wrap"><table class="td-table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Points</th><th>Closed</th><th>Last active</th><th></th></tr></thead><tbody>
    ${list.length ? list.map(u => { const m = metricsFor(u), self = u.uid === myUid();
      return `<tr><td><b>${h(u.displayName || 'Unnamed')}</b>${self ? ' <em class="you">YOU</em>' : ''}<small>${h(u.email)}</small></td>
        <td>${isAdmin() && !self ? `<select class="select2 role-sel" onchange="changeRole('${h(u.uid)}', this.value, '${h(u.role)}', this)" aria-label="Role for ${h(u.displayName)}">${['learner', 'teacher', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${roleLabel(r)}</option>`).join('')}</select>` : `<span class="role-pill r-${u.role}">${roleLabel(u.role)}</span>`}</td>
        <td><span class="status-pill ${u.disabled ? 'off' : 'on'}">${u.disabled ? 'Disabled' : 'Active'}</span></td>
        <td class="num">${m.points.toLocaleString()}</td><td>${m.solved}</td><td>${fmtAgo(m.lastAt)}</td>
        <td class="td-actions"><button class="btn2 ghost" onclick="viewLearner('${h(u.uid)}')">View progress</button>
        ${!self && (u.role === 'learner' || isAdmin()) ? `<button class="btn2 ${u.disabled ? 'solid' : 'ghost'}" onclick="toggleAccess('${h(u.uid)}')">${u.disabled ? 'Enable access' : 'Disable access'}</button>` : ''}</td></tr>`; }).join('')
      : `<tr><td colspan="7" class="td-empty">No users found.</td></tr>`}
    </tbody></table></div>`;
}
async function toggleAccess(uid) {
  const u = (TD.users || []).find(x => x.uid === uid); if (!u) return;
  const disabling = !u.disabled;
  const ok = await confirmDialog({ title: disabling ? 'Disable access?' : 'Enable access?', danger: disabling,
    message: disabling ? `<b>${h(u.displayName)}</b> will be signed out of play and can no longer save progress or appear on the leaderboard until you enable the account again. Their existing progress is kept.`
                       : `<b>${h(u.displayName)}</b> will be able to play and save progress again.`,
    confirmText: disabling ? 'Disable access' : 'Enable access' });
  if (!ok) return;
  try { await CQAuth.setDisabled(uid, disabling); u.disabled = disabling; toast((u.displayName || 'User') + (disabling ? ' disabled.' : ' enabled.'), 'good'); }
  catch (err) { toast(staffError(err), 'bad'); }
  paintTeacher();
}
async function changeRole(uid, role, oldRole, sel) {
  const u = (TD.users || []).find(x => x.uid === uid); if (!u || role === oldRole) return;
  const ok = await confirmDialog({ title:'Change role?', danger: role === 'admin',
    message: `Change <b>${h(u.displayName)}</b> from <b>${roleLabel(oldRole)}</b> to <b>${roleLabel(role)}</b>?` +
      (role === 'admin' ? '<br><br><b>Administrators have full control</b>, including changing everyone’s role.' : role === 'teacher' ? '<br><br>Teachers can manage content, validate questions, view learners and download reports. They cannot change roles.' : '<br><br>They will lose access to the Teacher Dashboard.'),
    confirmText:'Change role' });
  if (!ok) { sel.value = oldRole; return; }
  try { await CQAuth.setRole(uid, role); u.role = role; toast(u.displayName + ' is now ' + roleLabel(role) + '.', 'good'); }
  catch (err) { sel.value = oldRole; toast(staffError(err), 'bad'); }
  paintTeacher();
}
function viewLearner(uid) {
  const u = (TD.users || []).find(x => x.uid === uid); if (!u) return;
  const m = metricsFor(u);
  const rows = m.ids.map(id => { const p = u.progress[id], c = caseById(id); return { id, p, c }; }).sort((a, b) => (b.p.at || 0) - (a.p.at || 0));
  const st = u.stats || { concepts:{} };
  const weak = Object.keys(st.concepts || {}).map(k => Object.assign({ key:k }, st.concepts[k])).filter(x => TUTORIALS[x.key] && x.wrong >= ADAPT.weakWrong && x.wrong > (x.solved || 0) * 2);
  const row = (l, v) => `<div class="bd-row"><span>${l}</span><b class="mono">${v}</b></div>`;
  openModal({ title:(u.displayName || 'Learner') + ' · progress', wide:true, body:`
    <div class="td-detail">
      <div class="td-detail-grid">${row('Email', h(u.email))}${row('Role', roleLabel(u.role))}${row('Account', u.disabled ? 'Disabled' : 'Active')}${row('Joined', fmtDate(u.createdAt))}${row('Last active', fmtAgo(m.lastAt))}
        ${row('Total points', m.points.toLocaleString())}${row('Cases closed', m.solved)}${row('Average grade', m.grade)}${row('Hints used', m.hints)}${row('Wrong submissions', m.wrong)}</div>
      <h5>Closed cases</h5>
      <div class="td-table-wrap"><table class="td-table compact"><thead><tr><th>Case</th><th>Level</th><th>Points</th><th>Grade</th><th>Hints</th><th>Wrong</th><th>Closed</th></tr></thead><tbody>
      ${rows.length ? rows.map(({ id, p, c }) => `<tr><td>#${h(id)} ${h(c ? c.title : '(removed)')}</td><td>${h(c ? c.difficulty : '')}</td><td class="num">${p.earned || 0}</td><td>${h(p.grade || '')}</td><td>${p.hints == null ? '—' : p.hints}</td><td>${p.wrong == null ? '—' : p.wrong}</td><td>${fmtDate(p.at)}</td></tr>`).join('') : '<tr><td colspan="7" class="td-empty">No cases closed yet.</td></tr>'}
      </tbody></table></div>
      <h5>Areas needing attention</h5>
      ${weak.length ? weak.map(w => `<p class="td-weak">${h(tutorialTitle(w.key))}: ${w.wrong} wrong answers, ${w.solved || 0} solved. The system is already recommending this tutorial to the learner.</p>`).join('') : '<p class="td-note">No repeated mistakes detected.</p>'}
    </div>`,
    actions:[{ label:'Download CSV', cls:'ghost', keepOpen:true, onClick:() => downloadOneLearner(uid) }, { label:'Close', cls:'solid' }] });
}

/* ------------------------------- Modules (content management) ------------------------------- */
function moduleRows() {
  const docs = TD.cases || [];
  const rows = [];
  [['sql', sqlCases], ['bug', bugCases]].forEach(([kind, reg]) => Object.values(reg).forEach(c => {
    if (c.custom) return;
    const ov = docs.find(d => d.builtIn && String(d.id) === String(c.id));
    rows.push({ id:c.id, kind, title:c.title, difficulty:c.difficulty, status:'builtin', enabled:!(ov && ov.enabled === false), builtIn:true, c });
  }));
  docs.filter(d => !d.builtIn).forEach(d => rows.push({ id:Number(d.id), kind:d.track, title:d.title, difficulty:d.difficulty, status:d.status, enabled:d.enabled !== false, builtIn:false, doc:d }));
  return rows;
}
function modulesHTML() {
  const rows = moduleRows().filter(r => TD.caseFilter === 'all' || r.kind === TD.caseFilter || r.status === TD.caseFilter)
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'sql' ? -1 : 1) || a.id - b.id);
  const filt = [['all', 'All'], ['sql', 'SQL'], ['bug', 'Java'], ['pending', 'Pending'], ['draft', 'Drafts'], ['rejected', 'Rejected']];
  return `<div class="td-bar"><h3>Learning modules <span class="mono">${rows.length}</span></h3><div class="td-tools">
      <select class="select2" onchange="TD.caseFilter=this.value;paintTeacher()" aria-label="Filter modules">${filt.map(([v, l]) => `<option value="${v}" ${TD.caseFilter === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn2 solid" onclick="openCaseEditor('sql')">+ New SQL case</button><button class="btn2 solid" onclick="openCaseEditor('bug')">+ New Java case</button></div></div>
    <p class="td-note">Built-in cases can have their text and difficulty edited and can be switched off. New cases you write must be approved by another teacher before learners can see them.</p>
    <div class="td-table-wrap"><table class="td-table"><thead><tr><th>Case</th><th>Track</th><th>Level</th><th>Status</th><th>Visible to learners</th><th></th></tr></thead><tbody>
    ${rows.map(r => { const mine = !r.builtIn && r.doc.createdBy === myUid(); const live = r.builtIn ? r.enabled : (r.status === 'approved' && r.enabled);
      return `<tr><td><b>#${r.id} ${h(r.title)}</b>${r.doc && r.doc.status === 'rejected' && r.doc.feedback ? `<small class="fb-rej">Reviewer feedback: ${h(r.doc.feedback)}</small>` : ''}${r.doc && !mine ? `<small>by ${h(r.doc.createdByName || 'a teacher')}</small>` : ''}</td>
      <td>${r.kind === 'sql' ? 'SQL' : 'Java'}</td><td>${h(r.difficulty)}</td><td><span class="status-pill s-${r.status}">${STATUS_LABEL[r.status] || h(r.status)}</span></td>
      <td><label class="switch" title="${r.builtIn || r.status === 'approved' ? 'Show or hide this module for learners' : 'Only approved modules can be shown to learners'}"><input type="checkbox" ${r.enabled ? 'checked' : ''} ${(r.builtIn || r.status === 'approved') ? '' : 'disabled'} onchange="toggleModule('${r.builtIn ? 'b' : 'c'}', ${r.id}, this)"><i></i></label> <small>${live ? 'Live' : 'Hidden'}</small></td>
      <td class="td-actions">${r.builtIn ? `<button class="btn2 ghost" onclick="editBuiltIn(${r.id})">Edit text</button><button class="btn2 ghost" onclick="previewBuiltIn(${r.id})">Preview</button>`
        : `${mine ? `<button class="btn2 ghost" onclick="openCaseEditor('${r.kind}', ${r.id})">Edit</button>` : `<button class="btn2 ghost" onclick="openReview(${r.id})">View</button>`}
           <button class="btn2 ghost" onclick="previewDoc(${r.id})">Preview</button>
           ${mine && (r.status === 'draft' || r.status === 'rejected') ? `<button class="btn2 solid" onclick="submitForReview(${r.id})">Submit for review</button><button class="btn2 ghost danger-t" onclick="deleteModule(${r.id})">Delete</button>` : ''}
           ${r.status === 'approved' && !mine && isAdmin() ? `<button class="btn2 ghost danger-t" onclick="deleteModule(${r.id})">Delete</button>` : ''}`}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
async function toggleModule(type, id, cb) {
  const want = cb.checked;
  const row = moduleRows().find(r => r.id === id && (type === 'b') === r.builtIn); if (!row) return;
  const ok = await confirmDialog({ title: want ? 'Show module?' : 'Hide module?', danger: !want,
    message: want ? `<b>${h(row.title)}</b> will become visible to learners.` : `<b>${h(row.title)}</b> will be hidden from learners. Points already earned on it are kept.`, confirmText: want ? 'Show module' : 'Hide module' });
  if (!ok) { cb.checked = !want; return; }
  try {
    if (type === 'b') await CQAuth.saveOverlay(id, { title:row.c.title, desc:row.c.desc, difficulty:row.c.difficulty, enabled:want });
    else await CQAuth.saveCase(id, { enabled:want }, false);
    toast('Module ' + (want ? 'shown' : 'hidden') + '.', 'good');
    await teacherLoad(true); loadRemoteContent();
  } catch (err) { cb.checked = !want; toast(staffError(err), 'bad'); }
}
async function deleteModule(id) {
  const d = (TD.cases || []).find(x => Number(x.id) === id && !x.builtIn); if (!d) return;
  const ok = await confirmDialog({ title:'Delete this case?', danger:true, message:`<b>${h(d.title)}</b> will be permanently deleted. This cannot be undone.`, confirmText:'Delete case' });
  if (!ok) return;
  try { await CQAuth.deleteCase(id); toast('Case deleted.', 'good'); await teacherLoad(true); loadRemoteContent(); }
  catch (err) { toast(staffError(err), 'bad'); }
}
async function submitForReview(id) {
  const d = (TD.cases || []).find(x => Number(x.id) === id && !x.builtIn); if (!d) return;
  const v = validateCaseDoc(d);
  if (!v.ok) { openModal({ title:'This case is not ready', body:validationHTML(v) + '<p class="td-note">Edit the case and fix the items marked ✗ before submitting it for review.</p>', actions:[{ label:'Close', cls:'solid' }] }); return; }
  const ok = await confirmDialog({ title:'Submit for review?', message:`<b>${h(d.title)}</b> will be sent to another teacher or administrator. Learners will see it only after it is approved.`, confirmText:'Submit for review' });
  if (!ok) return;
  try { await CQAuth.saveCase(id, Object.assign({}, caseDocFields(d), { status:'pending', feedback:'', submittedAt:Date.now() }), false); toast('Submitted for review.', 'good'); await teacherLoad(true); }
  catch (err) { toast(staffError(err), 'bad'); }
}
function caseDocFields(d) {
  const out = {}; ['id', 'track', 'title', 'desc', 'briefing', 'difficulty', 'minutes', 'concepts', 'instructions', 'objectives', 'hints', 'assist', 'metaLine', 'enabled', 'builtIn',
    'tablesJson', 'expectJson', 'match', 'maxRows', 'relation', 'culpritName', 'culpritUsername', 'referenceQuery', 'file', 'code', 'console', 'bugs', 'refs'].forEach(k => { if (d[k] !== undefined) out[k] = d[k]; });
  return out;
}

/* ---- built-in case text overlay ---- */
function editBuiltIn(id) {
  const c = sqlCases[id] || bugCases[id]; if (!c) return;
  const info = CASE_INFO[id] || {};
  openModal({ title:'Edit built-in case · #' + id, wide:true, persistent:true, body:`<div class="form">
      <p class="td-note">Text and difficulty are stored in Firestore as an overlay. The puzzle itself (tables, Java source, answer checks) stays in the code. Changing the difficulty changes the points the case is worth.</p>
      ${field('Title', `<input id="ef_title" type="text" maxlength="120" value="${h(c.title)}">`)}
      ${field('Difficulty', diffSelect('ef_diff', c.difficulty), 'Easy: basic concepts. Medium: several steps. Hard: complex logic.')}
      ${field('Short description', `<textarea id="ef_desc" rows="2">${h(c.desc)}</textarea>`)}
      ${field('Story / briefing', `<textarea id="ef_brief" rows="4">${h(c.briefing || '')}</textarea>`)}
      ${field('Instructions (one step per line)', `<textarea id="ef_instr" rows="4">${h((info.steps || []).join('\n'))}</textarea>`)}
      ${field('Objectives (one per line)', `<textarea id="ef_obj" rows="3">${h((c.objectives || []).join('\n'))}</textarea>`)}
      ${field('Hints (up to 3, one per line)', `<textarea id="ef_hints" rows="3">${h((c.hints || []).join('\n'))}</textarea>`, 'Hints cost points, so keep them in order from gentle to specific.')}
      <div class="feedback" id="ef_err" role="alert"></div></div>`,
    actions:[{ label:'Cancel', cls:'ghost' }, { label:'Save changes', cls:'solid', keepOpen:true, onClick:async (btn, bg) => {
      const v = id2 => bg.querySelector('#' + id2).value;
      const title = v('ef_title').trim(), err = bg.querySelector('#ef_err');
      if (!title) { showFormError(err, 'Title is required.'); return; }
      const obj = linesOf(v('ef_obj')), hints = linesOf(v('ef_hints')).slice(0, 3);
      if (!obj.length) { showFormError(err, 'Add at least one objective.'); return; }
      const ov = docsOverlay(id);
      await withBusy(btn, 'Saving…', async () => {
        try {
          await CQAuth.saveOverlay(id, { title, desc:v('ef_desc').trim() || c.desc, briefing:v('ef_brief').trim(), difficulty:v('ef_diff'), instructions:linesOf(v('ef_instr')), objectives:obj, hints, enabled:!(ov && ov.enabled === false) });
          closeModal(true); toast('Saved.', 'good'); await teacherLoad(true); loadRemoteContent();
        } catch (e) { showFormError(err, staffError(e)); }
      });
    } }] });
}
const docsOverlay = id => (TD.cases || []).find(d => d.builtIn && String(d.id) === String(id));
function previewBuiltIn(id) {
  const c = sqlCases[id] || bugCases[id]; if (!c) return;
  closeModal(true);
  const copy = Object.assign({}, c, { preview:true, _restore:c });
  (sqlCases[id] ? sqlCases : bugCases)[id] = copy;
  sqlCases[id] ? openSqlCase(id) : openBugCase(id);
}

/* ------------------------------- form helpers ------------------------------- */
function field(label, input, hint) { return `<label class="field"><span>${h(label)}</span>${input}${hint ? `<small>${h(hint)}</small>` : ''}</label>`; }
function diffSelect(id, val) { return `<select id="${id}" class="select2 full">${['Easy', 'Medium', 'Hard'].map(d => `<option ${d === val ? 'selected' : ''}>${d}</option>`).join('')}</select>`; }
function showFormError(el, msg) { el.textContent = msg; el.className = 'feedback show bad'; el.scrollIntoView({ block:'nearest' }); }
function conceptSelect(id, track, val) {
  return `<select id="${id}" class="select2 full"><option value="">None</option>${Object.keys(TUTORIALS).filter(k => TUTORIALS[k].track === track).map(k => `<option value="${k}" ${k === val ? 'selected' : ''}>${h(TUTORIALS[k].title)}</option>`).join('')}</select>`;
}

/* ------------------------------- case editor ------------------------------- */
const SQL_EXAMPLE = '{\n  "suspects": [\n    {"id": 1, "name": "Ana Cruz", "city": "Manila"},\n    {"id": 2, "name": "Ben Reyes", "city": "Cebu"}\n  ]\n}';
function nextCaseId(track) {
  const base = track === 'sql' ? 1000 : 2000;
  const used = (TD.cases || []).filter(d => !d.builtIn && d.track === track).map(d => Number(d.id));
  return Math.max(base, ...used) + 1;
}
function openCaseEditor(track, id) {
  const existing = id ? (TD.cases || []).find(d => Number(d.id) === id && !d.builtIn) : null;
  const d = existing || { track, difficulty:'Easy', minutes:20, objectives:[], instructions:[], hints:[], bugs:[], code:[], console:[] };
  const isSql = track === 'sql';
  const body = `<div class="form">
    <p class="td-note">${isSql ? 'A SQL case needs data, a reference query that produces the expected evidence, and a story. Learners must reproduce that evidence with their own SELECT query.' : 'A Java case needs buggy source code and, for each defect, the line, the kind of error, and the accepted corrected lines.'} Your case will be checked automatically before it can be submitted for review.</p>
    ${field('Title', `<input id="ce_title" type="text" maxlength="120" value="${h(d.title || '')}" placeholder="e.g. The Missing Receipt">`)}
    <div class="two">${field('Difficulty', diffSelect('ce_diff', d.difficulty), 'Easy: basic concepts. Medium: several steps. Hard: complex logic.')}${field('Estimated minutes', `<input id="ce_min" type="number" min="5" max="120" value="${d.minutes || 20}">`)}</div>
    ${field('Tutorial that explains the concept', conceptSelect('ce_concept', track, (d.concepts || [])[0]))}
    ${field('Short description (one or two sentences)', `<textarea id="ce_desc" rows="2" maxlength="2000">${h(d.desc || '')}</textarea>`)}
    ${field('Story and problem', `<textarea id="ce_brief" rows="4">${h(d.briefing || '')}</textarea>`, 'Tell the detective story and state the problem the learner must solve.')}
    ${field('Instructions (one step per line)', `<textarea id="ce_instr" rows="4" placeholder="Read the schema…&#10;Write a SELECT that…">${h((d.instructions || []).join('\n'))}</textarea>`)}
    ${field('Objectives (one per line)', `<textarea id="ce_obj" rows="3">${h((d.objectives || []).join('\n'))}</textarea>`)}
    ${field('Hints (up to 3, gentle to specific, one per line)', `<textarea id="ce_hints" rows="3">${h((d.hints || []).join('\n'))}</textarea>`)}
    ${field('Detective’s Assist (free extra help after 3 wrong submissions)', `<textarea id="ce_assist" rows="2">${h(d.assist || '')}</textarea>`)}
    ${isSql ? `
      ${field('Tables (JSON)', `<textarea id="ce_tables" class="mono" rows="9" placeholder='${h(SQL_EXAMPLE)}'>${h(d.tablesJson || '')}</textarea>`, 'An object: each key is a table name, each value a list of rows. Every row needs the same columns.')}
      ${field('Reference query (the correct answer, SELECT only)', `<textarea id="ce_ref" class="mono" rows="3">${h(d.referenceQuery || '')}</textarea>`)}
      <div class="two">${field('How strictly to compare', `<select id="ce_match" class="select2 full"><option value="contains" ${d.match !== 'exact' ? 'selected' : ''}>Result must contain the expected evidence</option><option value="exact" ${d.match === 'exact' ? 'selected' : ''}>Result must match exactly</option></select>`)}
        ${field('Most rows a learner’s result may have', `<input id="ce_maxrows" type="number" min="1" max="200" value="${d.maxRows || ''}" placeholder="auto">`, 'Prevents learners from dumping a whole table.')}</div>
      <div class="td-tools"><button type="button" class="btn2 ghost" id="ce_run">Run reference query</button></div>
      <div id="ce_result" class="td-result"></div>
      <div class="two">${field('Final answer (optional): name', `<input id="ce_cname" type="text" value="${h(d.culpritName || '')}" placeholder="e.g. Ana Cruz">`, 'If set, learners also file this answer after the evidence step.')}${field('Accepted alternative (optional)', `<input id="ce_cuser" type="text" value="${h(d.culpritUsername || '')}">`)}</div>
      ${field('Table relationship text (optional)', `<input id="ce_rel" type="text" value="${h(d.relation || '')}" placeholder="orders.customer_id = customers.id">`)}`
    : `
      <div class="two">${field('File name', `<input id="ce_file" type="text" value="${h(d.file || 'Main.java')}">`)}<span></span></div>
      ${field('Java source code', `<textarea id="ce_code" class="mono" rows="12" spellcheck="false">${h((d.code || []).join('\n'))}</textarea>`, 'Paste the program that contains the defect(s). Line numbers start at 1.')}
      ${field('Console output (one line per row)', `<textarea id="ce_console" class="mono" rows="4">${h((d.console || []).join('\n'))}</textarea>`, 'Show the symptoms: the error message or wrong output.')}
      <h5 class="form-h">Defects</h5><div id="ce_defects">${(d.bugs && d.bugs.length ? d.bugs : [{}]).map(defectRowHTML).join('')}</div>
      <div class="td-tools"><button type="button" class="btn2 ghost" id="ce_adddef">+ Add another defect</button></div>`}
    <div class="feedback" id="ce_err" role="alert"></div></div>`;
  openModal({ title:(existing ? 'Edit ' : 'New ') + (isSql ? 'SQL' : 'Java') + ' case', wide:true, persistent:true, body,
    onOpen: bg => {
      if (isSql) bg.querySelector('#ce_run').addEventListener('click', () => runRefPreview(bg));
      else {
        bg.querySelector('#ce_adddef').addEventListener('click', () => { const box = bg.querySelector('#ce_defects'); box.insertAdjacentHTML('beforeend', defectRowHTML({}, box.children.length)); });
        bg.querySelector('#ce_defects').addEventListener('click', e => { if (e.target.dataset.rm !== undefined && bg.querySelectorAll('.defect').length > 1) e.target.closest('.defect').remove(); });
      }
    },
    actions:[
      { label:'Cancel', cls:'ghost' },
      { label:'Preview (no points)', cls:'ghost', keepOpen:true, onClick:(btn, bg) => { const r = readCaseForm(track, bg, existing); if (r.error) { showFormError(bg.querySelector('#ce_err'), r.error); return; } previewDocObject(r.doc); } },
      { label:'Save draft', cls:'ghost', keepOpen:true, onClick:(btn, bg) => saveCaseFromForm(track, bg, existing, false, btn) },
      { label:'Save & submit for review', cls:'solid', keepOpen:true, onClick:(btn, bg) => saveCaseFromForm(track, bg, existing, true, btn) }
    ] });
}
function defectRowHTML(b) {
  b = b || {};
  return `<div class="defect"><div class="defect-top"><b>Defect</b><button type="button" class="btn2 ghost danger-t" data-rm>Remove</button></div>
    <div class="two"><label class="field"><span>Line number</span><input class="d_line" type="number" min="1" value="${b.line || ''}"></label>
      <label class="field"><span>Kind of error</span><select class="d_diag select2 full">${Object.keys(DIAG).map(k => `<option value="${k}" ${b.diag === k ? 'selected' : ''}>${h(DIAG[k])}</option>`).join('')}</select></label></div>
    <label class="field"><span>Accepted corrected lines (one per line)</span><textarea class="d_accept mono" rows="2" placeholder="if (input.equals(STORED_PASSWORD)) {">${h((b.accept || []).join('\n'))}</textarea><small>Spaces and capitalisation are ignored. A learner’s fix is accepted if it contains any of these.</small></label>
    <label class="field"><span>Why was it wrong? (shown after the fix)</span><input class="d_explain" type="text" value="${h(b.explain || '')}"></label>
    <label class="field"><span>Nudge for wrong answers (guidance, never the answer)</span><input class="d_nudge" type="text" value="${h(b.nudge || '')}"></label></div>`;
}
async function runRefPreview(bg) {
  const out = bg.querySelector('#ce_result');
  try {
    const tables = parseTablesJson(bg.querySelector('#ce_tables').value);
    const rows = runReferenceQuery(tables, bg.querySelector('#ce_ref').value);
    if (!rows.length) throw new Error('The reference query returned 0 rows. A case needs evidence to find.');
    bg.dataset.expect = JSON.stringify(rows);
    out.innerHTML = `<div class="feedback show good">Reference query works: ${rows.length} row${rows.length === 1 ? '' : 's'} of expected evidence.</div>
      <div class="td-table-wrap"><table class="td-table compact"><tbody>${rows.slice(0, 10).map(r => `<tr>${r.map(v => `<td>${h(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const mr = bg.querySelector('#ce_maxrows'); if (!mr.value) mr.value = Math.max(rows.length, 1);
  } catch (err) { delete bg.dataset.expect; out.innerHTML = `<div class="feedback show bad">${h(err.message)}</div>`; }
}
function readCaseForm(track, bg, existing) {
  const v = id => bg.querySelector('#' + id).value;
  const title = v('ce_title').trim(), desc = v('ce_desc').trim();
  if (!title) return { error:'Give the case a title.' };
  if (!desc) return { error:'Add a short description.' };
  const objectives = linesOf(v('ce_obj'));
  if (!objectives.length) return { error:'Add at least one objective.' };
  const id = existing ? Number(existing.id) : nextCaseId(track);
  const doc = { id:String(id), track, title, desc, briefing:v('ce_brief').trim(), difficulty:v('ce_diff'), minutes:Math.max(5, Math.min(120, parseInt(v('ce_min'), 10) || 20)),
    concepts:v('ce_concept') ? [v('ce_concept')] : [], instructions:linesOf(v('ce_instr')), objectives, hints:linesOf(v('ce_hints')).slice(0, 3), assist:v('ce_assist').trim(),
    metaLine:track === 'sql' ? 'SQL · CUSTOM' : 'JAVA · CUSTOM', enabled:existing ? existing.enabled !== false : true, builtIn:false };
  if (track === 'sql') {
    let tables; try { tables = parseTablesJson(v('ce_tables')); } catch (e) { return { error:e.message }; }
    doc.tablesJson = JSON.stringify(tables); doc.referenceQuery = v('ce_ref').trim();
    const expect = bg.dataset.expect || (existing && existing.expectJson && existing.referenceQuery === doc.referenceQuery && existing.tablesJson === doc.tablesJson ? existing.expectJson : '');
    if (!expect) return { error:'Click “Run reference query” so the expected evidence can be calculated and checked.' };
    doc.expectJson = expect; doc.match = v('ce_match'); doc.maxRows = parseInt(v('ce_maxrows'), 10) || 0;
    doc.relation = v('ce_rel').trim(); doc.culpritName = v('ce_cname').trim(); doc.culpritUsername = v('ce_cuser').trim() || doc.culpritName;
  } else {
    doc.file = v('ce_file').trim() || 'Main.java'; doc.code = v('ce_code').replace(/\s+$/, '').split('\n'); doc.console = linesOf(v('ce_console')); doc.refs = [];
    doc.bugs = [...bg.querySelectorAll('.defect')].map(el => ({ line:parseInt(el.querySelector('.d_line').value, 10) || 0, diag:el.querySelector('.d_diag').value,
      accept:linesOf(el.querySelector('.d_accept').value), explain:el.querySelector('.d_explain').value.trim(), nudge:el.querySelector('.d_nudge').value.trim() }));
  }
  return { doc };
}
async function saveCaseFromForm(track, bg, existing, submit, btn) {
  const errEl = bg.querySelector('#ce_err'); errEl.className = 'feedback';
  const r = readCaseForm(track, bg, existing);
  if (r.error) { showFormError(errEl, r.error); return; }
  const v = validateCaseDoc(r.doc);
  if (submit && !v.ok) { errEl.innerHTML = '<b>This case is not ready to submit:</b>' + validationHTML(v); errEl.className = 'feedback show bad'; return; }
  await withBusy(btn, 'Saving…', async () => {
    try {
      const payload = Object.assign({}, r.doc, { status:submit ? 'pending' : 'draft', feedback:'' });
      if (submit) payload.submittedAt = Date.now();
      await CQAuth.saveCase(r.doc.id, payload, !existing);
      closeModal(true); toast(submit ? 'Submitted for review.' : 'Draft saved.', 'good');
      TD.tab = 'modules'; await teacherLoad(true);
    } catch (e) { showFormError(errEl, staffError(e)); }
  });
}

/* ------------------------------- automatic validation of a case ------------------------------- */
function validateCaseDoc(d) {
  const items = [], add = (ok, text) => items.push({ ok, text });
  add(!!(d.title && d.title.trim()), 'Has a title');
  add(['Easy', 'Medium', 'Hard'].includes(d.difficulty), 'Has a difficulty level');
  add((d.objectives || []).length >= 1, 'Has at least one objective');
  add((d.hints || []).length <= 3, 'Has no more than 3 hints');
  if (d.track === 'sql') {
    let tables = null, expect = null;
    try { tables = parseTablesJson(d.tablesJson); add(true, 'Tables are valid (' + Object.keys(tables).join(', ') + ')'); } catch (e) { add(false, e.message); }
    try { expect = JSON.parse(d.expectJson || '[]'); add(Array.isArray(expect) && expect.length > 0, 'Has expected evidence (' + (expect ? expect.length : 0) + ' row(s))'); } catch (e) { add(false, 'Expected evidence is missing'); }
    if (tables && expect && expect.length) {
      try {
        const rows = runReferenceQuery(tables, d.referenceQuery);
        const verdict = checkEvidence(rows.map(r => Object.fromEntries(r.map((x, i) => ['c' + i, x]))), { expect, match:d.match, maxRows:d.maxRows || 0 });
        add(verdict.ok, verdict.ok ? 'The reference query passes the answer checker' : 'The reference query FAILS the answer checker: ' + verdict.message);
      } catch (e) { add(false, 'The reference query could not be run: ' + e.message); }
    }
  } else {
    const code = d.code || [];
    add(code.length >= 3, 'Has Java source code');
    add((d.bugs || []).length >= 1, 'Has at least one defect');
    (d.bugs || []).forEach((b, i) => {
      const n = 'Defect ' + (i + 1);
      add(b.line >= 1 && b.line <= code.length, n + ': line ' + b.line + ' exists in the source');
      add(!!DIAG[b.diag], n + ': has a kind of error');
      add((b.accept || []).length >= 1, n + ': has at least one accepted corrected line');
      const original = normFix(code[b.line - 1] || '');
      add(original && !(b.accept || []).map(normFix).some(a => a && a === original), n + ': the original buggy line is not accepted as a fix');
    });
  }
  return { ok:items.every(i => i.ok), items };
}
const validationHTML = v => `<ul class="vlist">${v.items.map(i => `<li class="${i.ok ? 'ok' : 'no'}"><b>${i.ok ? '✓' : '✗'}</b> ${h(i.text)}</li>`).join('')}</ul>`;

/* ------------------------------- previews (play without scoring) ------------------------------- */
function previewDocObject(doc) {
  let c; try { c = buildCustomCase(doc); } catch (e) { toast('This case cannot be previewed yet: ' + e.message, 'bad'); return; }
  c.preview = true;
  const reg = doc.track === 'sql' ? sqlCases : bugCases;
  reg[c.id] = c; customIds.add(c.id);
  closeModal(true);
  doc.track === 'sql' ? openSqlCase(c.id) : openBugCase(c.id);
}
function previewDoc(id) { const d = (TD.cases || []).find(x => Number(x.id) === id && !x.builtIn); if (d) previewDocObject(d); }

/* ------------------------------- Review (question validation) ------------------------------- */
function reviewHTML() {
  const list = pendingForMe().sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0));
  return `<div class="td-bar"><h3>Questions waiting for review <span class="mono">${list.length}</span></h3></div>
    <p class="td-note">Learners can only see a case after it is approved. Check the story, the difficulty, and that the answer checker accepts the right answer, then approve or reject with feedback. You cannot approve your own case${isAdmin() ? ' (administrators can)' : ''}.</p>
    ${list.length ? `<div class="td-table-wrap"><table class="td-table"><thead><tr><th>Case</th><th>Track</th><th>Level</th><th>Author</th><th>Submitted</th><th></th></tr></thead><tbody>
      ${list.map(d => { const mine = d.createdBy === myUid();
        return `<tr><td><b>#${h(d.id)} ${h(d.title)}</b></td><td>${d.track === 'sql' ? 'SQL' : 'Java'}</td><td>${h(d.difficulty)}</td><td>${h(d.createdByName || 'Unknown')}${mine ? ' <em class="you">YOU</em>' : ''}</td><td>${fmtDate(d.submittedAt)}</td>
          <td class="td-actions"><button class="btn2 solid" onclick="openReview(${Number(d.id)})">${mine && !isAdmin() ? 'View' : 'Review'}</button></td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="lb-state small">Nothing is waiting for review.</div>'}`;
}
function openReview(id) {
  const d = (TD.cases || []).find(x => Number(x.id) === id && !x.builtIn); if (!d) return;
  const v = validateCaseDoc(d), mine = d.createdBy === myUid();
  const canReview = d.status === 'pending' && (!mine || isAdmin());
  const pre = txt => `<pre class="mono td-pre">${h(txt)}</pre>`;
  const list = a => `<ol>${(a || []).map(x => `<li>${h(x)}</li>`).join('')}</ol>`;
  let content = '';
  if (d.track === 'sql') {
    let expect = []; try { expect = JSON.parse(d.expectJson || '[]'); } catch (e) {}
    content = `<h5>Tables</h5>${pre(d.tablesJson ? JSON.stringify(JSON.parse(d.tablesJson), null, 1) : '')}<h5>Reference query</h5>${pre(d.referenceQuery)}
      <h5>Expected evidence (${h(d.match === 'exact' ? 'exact match' : 'must contain, at most ' + (d.maxRows || 'any number of') + ' rows')})</h5>${pre(expect.map(r => r.join(' | ')).join('\n'))}
      ${d.culpritName ? `<h5>Final answer</h5><p>${h(d.culpritName)}</p>` : ''}`;
  } else {
    content = `<h5>Source (${h(d.file)})</h5>${pre((d.code || []).map((l, i) => String(i + 1).padStart(2, ' ') + '  ' + l).join('\n'))}<h5>Console</h5>${pre((d.console || []).join('\n'))}
      <h5>Defects</h5>${(d.bugs || []).map((b, i) => `<div class="defect-view"><b>Defect ${i + 1}: line ${b.line} · ${h(DIAG[b.diag] || b.diag)}</b><p>Accepted fixes:</p>${list(b.accept)}<p>${h(b.explain)}</p></div>`).join('')}`;
  }
  openModal({ title:'Review · #' + d.id + ' ' + d.title, wide:true, persistent:true, body:`<div class="td-detail">
      <div class="cf-chips"><span class="badge ${TIERS[d.difficulty].badge}">${h(d.difficulty)}</span><span class="badge ${d.track === 'sql' ? 'badge-green' : 'badge-blue'}">${d.track === 'sql' ? 'SQL' : 'JAVA'}</span><span class="status-pill s-${d.status}">${STATUS_LABEL[d.status]}</span><span class="cf-chip mono">by ${h(d.createdByName || '?')}</span></div>
      <h5>Description</h5><p>${h(d.desc)}</p><h5>Story and problem</h5><p>${h(d.briefing)}</p>
      <h5>Objectives</h5>${list(d.objectives)}${(d.instructions || []).length ? `<h5>Instructions</h5>${list(d.instructions)}` : ''}${(d.hints || []).length ? `<h5>Hints</h5>${list(d.hints)}` : ''}
      ${content}
      <h5>Automatic validation</h5>${validationHTML(v)}
      ${d.feedback ? `<h5>Previous feedback</h5><p class="td-note">${h(d.feedback)}</p>` : ''}
      ${canReview ? `<label class="field"><span>Feedback for the author <em>(required when rejecting)</em></span><textarea id="rv_fb" rows="3" placeholder="What is good? What must change?"></textarea></label>` : (mine && d.status === 'pending' ? '<p class="td-note">You wrote this case, so another teacher or an administrator must review it.</p>' : '')}
      <div class="feedback" id="rv_err" role="alert"></div></div>`,
    actions:[{ label:'Close', cls:'ghost' }, { label:'Preview (no points)', cls:'ghost', keepOpen:true, onClick:() => previewDocObject(d) },
      ...(canReview ? [
        { label:'Reject', cls:'danger', keepOpen:true, onClick:(btn, bg) => decideReview(d, 'rejected', bg, btn) },
        { label:'Approve', cls:'solid', keepOpen:true, onClick:(btn, bg) => decideReview(d, 'approved', bg, btn, v) }] : [])] });
}
async function decideReview(d, status, bg, btn, v) {
  const err = bg.querySelector('#rv_err'), fb = bg.querySelector('#rv_fb').value.trim();
  err.className = 'feedback';
  if (status === 'rejected' && !fb) { showFormError(err, 'Please write feedback so the author knows what to change.'); return; }
  if (status === 'approved' && v && !v.ok) { showFormError(err, 'This case fails automatic validation, so it cannot be approved. Reject it with feedback instead.'); return; }
  const ok = await confirmDialog({ title: status === 'approved' ? 'Approve this case?' : 'Reject this case?', danger: status === 'rejected',
    message: status === 'approved' ? `<b>${h(d.title)}</b> will become visible to learners.` : `<b>${h(d.title)}</b> will be returned to its author with your feedback.`, confirmText: status === 'approved' ? 'Approve' : 'Reject' });
  if (!ok) return;
  await withBusy(btn, 'Saving…', async () => {
    try { await CQAuth.reviewCase(d.id, status, fb); closeModal(true); toast('Case ' + status + '.', 'good'); await teacherLoad(true); loadRemoteContent(); }
    catch (e) { showFormError(err, staffError(e)); }
  });
}
