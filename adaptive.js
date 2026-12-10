/* =====================================================================
   CaseQuery — ADAPTIVE GAMIFICATION
   Predefined rules over the learner's real results. No AI service, no external API.

   1. Strong run   : last 2 solved cases scored >= 80% of base points  -> recommend a harder case
   2. Struggling   : last solved case scored < 55%                     -> recommend an easier case + tutorial
   3. Extra help   : 2 wrong submissions in a case -> offer the related tutorial
                     3 wrong submissions in a case -> unlock a free "Detective's Assist" hint
   4. Weak concept : >= 3 wrong answers on one concept and more than twice as many wrong answers as solves
                     -> recommend reviewing that tutorial
   5. Fast track   : Hard tier opens early after 2 Easy cases at >= 90% average
   Badges are derived from progress (never stored), so they can't be duplicated or faked locally.
   ===================================================================== */

const ADAPT = { strongRatio:0.8, weakRatio:0.55, nudgeAfterWrong:2, assistAfterWrong:3, weakWrong:3, fastTrackRatio:0.9, fastTrackSolved:2 };

let learnerStats = { cases:{}, concepts:{} };
const statsKey = () => 'cq_stats_' + (typeof currentUser !== 'undefined' && currentUser ? currentUser.uid : 'guest');
function mergeStats(a, b) {
  const out = { cases:{}, concepts:{} };
  [a, b].forEach(s => {
    Object.keys((s && s.cases) || {}).forEach(id => {
      const o = out.cases[id] = out.cases[id] || { wrong:0, hints:0 }, x = s.cases[id];
      o.wrong = Math.max(o.wrong, x.wrong || 0); o.hints = Math.max(o.hints, x.hints || 0);
    });
    Object.keys((s && s.concepts) || {}).forEach(k => {
      const o = out.concepts[k] = out.concepts[k] || { wrong:0, hints:0, solved:0 }, x = s.concepts[k];
      o.wrong = Math.max(o.wrong, x.wrong || 0); o.hints = Math.max(o.hints, x.hints || 0); o.solved = Math.max(o.solved, x.solved || 0);
    });
  });
  return out;
}
function loadStatsLocal() { try { return JSON.parse(localStorage.getItem(statsKey()) || '{}') || {}; } catch (e) { return {}; } }
function saveStatsLocal() { try { localStorage.setItem(statsKey(), JSON.stringify(learnerStats)); } catch (e) {} }
function bumpStat(c, concept, field) {
  const cs = learnerStats.cases[c.id] = learnerStats.cases[c.id] || { wrong:0, hints:0 };
  cs[field]++;
  if (concept) {
    const k = learnerStats.concepts[concept] = learnerStats.concepts[concept] || { wrong:0, hints:0, solved:0 };
    k[field]++;
  }
  saveStatsLocal();
}
const conceptsOf = c => (c && (c.concepts || (CASE_INFO[c.id] && CASE_INFO[c.id].concepts))) || [];
function recordMistake(c, concept) { bumpStat(c, concept || conceptsOf(c)[0], 'wrong'); }
function recordHintUse(c) { bumpStat(c, conceptsOf(c)[0], 'hints'); }
function recordSolve(c) {
  conceptsOf(c).forEach(k => { const o = learnerStats.concepts[k] = learnerStats.concepts[k] || { wrong:0, hints:0, solved:0 }; o.solved++; });
  saveStatsLocal();
}
const tutorialTitle = k => (TUTORIALS[k] ? TUTORIALS[k].title.split(':')[0] : k);

function weakConcepts() {
  return Object.keys(learnerStats.concepts).map(k => Object.assign({ key:k }, learnerStats.concepts[k]))
    .filter(x => TUTORIALS[x.key] && x.wrong >= ADAPT.weakWrong && x.wrong > x.solved * 2)
    .sort((a, b) => b.wrong - a.wrong);
}

const baseFor = c => (SCORING.base[c.difficulty] || c.xp || 100);
const maxFor = c => baseFor(c) + Math.round(baseFor(c) * SCORING.flawlessBonus);
function solvedResults() {
  return Object.keys(progress).map(id => {
    const p = progress[id], c = caseById(id);
    return (p && p.completed && c) ? { id:Number(id), c, p, ratio:(p.earned || 0) / baseFor(c), at:p.at || 0 } : null;
  }).filter(Boolean);
}
const isSolved = id => !!(progress[id] && progress[id].completed);
function recentResults(n) { return solvedResults().sort((a, b) => b.at - a.at).slice(0, n); }
function trend() {
  const r = recentResults(2);
  if (r.length >= 2 && r.every(x => x.ratio >= ADAPT.strongRatio)) return 'strong';
  if (r.length >= 1 && r[0].ratio < ADAPT.weakRatio) return 'weak';
  return 'steady';
}

const DIFF_ORDER = ['Easy', 'Medium', 'Hard'];
function solvedInTier(kind, diff) {
  return trackCases(kind).filter(c => !c.soon && c.difficulty === diff && isSolved(c.id)).length;
}
function tierUnlock(kind, diff) {
  if (diff === 'Easy') return { open:true };
  if (diff === 'Medium') return solvedInTier(kind, 'Easy') >= 1 ? { open:true } : { open:false, need:'Solve an Easy case first' };
  if (solvedInTier(kind, 'Medium') >= 1) return { open:true };
  const easy = trackCases(kind).filter(c => !c.soon && c.difficulty === 'Easy' && isSolved(c.id));
  const avg = easy.length ? easy.reduce((s, c) => s + (progress[c.id].earned || 0) / baseFor(c), 0) / easy.length : 0;
  if (easy.length >= ADAPT.fastTrackSolved && avg >= ADAPT.fastTrackRatio) return { open:true, fast:true };
  return { open:false, need:'Solve a Medium case first' };
}

