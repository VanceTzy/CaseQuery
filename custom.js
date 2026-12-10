/* =====================================================================
   CaseQuery — TEACHER-MANAGED CONTENT (runtime)

   Firestore collection `cases/{id}` holds two kinds of documents:
   • builtIn:true  — a metadata overlay for a case that ships in the code (title, text, difficulty, enabled).
                     Gameplay data (tables, Java source, answer checks) stays in the code.
   • builtIn:false — a case written by a teacher. Playable by learners only when status === 'approved' and enabled !== false.

   Lifecycle of a teacher-written case: draft -> pending -> approved | rejected (with feedback).
   Everything stored is plain data (no functions), so it fits Firestore.
   ===================================================================== */

const customIds = new Set();
const OVERLAY_FIELDS = ['title', 'desc', 'briefing', 'instructions', 'objectives', 'hints', 'difficulty'];

const normFix = t => String(t || '').replace(/\s+/g, '').toLowerCase();
function inferType(v) { return typeof v === 'number' ? (Number.isInteger(v) ? 'INT' : 'DECIMAL') : 'VARCHAR'; }
function schemaFromTables(tables) {
  return Object.keys(tables).map(name => ({ name, cols: Object.keys(tables[name][0] || {}).map(k => [k, inferType(tables[name][0][k])]) }));
}
function diagOptionsFor(bugs) {
  const keys = []; bugs.forEach(b => { if (!keys.includes(b.diag)) keys.push(b.diag); });
  ['syntax', 'npe', 'aioobe', 'loop'].forEach(k => { if (keys.length < 4 && !keys.includes(k)) keys.push(k); });
  return keys.sort();
}

function buildCustomCase(d) {
  const diff = ['Easy', 'Medium', 'Hard'].includes(d.difficulty) ? d.difficulty : 'Easy';
  const c = {
    id:Number(d.id), num:'#' + d.id, title:d.title || 'Untitled case', difficulty:diff, xp:SCORING.base[diff],
    desc:d.desc || '', briefing:d.briefing || d.desc || '', objectives:d.objectives || [], hints:(d.hints || []).slice(0, 3),
    instructions:d.instructions || [], assist:d.assist || '', concepts:d.concepts || [], minutes:d.minutes || 20,
    metaLine:d.metaLine || (d.track === 'sql' ? 'SQL · CUSTOM' : 'JAVA · CUSTOM'), custom:true, status:d.status, track:d.track
  };
  if (d.track === 'sql') {
    const tables = JSON.parse(d.tablesJson || '{}');
    c.tables = tables; c.schema = schemaFromTables(tables); c.relation = d.relation || '';
    c.evidence = { expect:JSON.parse(d.expectJson || '[]'), match:d.match === 'exact' ? 'exact' : 'contains', maxRows:d.maxRows || 0 };
    if (d.culpritName) {
      c.culprit = { name:d.culpritName, username:d.culpritUsername || d.culpritName };
      c.submit = { title:'FILE YOUR ANSWER', intro:'Type your answer exactly as the evidence shows it.', placeholder:'Your answer' };
    }
  } else {
    c.file = d.file || 'Main.java'; c.code = d.code || []; c.console = d.console || [];
    c.bugs = (d.bugs || []).map(b => {
      const accept = (b.accept || []).map(normFix).filter(Boolean);
      return { line:Number(b.line), at:(c.code[Number(b.line) - 1] || '').trim(), diag:b.diag, explain:b.explain || '', nudge:b.nudge || '',
               check:t => accept.length > 0 && accept.some(a => normFix(t).includes(a)) };
    });
    c.diagKeys = diagOptionsFor(c.bugs); c.refs = d.refs || [];
  }
  return c;
}