function playableCandidates() {
  const out = [];
  ['sql', 'bug'].forEach(kind => trackCases(kind).forEach(c => {
    if (c.soon || c.disabled) return;
    if (caseState(c).key === 'available') out.push(c);
  }));
  return out;
}
function adaptiveAdvice() {
  const out = [];
  weakConcepts().slice(0, 2).forEach(w => out.push({ type:'review', icon:'book',
    text:`You have missed ${w.wrong} answers on “${tutorialTitle(w.key)}”. A quick review will help.`, action:`openTutorial('${w.key}')`, cta:'Review tutorial' }));
  const cands = playableCandidates();
  const t = trend(), last = recentResults(1)[0];
  const rank = c => DIFF_ORDER.indexOf(c.difficulty);
  let pick = null, text = '';
  if (cands.length) {
    const sorted = cands.slice().sort((a, b) => rank(a) - rank(b));
    if (t === 'strong') { pick = sorted[sorted.length - 1]; text = `Two strong results in a row. Ready for a bigger challenge? Try “${pick.title}” (${pick.difficulty}).`; }
    else if (t === 'weak') { pick = sorted[0]; text = `That last case was tough. Take it steady with “${pick.title}” (${pick.difficulty}), or review the tutorial first.`; }
    else { pick = last ? (sorted.find(c => rank(c) >= rank(last.c)) || sorted[0]) : sorted[0]; text = `Next up: “${pick.title}” (${pick.difficulty}).`; }
    out.push({ type:'next', icon:'folder', text, action:`startCase('${pick.kind}', ${pick.id})`, cta:'Open case file', trend:t });
  } else if (solvedResults().length) {
    out.push({ type:'done', icon:'check', text:'You have closed every available case. Replay one to improve your grade and points.', action:"go('dashboard')", cta:'Browse cases' });
  }
  return out;
}

const BADGES = [
  { id:'first',   name:'First File Closed',  desc:'Close your first case.',                    test:x => x.solved.length >= 1 },
  { id:'clean',   name:'Clean Sweep',        desc:'Solve a case with no hints and no wrong submissions.', test:x => x.solved.some(r => r.p.hints === 0 && r.p.wrong === 0) },
  { id:'nohint',  name:'Own Instincts',      desc:'Solve three cases without any hints.',       test:x => x.solved.filter(r => r.p.hints === 0).length >= 3 },
  { id:'sql',     name:'Query Detective',    desc:'Close two SQL Detective cases.',             test:x => x.solved.filter(r => r.c.kind === 'sql').length >= 2 },
  { id:'bug',     name:'Bug Hunter',         desc:'Close two Bug Hunter cases.',                test:x => x.solved.filter(r => r.c.kind === 'bug').length >= 2 },
  { id:'hard',    name:'Hard-Boiled',        desc:'Close a Hard case.',                         test:x => x.solved.some(r => r.c.difficulty === 'Hard') },
  { id:'streak',  name:'On a Roll',          desc:'Score 80% or more on three cases in a row.', test:x => { let run = 0; return x.byTime.some(r => (run = r.ratio >= ADAPT.strongRatio ? run + 1 : 0) >= 3); } },
  { id:'comeback',name:'Never Give Up',      desc:'Solve a case after three or more wrong submissions.', test:x => x.solved.some(r => (r.p.wrong || 0) >= 3) },
  { id:'sqlall',  name:'Oracle Path',        desc:'Close every available SQL case.',            test:x => allSolved('sql') },
  { id:'bugall',  name:'Nova Grid Secured',  desc:'Close every available Bug Hunter case.',     test:x => allSolved('bug') },
  { id:'p500',    name:'Rising Analyst',     desc:'Earn 500 points.',                           test:x => x.points >= 500 },
  { id:'p1000',   name:'Senior Analyst',     desc:'Earn 1,000 points.',                         test:x => x.points >= 1000 }
];
function allSolved(kind) {
  const list = trackCases(kind).filter(c => !c.soon && !c.disabled);
  return list.length > 0 && list.every(c => isSolved(c.id));
}
function badgeContext() {
  const solved = solvedResults();
  return { solved, byTime:solved.slice().sort((a, b) => a.at - b.at), points:totalEarned() };
}
function earnedBadges() {
  const ctx = badgeContext();
  return BADGES.filter(b => { try { return b.test(ctx); } catch (e) { return false; } }).map(b => b.id);
}

function conceptMastery() {
  const all = [...trackCases('sql'), ...trackCases('bug')].filter(c => !c.soon && !c.disabled);
  const keys = {};
  all.forEach(c => conceptsOf(c).forEach(k => { (keys[k] = keys[k] || []).push(c); }));
  return Object.keys(keys).filter(k => TUTORIALS[k]).map(k => {
    const list = keys[k], done = list.filter(c => isSolved(c.id));
    const ratio = done.length ? done.reduce((s, c) => s + Math.min(1, (progress[c.id].earned || 0) / baseFor(c)), 0) / list.length : 0;
    const st = learnerStats.concepts[k] || { wrong:0, hints:0, solved:0 };
    return { key:k, title:tutorialTitle(k), track:TUTORIALS[k].track, solved:done.length, total:list.length, pct:Math.round(ratio * 100), wrong:st.wrong };
  }).sort((a, b) => (a.track === b.track ? 0 : a.track === 'sql' ? -1 : 1));
}