function applyRemoteCases(docs) {
  customIds.forEach(id => { delete sqlCases[id]; delete bugCases[id]; });
  customIds.clear();
  (docs || []).forEach(d => {
    try {
      if (d.builtIn) {
        const c = sqlCases[d.id] || bugCases[d.id]; if (!c) return;
        OVERLAY_FIELDS.forEach(f => { if (d[f] != null && d[f] !== '' && !(Array.isArray(d[f]) && !d[f].length)) c[f] = d[f]; });
        if (SCORING.base[c.difficulty]) c.xp = SCORING.base[c.difficulty];
        c.disabled = d.enabled === false;
        if (d.instructions && d.instructions.length) { CASE_INFO[c.id] = Object.assign({}, CASE_INFO[c.id], { steps:d.instructions }); }
      } else if (d.status === 'approved' && d.enabled !== false) {
        const c = buildCustomCase(d);
        (d.track === 'sql' ? sqlCases : bugCases)[c.id] = c; customIds.add(c.id);
        CASE_INFO[c.id] = { concepts:c.concepts, minutes:c.minutes, meta:c.metaLine, steps:c.instructions, clues:[], assist:c.assist };
      }
    } catch (err) { console.warn('CaseQuery: skipped invalid case document', d && d.id, err); }
  });
}

let remoteContentToken = 0;
async function loadRemoteContent() {
  if (!window.CQAuth || !CQAuth.configured || !CQAuth.listCases) return;
  const my = ++remoteContentToken;
  try {
    const docs = await CQAuth.listCases('public');
    if (my !== remoteContentToken) return;
    applyRemoteCases(docs);
    if (typeof registerContent === 'function') registerContent();
    refreshChrome(currentScreen());
  } catch (err) { console.warn('CaseQuery: could not load teacher content (built-in cases are still available)', err); }
}

function parseTablesJson(text) {
  let t; try { t = JSON.parse(text); } catch (e) { throw new Error('Tables are not valid JSON: ' + e.message); }
  if (!t || typeof t !== 'object' || Array.isArray(t) || !Object.keys(t).length) throw new Error('Tables must be an object such as {"suspects":[{"id":1,"name":"Ana"}]}.');
  Object.keys(t).forEach(n => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) throw new Error('Table name “' + n + '” must use letters, digits and underscores only.');
    if (!Array.isArray(t[n]) || !t[n].length || t[n].some(r => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error('Table “' + n + '” must be a non-empty list of row objects.');
    const keys = Object.keys(t[n][0]).join('|');
    if (t[n].some(r => Object.keys(r).join('|') !== keys)) throw new Error('Every row in “' + n + '” must have the same columns.');
  });
  return t;
}
/* Run a reference query against teacher-supplied tables (SELECT only) using the same engine learners use. */
function runReferenceQuery(tables, query) {
  if (typeof alasql === 'undefined') throw new Error('The SQL engine did not load. Check your internet connection and reload.');
  const q = String(query || '').trim().replace(/;\s*$/, '');
  if (!/^select\b/i.test(q) || q.includes(';')) throw new Error('The reference query must be a single SELECT statement.');
  const saved = {}; Object.keys(alasql.tables).forEach(k => { saved[k] = alasql.tables[k]; });
  try {
    Object.keys(alasql.tables).forEach(k => { delete alasql.tables[k]; });
    Object.keys(tables).forEach(n => { alasql.tables[n] = { data:JSON.parse(JSON.stringify(tables[n])) }; });
    const rows = alasql(q);
    if (!Array.isArray(rows)) throw new Error('The query did not return rows.');
    return rows.map(r => Object.values(r));
  } finally {
    Object.keys(alasql.tables).forEach(k => { delete alasql.tables[k]; });
    Object.keys(saved).forEach(k => { alasql.tables[k] = saved[k]; });
  }
}

/* Preview copies (teachers testing a case without scoring) are removed as soon as the user leaves the case. */
function clearPreviews() {
  [sqlCases, bugCases].forEach(reg => Object.keys(reg).forEach(id => {
    const c = reg[id];
    if (c && c.preview) { if (c._restore) reg[id] = c._restore; else { delete reg[id]; customIds.delete(Number(id)); } }
  }));
}
