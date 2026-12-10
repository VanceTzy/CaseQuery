/* ================= NAVIGATION ================= */
const screens = ['landing','dashboard','sql','bug','complete','profile','leaderboard','login','register','teacher'];
let activeSql = null, activeBug = null;

// Show a screen without touching browser history
function show(id){
  if(!screens.includes(id)) id='landing';
  // gameplay screens need an active case; fall back to the dashboard otherwise
  if((id==='sql' && !activeSql) || (id==='bug' && !activeBug)) id='dashboard';
  // the Teacher Dashboard is for teachers and administrators only (Firestore rules enforce the same on the server)
  if(id==='teacher' && !isStaff()) id = currentUser ? 'dashboard' : 'login';
  screens.forEach(s=>{
    document.getElementById('screen-'+s).classList.toggle('active', s===id);
  });
  if(id==='sql' || id==='bug') dashTrack = id;   // 'Back to Cases' returns to the track you were playing
  window.scrollTo(0,0);
  refreshChrome(id);
  return id;
}
// Navigate and add a history entry so Chrome's Back/Forward buttons work
function go(id){
  id = show(id);
  if(location.hash !== '#'+id) history.pushState({id}, '', '#'+id);
}
window.addEventListener('popstate', e=>{
  const id = (e.state && e.state.id) || location.hash.slice(1) || 'landing';
  const shown = show(id);
  if(shown !== id) history.replaceState({id:shown}, '', '#'+shown);
});

/* ================= GAME DATA ================= */
const sqlCases = {
  401: {
    id:401, num:'#401', title:'The Vanishing Records', difficulty:'Easy', xp:150,
    desc:"Missing sensitive documents have vanished. Follow the data trail through the Blue Note Lounge database to find the clues.",
    briefing:"Sensitive documents have vanished from the Blue Note Lounge archive database. Query the `documents` table to find which record is now missing, then check `staff` to identify who accessed it last.",
    schema:[
      {name:'documents', cols:[['doc_id','INT'],['title','VARCHAR'],['status','VARCHAR'],['last_accessed_by','VARCHAR'],['last_accessed_time','TIME']]},
      {name:'staff', cols:[['username','VARCHAR'],['real_name','VARCHAR'],['department','VARCHAR']]}
    ],
    tables:{
      documents:[
        {doc_id:1,title:'Quarterly Ledger',status:'active',last_accessed_by:'a.chen',last_accessed_time:'09:14:00'},
        {doc_id:2,title:'Vendor Contracts',status:'active',last_accessed_by:'m.ibarra',last_accessed_time:'11:02:00'},
        {doc_id:3,title:'Client Intake Records',status:'missing',last_accessed_by:'r.voss',last_accessed_time:'23:47:00'},
        {doc_id:4,title:'Payroll Summary',status:'active',last_accessed_by:'t.nguyen',last_accessed_time:'14:30:00'}
      ],
      staff:[
        {username:'a.chen',real_name:'Alex Chen',department:'Finance'},
        {username:'m.ibarra',real_name:'Mara Ibarra',department:'Legal'},
        {username:'r.voss',real_name:'Diego Voss',department:'Archives'},
        {username:'t.nguyen',real_name:'Tam Nguyen',department:'HR'}
      ]
    },
    culprit:{ username:'r.voss', name:'Diego Voss' },
    relation:'documents.last_accessed_by = staff.username',
    objectives:[
      "Retrieve the documents table and find the record marked 'missing'.",
      "Identify who last accessed that record before it vanished.",
      "Cross-reference that username against staff to name the culprit."
    ],
    hints:[
      "Start with: SELECT * FROM documents WHERE status = 'missing'",
      "Note the last_accessed_by value on the missing record — that's your lead.",
      "Cross-reference that username against the staff table to get a real name, then file your accusation."
    ]
  },
  402: {
    id:402, num:'#402', title:'Phantom Login', difficulty:'Medium', xp:250,
    desc:"Unauthorized access detected on a corporate server. Query the authentication logs to identify the phantom intruder.",
    briefing:"Unauthorized access hit a corporate server overnight. Query `system_audit_logs` for logins during off-hours (between 02:00:00 and 04:00:00), then match the IP address against `suspects` to unmask the intruder.",
    schema:[
      {name:'system_audit_logs', cols:[['log_id','INT'],['username','VARCHAR'],['ip_address','VARCHAR'],['login_time','TIME']]},
      {name:'suspects', cols:[['suspect_id','INT'],['name','VARCHAR'],['ip_address','VARCHAR'],['role','VARCHAR']]}
    ],
    tables:{
      system_audit_logs:[
        {log_id:1,username:'j.park',ip_address:'10.0.2.8',login_time:'09:05:00'},
        {log_id:2,username:'shadow_actor',ip_address:'10.0.4.15',login_time:'03:42:05'},
        {log_id:3,username:'d.ferrer',ip_address:'10.0.1.3',login_time:'13:10:00'},
        {log_id:4,username:'shadow_actor',ip_address:'10.0.4.15',login_time:'02:58:41'}
      ],
      suspects:[
        {suspect_id:1,name:'Jin Park',ip_address:'10.0.2.8',role:'Sysadmin'},
        {suspect_id:2,name:'Kara Reyes',ip_address:'10.0.4.15',role:'Contractor'},
        {suspect_id:3,name:'Diane Ferrer',ip_address:'10.0.1.3',role:'Analyst'}
      ]
    },
    culprit:{ username:'k.reyes', name:'Kara Reyes' },
    relation:'system_audit_logs.ip_address = suspects.ip_address',
    objectives:[
      "Query system_audit_logs for logins during off-hours (02:00–04:00).",
      "Note the IP address tied to those suspicious logins.",
      "Match that IP against suspects to unmask the real identity."
    ],
    hints:[
      "Try: SELECT * FROM system_audit_logs WHERE login_time BETWEEN '02:00:00' AND '04:00:00'",
      "Note the ip_address on those off-hours logins.",
      "JOIN or filter suspects WHERE ip_address matches — that identifies the real person behind 'shadow_actor'."
    ]
  }
};

/* ---- Bug Hunter data (Java) ---- */
const J = s => s.replace(/^\n/,'').replace(/\s+$/,'').split('\n');   // template literal -> array of source lines
const sp = t => t.replace(/\s+/g,'');                                // strip all whitespace for lenient matching

const DIAG = {
  ref:      'Objects compared with == (reference equality)',
  syntax:   'Compile error — syntax mistake',
  npe:      'NullPointerException — unchecked null value',
  aioobe:   'ArrayIndexOutOfBoundsException — loop bounds',
  intdiv:   'Integer division — fraction truncated',
  loop:     'Infinite loop — counter moves the wrong way',
  overflow: 'Integer overflow',
  cme:      'ConcurrentModificationException — list changed while iterating',
  race:     'Race condition — unsynchronized shared state',
  leak:     'Resource leak — stream never closed'
};

/* Each case: Java source (code), console output, bugs[] (found via `at` substring), hints, refs.
   Difficulty ramps Easy -> Medium -> Hard; Hard cases hide two defects. */
const bugCases = {
  501: {
    id:501, num:'#501', title:'Access Denied', difficulty:'Easy', xp:150,
    desc:'Login keeps rejecting the correct password. Trace the faulty comparison in the authentication check.',
    file:'AuthCheck.java',
    briefing:"The Nova Grid login service rejects every user — even when they type the right password. The code compiles and runs without crashing, so the defect is a logic error. Read the source, find the faulty line, and patch it.",
    objectives:[
      "Read the console output and note what the program prints versus what it should print.",
      "Find the line that decides whether the password matches.",
      "Diagnose the defect and submit a corrected line of Java."
    ],
    code: J(`
public class AuthCheck {
    private static final String STORED_PASSWORD = new String("n0v4-gr1d");

    public static boolean login(String input) {
        // Compare the typed password with the stored one
        if (input == STORED_PASSWORD) {
            return true;
        }
        return false;
    }

    public static void main(String[] args) {
        String typed = new String("n0v4-gr1d");
        System.out.println(login(typed) ? "ACCESS GRANTED" : "ACCESS DENIED");
    }
}
`),
    console:[
      '$ javac AuthCheck.java',
      '$ java AuthCheck',
      'ACCESS DENIED',
      'FAIL: expected "ACCESS GRANTED" for the correct password'
    ],
    diagKeys:['syntax','ref','npe','aioobe'],
    bugs:[
      { at:'if (input == STORED_PASSWORD)', diag:'ref',
        check:t=>/input\.equals\(STORED_PASSWORD\)|STORED_PASSWORD\.equals\(input\)|Objects\.equals\((input,STORED_PASSWORD|STORED_PASSWORD,input)\)/.test(sp(t)) }
    ],
    hints:[
      "Both strings contain the same text, yet the check fails. In Java, what does == actually compare for objects?",
      "== compares references (are they the same object?). Strings need a content comparison method.",
      "Rewrite line 6 as: if (input.equals(STORED_PASSWORD)) {"
    ],
    refs:[
      ['String equality', 'String a = new String("x");\nString b = new String("x");\na == b        // false: compares references\na.equals(b)   // true:  compares content']
    ]
  },

  502: {
    id:502, num:'#502', title:'Off By One', difficulty:'Easy', xp:200,
    desc:'The log scanner crashes mid-run. Find the loop that reads past the end of the evidence array.',
    file:'LogScanner.java',
    briefing:"The log scanner is supposed to count suspicious entries in the evidence array, but it crashes before printing a result. The stack trace tells you where the program died — not always where the mistake was made.",
    objectives:[
      "Read the stack trace and identify the exception type.",
      "Work out which line sets up the loop that walks the array.",
      "Patch the line so the scanner visits every entry exactly once."
    ],
    code: J(`
public class LogScanner {
    public static void main(String[] args) {
        String[] logs = {"09:14 login ok", "11:02 login ok", "03:42 root access", "23:47 file copy"};
        int suspicious = 0;

        for (int i = 0; i <= logs.length; i++) {
            if (logs[i].contains("root") || logs[i].contains("copy")) {
                suspicious++;
            }
        }
        System.out.println("Suspicious entries: " + suspicious);
    }
}
`),
    console:[
      '$ java LogScanner',
      'Exception in thread "main" java.lang.ArrayIndexOutOfBoundsException: Index 4 out of bounds for length 4',
      '    at LogScanner.main(LogScanner.java:7)'
    ],
    diagKeys:['npe','loop','aioobe','syntax'],
    bugs:[
      { at:'for (int i = 0; i <= logs.length; i++)', diag:'aioobe',
        check:t=>/for\(inti=0;(i<logs\.length|i<=logs\.length-1);(i\+\+|\+\+i)\)/.test(sp(t)) }
    ],
    hints:[
      "The array has 4 entries. Which index values are valid?",
      "Valid indexes run from 0 to length - 1. The trace points at line 7, but the loop header is what lets i reach 4.",
      "Rewrite line 6 as: for (int i = 0; i < logs.length; i++) {"
    ],
    refs:[
      ['Valid array indexes', 'int[] arr = new int[4];   // valid indexes: 0..3\narr.length               // 4\nfor (int i = 0; i < arr.length; i++) { }'],
      ['Reading a stack trace', 'Exception ... at Class.method(File.java:LINE)\n// LINE is where the exception was thrown,\n// not always where the mistake was made.']
    ]
  },

  503: {
    id:503, num:'#503', title:'Silent Null', difficulty:'Medium', xp:300,
    desc:'A session check blows up on unknown tokens. Track down the missing safeguard.',
    file:'SessionManager.java',
    briefing:"The session manager works for known tokens, but crashes the moment someone presents a token that was never issued — exactly what an intruder would do. Find the unsafe assumption in the lookup and harden it.",
    objectives:[
      "Compare the two printed results: one succeeds, one crashes.",
      "Find what the code assumes about the value returned by the map lookup.",
      "Submit a corrected line that handles the missing-token case safely."
    ],
    code: J(`
import java.util.HashMap;
import java.util.Map;

public class SessionManager {
    private final Map<String, String> sessions = new HashMap<>();

    public void open(String token, String user) {
        sessions.put(token, user);
    }

    public boolean isActive(String token) {
        String user = sessions.get(token);
        return !user.isEmpty();
    }

    public static void main(String[] args) {
        SessionManager mgr = new SessionManager();
        mgr.open("tok-91", "r.voss");
        System.out.println(mgr.isActive("tok-91"));
        System.out.println(mgr.isActive("tok-00"));
    }
}
`),
    console:[
      '$ java SessionManager',
      'true',
      'Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.isEmpty()" because "user" is null',
      '    at SessionManager.isActive(SessionManager.java:13)',
      '    at SessionManager.main(SessionManager.java:20)'
    ],
    diagKeys:['race','npe','ref','aioobe'],
    bugs:[
      { at:'return !user.isEmpty();', diag:'npe',
        check:t=>{
          const s=sp(t);
          if(!s.includes('return')) return false;
          if(s.includes('containsKey(')) return true;
          const n=s.search(/user!=null|user==null/);
          const e=s.indexOf('user.isEmpty()');
          return n>=0 && (e<0 || n<e);
        } }
    ],
    hints:[
      "What does Map.get() return when the key does not exist?",
      "It returns null — and calling a method on null throws. Test for null before touching the value.",
      "Rewrite line 13 as: return user != null && !user.isEmpty();"
    ],
    refs:[
      ['Null-safe checks', 'Map.get(key)            // null if the key is absent\nmap.containsKey(key)\nif (s != null && !s.isEmpty()) { }   // null check FIRST']
    ]
  },

  504: {
    id:504, num:'#504', title:'Phantom Counter', difficulty:'Medium', xp:350,
    desc:'Brute-force alerts never fire and a scan loop never ends. Two bugs hide in this tracker.',
    file:'LoginTracker.java',
    briefing:"The login tracker should raise an alert when more than half of recent logins failed, then run three scan passes. It does neither: the ratio looks wrong and the scan never stops. Two separate defects are hiding in this file — patch both.",
    objectives:[
      "Compare the printed failure ratio with the real numbers (3 failures out of 4 logins).",
      "Find the line that computes the ratio and patch it.",
      "Find the loop that never terminates and patch it too."
    ],
    code: J(`
public class LoginTracker {
    public static void main(String[] args) {
        int failed = 3;
        int total = 4;

        double ratio = failed / total;
        System.out.println("Failure ratio: " + ratio);

        if (ratio > 0.5) {
            System.out.println("ALERT: brute-force suspected");
        }

        for (int pass = 0; pass < 3; pass--) {
            System.out.println("Scan pass " + pass);
        }
    }
}
`),
    console:[
      '$ java LoginTracker',
      'Failure ratio: 0.0',
      'Scan pass 0',
      'Scan pass -1',
      'Scan pass -2',
      '... (process never terminates)'
    ],
    diagKeys:['loop','overflow','intdiv','syntax','npe'],
    bugs:[
      { at:'double ratio = failed / total;', diag:'intdiv',
        check:t=>{ const s=sp(t); return s.includes('failed')&&s.includes('total')&&s.includes('/')&&/\(double\)|\(float\)|1\.0|1d|1f/.test(s); } },
      { at:'for (int pass = 0; pass < 3; pass--)', diag:'loop',
        check:t=>/for\(intpass=0;(pass<3|pass<=2);(pass\+\+|\+\+pass|pass\+=1)\)/.test(sp(t)) }
    ],
    hints:[
      "Two defects: one in how the ratio is computed, one in the loop header.",
      "3 / 4 with two ints is integer division. And a loop that counts down toward a limit it is climbing to never ends.",
      "Line 6: double ratio = (double) failed / total;   Line 13: for (int pass = 0; pass < 3; pass++) {"
    ],
    refs:[
      ['Integer vs floating-point division', '3 / 4           // 0    (int / int)\n(double) 3 / 4  // 0.75\n3 / 4.0         // 0.75'],
      ['for-loop anatomy', 'for (init; condition; update) { }\nfor (int i = 0; i < 3; i++)   // counts 0, 1, 2']
    ]
  },

  505: {
    id:505, num:'#505', title:'Leaky Vault', difficulty:'Hard', xp:500,
    desc:'A vault reader leaks file handles and crashes while purging entries. Patch both defects.',
    file:'VaultReader.java',
    briefing:"The vault reader loads entries from disk and purges expired ones. In production it exhausts the server's file handles and then crashes mid-purge. Two defects, two different bug classes — the console gives you a lead on each.",
    objectives:[
      "Read the console: one warning and one exception point at different problems.",
      "Find where the file is opened and where the method hands control back.",
      "Find the loop that mutates a list it is iterating over, and patch both."
    ],
    code: J(`
import java.io.*;
import java.util.*;

public class VaultReader {
    public static List<String> readEntries(String path) throws IOException {
        List<String> entries = new ArrayList<>();
        BufferedReader reader = new BufferedReader(new FileReader(path));
        String line;
        while ((line = reader.readLine()) != null) {
            entries.add(line);
        }
        return entries;
    }

    public static void purgeExpired(List<String> entries) {
        for (String entry : entries) { if (entry.startsWith("EXPIRED")) entries.remove(entry); }
    }

    public static void main(String[] args) throws IOException {
        List<String> entries = readEntries("vault.dat");
        purgeExpired(entries);
        System.out.println("Entries left: " + entries.size());
    }
}
`),
    console:[
      '$ java VaultReader',
      'Exception in thread "main" java.util.ConcurrentModificationException',
      '    at java.base/java.util.ArrayList$Itr.checkForComodification(ArrayList.java:1095)',
      '    at VaultReader.purgeExpired(VaultReader.java:16)',
      '    at VaultReader.main(VaultReader.java:21)',
      'LEAK-DETECTOR: FileReader opened at VaultReader.java:7 was never closed'
    ],
    diagKeys:['race','cme','overflow','leak','npe'],
    bugs:[
      { at:'return entries;', diag:'leak',
        check:t=>{ const s=sp(t); const c=s.indexOf('reader.close()'); const r=s.indexOf('returnentries'); return c>=0 && r>=0 && c<r; } },
      { at:'for (String entry : entries)', diag:'cme',
        check:t=>{ const s=sp(t); return /entries\.removeIf\(/.test(s) || /new(ArrayList|LinkedList)<[A-Za-z]*>\(entries\)/.test(s) || (/iterator/i.test(s) && /\.remove\(\)/.test(s)); } }
    ],
    hints:[
      "The reader is opened on line 7. What must happen to it before the method returns?",
      "Close the reader before returning. For the purge, you may not call list.remove() inside a for-each over the same list — use a collection method built for this.",
      "Line 12: reader.close(); return entries;   Line 16: entries.removeIf(entry -> entry.startsWith(\"EXPIRED\"));"
    ],
    refs:[
      ['Releasing resources', 'reader.close();   // always release file handles\ntry (BufferedReader r = new BufferedReader(...)) { }  // auto-closes'],
      ['Safe removal while iterating', 'list.removeIf(x -> x.startsWith("A"));\nIterator<String> it = list.iterator();\nwhile (it.hasNext()) { if (...) it.remove(); }']
    ]
  },

  506: {
    id:506, num:'#506', title:'Race To Zero', difficulty:'Hard', xp:600,
    desc:'Concurrent withdrawals drain the bank below zero and token checks fail. Fix the race and the comparison.',
    file:'TokenBank.java',
    briefing:"Two threads withdraw from the token bank at the same moment and push the balance negative, and a helper that should recognise identical tokens says they are different. Both defects look harmless in single-threaded tests — that is what makes them dangerous.",
    objectives:[
      "Understand why two threads can both pass the balance check.",
      "Find the method that guards the shared balance and make it thread-safe.",
      "Find the comparison that fails for large boxed Integer values and fix it."
    ],
    code: J(`
public class TokenBank {
    private int balance = 100;

    public void withdraw(int amount) {
        if (balance >= amount) {
            balance -= amount;
        }
    }

    public int getBalance() {
        return balance;
    }

    public static boolean sameToken(Integer a, Integer b) {
        return a == b;
    }
}
`),
    console:[
      '$ java TokenBankTest',
      'Thread-1: withdraw(80) -> balance = 20',
      'Thread-2: withdraw(80) -> balance = -60',
      'FAIL: balance must never be negative',
      'sameToken(1000, 1000) -> false',
      'FAIL: expected true'
    ],
    diagKeys:['cme','race','leak','ref','overflow'],
    bugs:[
      { at:'public void withdraw(int amount)', diag:'race',
        check:t=>{ const s=sp(t); return s.includes('synchronized') && /voidwithdraw\(intamount\)/.test(s); } },
      { at:'return a == b;', diag:'ref',
        check:t=>/a\.equals\(b\)|b\.equals\(a\)|Objects\.equals\(a,b\)|a\.intValue\(\)==b\.intValue\(\)|\(int\)a==\(int\)b|a\.compareTo\(b\)==0/.test(sp(t)) }
    ],
    hints:[
      "Two defects: one about threads sharing state, one about comparing boxed numbers.",
      "Only one thread at a time should be inside withdraw(). And Integer objects above 127 are not cached — == compares references.",
      "Line 4: public synchronized void withdraw(int amount) {   Line 15: return a.equals(b);"
    ],
    refs:[
      ['synchronized methods', 'public synchronized void update() { }   // one thread at a time\n// check-then-act on shared state must be atomic'],
      ['Integer cache gotcha', 'Integer a = 1000, b = 1000;\na == b         // false (different objects)\na.equals(b)    // true']
    ]
  }
};
// Resolve each bug's line number from its `at` snippet so edits to the source never break the answer key
Object.values(bugCases).forEach(c => c.bugs.forEach(b => { b.line = c.code.findIndex(l => l.includes(b.at)) + 1; }));
Object.assign(sqlCases, EXTRA_SQL_CASES);   // #407, #408, #403 (see content.js)

/* Attach scoring, tutorials, evidence checks and defect notes (content.js) to every case. Safe to call again after teacher edits. */
function registerContent(){
  [sqlCases, bugCases].forEach(set => Object.values(set).forEach(c => {
    if(SCORING.base[c.difficulty]) c.xp = SCORING.base[c.difficulty];            // one points scale for every case
    const i = CASE_INFO[c.id];
    if(i){ c.concepts = c.concepts || i.concepts; c.minutes = c.minutes || i.minutes; if(typeof CASE_META !== 'undefined') CASE_META[c.id] = [i.meta, i.minutes]; }
    if(set === sqlCases && SQL_EVIDENCE[c.id] && !c.evidence) c.evidence = SQL_EVIDENCE[c.id];
    if(set === bugCases) c.bugs.forEach(b => { const n = BUG_NOTES[c.id] && BUG_NOTES[c.id][b.diag]; if(n){ b.explain = b.explain || n.explain; b.nudge = b.nudge || n.nudge; } });
  }));
}

/* ================= STATE ================= */
let progress = (function(){ try{ return JSON.parse(localStorage.getItem('case404_progress')||'{}') || {}; }catch(e){ return {}; } })();   // guest progress; accounts load theirs from Firestore
let xp = 0;   // derived from solved cases (see totalEarned)
let runScore = 0;

let sqlHintsUsed=0, bugHintsUsed=0, sqlAttempts=0, bugAttempts=0;
let sqlWrong=0, bugWrong=0;              // wrong submissions in the current play-through (each costs points)
let caseFinished=false;                  // a play-through can be finished only once (no double submit / duplicate points)
let sqlEvidenceOk=false, sqlLast=null, sqlFb={}, sqlAssistOpen=false, bugAssistOpen=false, bugFixed=[];

function saveProgress(){ persistProgress(); }

/* ================= SQL DETECTIVE — TABBED WORKSPACE ================= */
const SQL_TABS = [
  {id:'brief', label:'Case Brief', icon:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'},
  {id:'tutorial', label:'Tutorial', icon:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V22h16"/>'},
  {id:'workspace', label:'SQL Workspace', icon:'<polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/>'},
  {id:'schema', label:'Schema', icon:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>'},
  {id:'notes', label:'Notes', icon:'<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'},
  {id:'submit', label:'Submit', icon:'<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'}
];
let sqlMode = 'stack';          // 'stack' | 'side'
let sqlActiveTab = 'brief';
let sqlPane1 = 'workspace', sqlPane2 = 'schema';
let sqlSelectingPane = 1;
let sqlSchemaView = 'table';    // 'table' | 'graph'

function loadSqlTables(c){
  Object.keys(alasql.tables).forEach(k => { delete alasql.tables[k]; });   // never leak tables from a previous case
  Object.keys(c.tables).forEach(name=>{
    alasql.tables[name] = { data: JSON.parse(JSON.stringify(c.tables[name])) };
  });
}
function openSqlCase(id){
  if(needsAccount(id)){ showAuthGate(id); return; }
  activeSql = sqlCases[id];
  sqlHintsUsed = 0; sqlAttempts = 0; sqlWrong = 0; caseFinished = false; sqlEvidenceOk = false; sqlLast = null; sqlFb = {}; sqlAssistOpen = false;
  sqlMode = 'stack'; sqlActiveTab = 'brief'; sqlPane1 = 'workspace'; sqlPane2 = 'schema'; sqlSelectingPane = 1; sqlSchemaView = 'table';
  loadSqlTables(activeSql);
  document.getElementById('sqlCaseNum').textContent = activeSql.num;
  document.getElementById('sqlXpTag').textContent = 'UP TO ' + maxFor(activeSql) + ' XP';
  document.getElementById('sideToggleBtn').classList.remove('active');
  document.getElementById('paneSelector').classList.add('hidden');
  renderSqlTabBar();
  renderSqlContent();
  go('sql');
  storyIntro(id);
}

function toggleSideBySide(){
  sqlMode = sqlMode === 'stack' ? 'side' : 'stack';
  document.getElementById('sideToggleBtn').classList.toggle('active', sqlMode==='side');
  document.getElementById('paneSelector').classList.toggle('hidden', sqlMode==='stack');
  if(sqlMode==='side'){ sqlPane1 = sqlActiveTab; sqlPane2 = sqlActiveTab==='schema' ? 'workspace' : 'schema'; sqlSelectingPane = 1; selectPane(1); }
  renderSqlTabBar();
  renderSqlContent();
}
function selectPane(n){
  sqlSelectingPane = n;
  document.getElementById('paneChip1').classList.toggle('active', n===1);
  document.getElementById('paneChip2').classList.toggle('active', n===2);
}
function selectSqlTab(tabId){
  if(sqlMode==='stack'){ sqlActiveTab = tabId; }
  else{ if(sqlSelectingPane===1) sqlPane1 = tabId; else sqlPane2 = tabId; }
  renderSqlTabBar();
  renderSqlContent();
}
function renderSqlTabBar(){
  const bar = document.getElementById('sqlTabButtons');
  bar.innerHTML = SQL_TABS.map(t=>{
    let isActive = sqlMode==='stack' ? sqlActiveTab===t.id : false;
    let tag = '';
    if(sqlMode==='side'){
      if(sqlPane1===t.id){ tag += '<span class="pane-tag p1">Tab 1</span>'; isActive = true; }
      if(sqlPane2===t.id){ tag += '<span class="pane-tag p2">Tab 2</span>'; isActive = true; }
    }
    return `<button class="tab-pro ${isActive?'active':''}" onclick="selectSqlTab('${t.id}')"><svg class="icon" width="13" height="13" viewBox="0 0 24 24">${t.icon}</svg>${t.label}${tag}</button>`;
  }).join('');
}
function renderSqlContent(){
  const wrap = document.getElementById('sqlContentWrap');
  if(sqlMode==='stack'){
    wrap.className = 'sql-content-wrap';
    wrap.innerHTML = `<div class="pane-col">${sqlTabContent(sqlActiveTab,'')}</div>`;
  }else{
    wrap.className = 'sql-content-wrap side-mode';
    wrap.innerHTML = `
      <div class="pane-col"><div class="pane-col-label">TAB 1 — ${SQL_TABS.find(t=>t.id===sqlPane1).label.toUpperCase()}</div>${sqlTabContent(sqlPane1,'_1')}</div>
      <div class="pane-col"><div class="pane-col-label">TAB 2 — ${SQL_TABS.find(t=>t.id===sqlPane2).label.toUpperCase()}</div>${sqlTabContent(sqlPane2,'_2')}</div>`;
  }
  applySqlFeedback();
}
function sqlTabContent(tabId, s){
  const c = activeSql;
  if(tabId==='tutorial') return tutorialPanelHTML(c);
  if(tabId==='brief'){
    const hintText = sqlHintsUsed>0 ? `HINT ${sqlHintsUsed}: ${c.hints[sqlHintsUsed-1]}` : '';
    return `
      ${storyCardHTML(c.id)}
      <div class="case-brief-card"><h4>Case ${c.num}: ${esc(c.title)} <span class="badge ${TIERS[c.difficulty].badge}">${c.difficulty}</span><span class="badge badge-green">SQL</span></h4><p>${esc(c.briefing)}</p></div>
      <div class="objectives-card"><h4>Objectives</h4><div class="obj-list">${c.objectives.map((o,i)=>`<div class="obj-item"><span class="obj-n">${i+1}.</span><span>${esc(o)}</span></div>`).join('')}</div></div>
      ${howToHTML(c)}
      <div class="hint-inline"><span class="hint-label">Stuck? <span class="sql-hints-used-display">${sqlHintsUsed}</span>/3 hints used</span><button class="btn btn-secondary hint-btn" onclick="useSqlHint()">REQUEST HINT <span class="mono" style="color:var(--text-3)">(-50 XP)</span></button></div>
      <div class="hint-box sql-hint-box ${sqlHintsUsed>0?'show':''}">${esc(hintText)}</div>
      ${sqlWrong>=ADAPT.assistAfterWrong ? assistBoxHTML('sql') : ''}`;
  }
  if(tabId==='workspace'){
    return `
      <div class="sql-terminal">
        <div class="term-header"><div class="term-title"><svg class="icon" width="12" height="12" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l4 3-4 3M12 15h6"/></svg>query_terminal.sql</div><span class="mono" style="font-size:0.625rem;color:var(--text-3)">via AlaSQL</span></div>
        <textarea id="sqlInput${s}" class="sql-input mono" spellcheck="false" placeholder="SELECT * FROM ..."></textarea>
        <div class="term-actions"><div class="shortcut-hint"><kbd>Ctrl</kbd>+<kbd>Enter</kbd>to execute</div><button class="execute-btn" onclick="runQuery('${s}')"><svg class="icon" width="12" height="12" viewBox="0 0 24 24" fill="#09090b" stroke="none"><polygon points="5,3 19,12 5,21"/></svg>Execute</button></div>
      </div>
      <div class="results-panel">
        <div class="panel-header"><div class="panel-title" id="resultsMeta${s}">QUERY OUTPUT</div></div>
        <div class="results-body" id="resultsBody${s}"><div class="results-empty">Run a query to see results.</div></div>
      </div>`;
  }
  if(tabId==='schema'){
    return `
      <div class="schema-toolbar"><div class="view-toggle-pro"><button class="${sqlSchemaView==='table'?'active':''}" onclick="setSchemaView('table')">Table View</button><button class="${sqlSchemaView==='graph'?'active':''}" onclick="setSchemaView('graph')">Graph View</button></div></div>
      ${sqlSchemaView==='table' ? schemaTableHTML(c) : schemaGraphHTML(c)}`;
  }
  if(tabId==='notes'){
    const saved = localStorage.getItem('case404_notes_'+c.id) || '';
    return `
      <div class="notes-card"><h4>Investigation Notes</h4>
      <textarea class="notes-textarea" id="notesInput${s}" placeholder="Take notes about your investigation here..." oninput="saveNotes('${s}')">${saved}</textarea>
      <span class="notes-hint">Your notes are automatically saved locally and will persist between sessions.</span></div>`;
  }
  if(tabId==='submit'){
    const sub = c.submit || {title:'FILE YOUR ACCUSATION', intro:"Type the suspect's name or username — no list is given.", placeholder:'e.g. Diego Voss, or r.voss'};
    const evidenceCard = c.evidence ? `
      <div class="accuse-card" id="evidenceCard${s}">
        <h4>${c.culprit ? 'STEP 1 · ' : ''}SUBMIT YOUR EVIDENCE QUERY</h4>
        <p class="submit-intro">Run the query that uncovers the evidence in the SQL Workspace. Your last successful query is checked against the case data. Only SELECT queries are accepted.</p>
        <div class="evidence-q mono">${sqlLast ? esc(sqlLast.query) : 'No query run yet. Open the SQL Workspace and run one.'}</div>
        <div class="accuse-row"><button class="btn btn-primary" onclick="verifyEvidence()" ${sqlEvidenceOk || caseFinished ? 'disabled' : ''}>${sqlEvidenceOk ? 'EVIDENCE VERIFIED ✓' : 'VERIFY EVIDENCE'}</button></div>
        <div class="feedback" id="evidenceFeedback${s}" role="status"></div>
      </div>` : '';
    const accuseCard = c.culprit ? `
      <div class="accuse-card ${c.evidence && !sqlEvidenceOk ? 'is-locked' : ''}" id="accuseCard${s}">
        <h4>${c.evidence ? 'STEP 2 · ' : ''}${esc(sub.title)}</h4>
        <p class="submit-intro">${c.evidence && !sqlEvidenceOk ? 'Verify your evidence first. This step unlocks once your query is confirmed.' : esc(sub.intro)}</p>
        <div class="accuse-row">
          <input class="accuse-input mono" id="accuseInput${s}" type="text" placeholder="${esc(sub.placeholder)}" autocomplete="off" ${c.evidence && !sqlEvidenceOk ? 'disabled' : ''} onkeydown="if(event.key==='Enter')submitAccusation('${s}')">
          <button class="btn btn-primary" onclick="submitAccusation('${s}')" ${c.evidence && !sqlEvidenceOk ? 'disabled' : ''}>SUBMIT</button>
        </div>
        <div class="feedback" id="accuseFeedback${s}" role="status"></div>
      </div>` : '';
    return evidenceCard + accuseCard;
  }
  return '';
}
function schemaTableHTML(c){
  return `<div class="schema-list">` + c.schema.map(t=>`
    <div class="stbl-header"><div class="stbl-title"><span class="tbl-badge" style="background:rgba(16,185,129,.16);color:var(--green)">T</span>${t.name}</div><div class="stbl-meta">${t.cols.length} cols</div></div>
    <div class="cols-wrap">${t.cols.map(col=>`<div class="col-row"><span>${col[0]}</span><span style="color:var(--text-4)">${col[1]}</span></div>`).join('')}</div>`).join('') + `</div>`;
}
function schemaGraphHTML(c){
  const n = c.schema.length, gap = 14, w = Math.floor((620 - gap*(n-1)) / n);
  const maxH = Math.max(...c.schema.map(t => 30 + t.cols.length*22));
  const box = (t,i)=>`<g transform="translate(${i*(w+gap)},20)">
    <rect width="${w}" height="${30+t.cols.length*22}" rx="8" fill="var(--bg-card)" stroke="var(--border-blue)" stroke-width="1.5"/>
    <text x="12" y="22" fill="var(--green)" font-family="JetBrains Mono" font-size="12" font-weight="700">${esc(t.name)}</text>
    ${t.cols.map((col,j)=>`<text x="12" y="${46+j*22}" fill="var(--text-2)" font-family="JetBrains Mono" font-size="10">${esc(col[0])} <tspan fill="var(--text-4)">${esc(col[1])}</tspan></text>`).join('')}
  </g>`;
  const rels = [].concat(c.relation || []).filter(Boolean);
  const h = 20 + maxH + 16 + rels.length*20;
  return `<div class="schema-graph"><svg width="100%" viewBox="0 0 620 ${h}" style="overflow:visible;">
    ${c.schema.map(box).join('')}
    ${rels.map((r,i)=>`<text x="310" y="${20+maxH+22+i*20}" fill="var(--green)" font-family="JetBrains Mono" font-size="10" text-anchor="middle">⟷ ${esc(r)}</text>`).join('')}
  </svg></div>`;
}
function setSchemaView(v){ sqlSchemaView = v; renderSqlContent(); }
function saveNotes(s){
  const val = document.getElementById('notesInput'+s).value;
  localStorage.setItem('case404_notes_'+activeSql.id, val);
}
function selectOnly(q){
  const t = q.trim().replace(/;\s*$/, '');
  if(!/^select\b/i.test(t)) return 'Only SELECT queries are allowed in the evidence terminal.';
  if(t.includes(';')) return 'Run one statement at a time.';
  if(/\binto\b/i.test(t)) return 'SELECT ... INTO is not allowed. The evidence tables are read-only.';
  return null;
}
function runQuery(s){
  const q = document.getElementById('sqlInput'+s).value.trim();
  const body = document.getElementById('resultsBody'+s);
  const meta = document.getElementById('resultsMeta'+s);
  if(!q){ return; }
  const blocked = selectOnly(q);
  if(blocked){ body.innerHTML = `<div class="results-error">${esc(blocked)}</div>`; meta.textContent = 'QUERY OUTPUT // BLOCKED'; return; }
  try{
    const res = alasql(q.replace(/;\s*$/, ''));
    sqlLast = {query:q, rows:Array.isArray(res) ? res.length : 0};
    if(!Array.isArray(res) || res.length===0){
      body.innerHTML = '<div class="results-empty">Query ran successfully — 0 rows returned.</div>';
      meta.textContent = 'QUERY OUTPUT // 0 RECORDS';
      return;
    }
    const cols = Object.keys(res[0]);
    let html = '<table><thead><tr>' + cols.map(c=>`<th>${esc(c)}</th>`).join('') + '</tr></thead><tbody>';
    res.forEach(row=>{ html += '<tr>' + cols.map(c=>`<td>${esc(row[c])}</td>`).join('') + '</tr>'; });
    html += '</tbody></table>';
    body.innerHTML = html;
    meta.textContent = `QUERY OUTPUT // ${res.length} RECORD${res.length===1?'':'S'} RETURNED`;
  }catch(err){
    body.innerHTML = `<div class="results-error">SYNTAX ERROR: ${esc(err.message || err)}</div>`;
    meta.textContent = 'QUERY OUTPUT // ERROR';
  }
}
document.addEventListener('keydown', (e)=>{
  const sqlScreen = document.getElementById('screen-sql');
  if(!(e.ctrlKey && e.key==='Enter' && sqlScreen && sqlScreen.classList.contains('active'))) return;
  const active = document.activeElement;
  if(active && active.id && active.id.indexOf('sqlInput')===0){
    runQuery(active.id.replace('sqlInput',''));
  }
});
function normalizeName(s){
  return s.toLowerCase().replace(/[^a-z0-9\s.]/g,'').replace(/\s+/g,' ').trim();
}
const normVal = v => { const t = String(v == null ? '' : v).trim(); const n = Number(t); return (t !== '' && !isNaN(n)) ? String(n) : t.toLowerCase(); };
function subMultiset(small, big){
  const pool = big.slice();
  return small.every(v => { const i = pool.indexOf(v); if(i < 0) return false; pool.splice(i, 1); return true; });
}
/* Compare a learner's result rows with the expected evidence. Column names and row order never matter. */
function checkEvidence(rows, ev){
  const got = (rows || []).map(r => Object.values(r).map(normVal));
  if(!got.length) return {ok:false, message:'Your query ran but returned 0 rows. The evidence exists in the data, so check your conditions.'};
  const norm = list => (list || []).map(r => r.map(normVal));
  const primary = norm(ev.expect);
  if(ev.match === 'exact'){
    const key = r => r.slice().sort().join('\u0001');
    const a = got.map(key).sort(), b = primary.map(key).sort();
    if(a.length === b.length && a.every((x, i) => x === b[i])) return {ok:true};
    return {ok:false, message:`Your query returned ${got.length} row${got.length===1?'':'s'}, which does not match the expected evidence.` + (a.length > b.length ? ' You may have returned extra rows or columns.' : a.length < b.length ? ' You may be missing rows.' : '')};
  }
  const maxRows = ev.maxRows || primary.length || 1;
  if(got.length > maxRows) return {ok:false, message:`Your query returned ${got.length} rows. The evidence is ${maxRows===1 ? 'a single record' : 'at most ' + maxRows + ' rows'}, so narrow your query.`};
  // the evidence may be shown in more than one equivalent way (e.g. a name or a username); any one is accepted
  const candidates = [primary].concat((ev.alt || []).map(norm));
  return candidates.some(exp => exp.every(e => got.some(g => subMultiset(e, g)))) ? {ok:true}
    : {ok:false, message:'Your query ran, but its result does not contain the evidence we need yet.'};
}
function setSqlFeedback(which, msg, cls, html){ sqlFb[which] = {msg, cls, html:html || ''}; applySqlFeedback(); }
function applySqlFeedback(){
  [['ev','evidenceFeedback'],['acc','accuseFeedback']].forEach(([k, prefix]) => {
    document.querySelectorAll(`#sqlContentWrap [id^="${prefix}"]`).forEach(el => {
      const f = sqlFb[k];
      if(f){ el.innerHTML = esc(f.msg) + f.html; el.className = 'feedback show ' + f.cls; } else { el.innerHTML = ''; el.className = 'feedback'; }
    });
  });
}
function helpLinksHTML(c, concept, wrong){
  if(wrong < ADAPT.nudgeAfterWrong) return '';
  const key = concept || conceptsOf(c)[0];
  return '<div class="fb-help">' + (key && TUTORIALS[key] ? `<button class="btn2 ghost" onclick="openTutorial('${key}')">Review: ${esc(tutorialTitle(key))}</button>` : '') +
    (wrong >= ADAPT.assistAfterWrong ? '<span>A free Detective’s Assist is now available in the Case Brief tab.</span>' : '') + '</div>';
}
function verifyEvidence(){
  const c = activeSql;
  if(caseFinished || sqlEvidenceOk || !c.evidence) return;
  if(!sqlLast){ setSqlFeedback('ev', 'Run your evidence query in the SQL Workspace first, then come back and verify it.', 'bad'); return; }
  const blocked = selectOnly(sqlLast.query);
  if(blocked){ setSqlFeedback('ev', blocked, 'bad'); return; }
  let rows;
  try{ rows = alasql(sqlLast.query.replace(/;\s*$/, '')); }
  catch(err){ setSqlFeedback('ev', 'Your query has an error: ' + (err.message || err) + '. Fix it and run it again. This does not count as a wrong answer.', 'bad'); return; }
  sqlAttempts++;
  const v = checkEvidence(rows, c.evidence);
  if(!v.ok){
    sqlWrong++; recordMistake(c);
    const info = CASE_INFO[c.id] || {};
    setSqlFeedback('ev', v.message + (info.evidenceNudge ? ' ' + info.evidenceNudge : ''), 'bad', helpLinksHTML(c, null, sqlWrong));
    return;
  }
  sqlEvidenceOk = true;
  if(!c.culprit){ finishCase('sql', c, sqlHintsUsed, sqlWrong); return; }
  setSqlFeedback('ev', 'Evidence verified. Your query matches the case data. Now file your accusation.', 'good');
  renderSqlContent();
}
function submitAccusation(s){
  if(caseFinished) return;
  const c = activeSql;
  if(c.evidence && !sqlEvidenceOk){ setSqlFeedback('acc', 'Verify your evidence query first (Step 1).', 'bad'); return; }
  const raw = document.getElementById('accuseInput'+s).value;
  if(!raw.trim()){ return; }
  sqlAttempts++;
  const input = normalizeName(raw);
  const cu = c.culprit;
  const fullName = normalizeName(cu.name);
  const surname = normalizeName(cu.name.split(' ').slice(-1)[0]);
  const firstName = normalizeName(cu.name.split(' ')[0]);
  const username = normalizeName(cu.username);
  const accepted = [fullName, surname, username, firstName];
  if(accepted.includes(input)){
    finishCase('sql', c, sqlHintsUsed, sqlWrong);
  }else{
    sqlWrong++; recordMistake(c);
    setSqlFeedback('acc', 'Insufficient evidence against "' + raw.trim() + '". Your verified evidence points to someone else. Re-read the rows it returned and try a full name or username.', 'bad', helpLinksHTML(c, null, sqlWrong));
  }
}
function useSqlHint(){
  if(caseFinished || sqlHintsUsed >= activeSql.hints.length) return;
  sqlHintsUsed++; recordHintUse(activeSql);
  renderSqlContent();
}
/* ================= BUG HUNTER — JAVA WORKSPACE (tabbed, like SQL Detective) ================= */
const JAVA_KW = new Set(['public','private','protected','static','final','void','class','new','return','if','else','for','while','do','try','catch','finally','throw','throws','import','package','extends','implements','interface','this','super','null','true','false','int','long','double','float','boolean','char','byte','short','synchronized','break','continue','switch','case','default','instanceof']);
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function highlightJava(src){
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|(\b\d+(?:\.\d+)?[fFdDL]?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;
  let out = '', last = 0, m;
  while((m = re.exec(src))){
    out += esc(src.slice(last, m.index));
    if(m[1]) out += `<span class="jcom">${esc(m[1])}</span>`;
    else if(m[2]) out += `<span class="jstr">${esc(m[2])}</span>`;
    else if(m[3]) out += `<span class="jnum">${m[3]}</span>`;
    else if(JAVA_KW.has(m[4])) out += `<span class="jkw">${m[4]}</span>`;
    else if(/^[A-Z][a-z]/.test(m[4])) out += `<span class="jtype">${m[4]}</span>`;
    else out += m[4];
    last = re.lastIndex;
  }
  return out + esc(src.slice(last));
}

const BUG_TABS = [
  {id:'brief', label:'Case Brief', icon:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'},
  {id:'tutorial', label:'Tutorial', icon:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V22h16"/>'},
  {id:'code', label:'Source Code', icon:'<polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/>'},
  {id:'reference', label:'Java Reference', icon:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'},
  {id:'notes', label:'Notes', icon:'<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'},
  {id:'submit', label:'Submit Patch', icon:'<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'}
];
let bugMode = 'stack';           // 'stack' | 'side'
let bugActiveTab = 'brief';
let bugPane1 = 'code', bugPane2 = 'submit';
let bugSelectingPane = 1;
let bugPatched = {};             // line number -> accepted fix text
let bugSelectedLine = null;
let bugDraft = {};               // unsent form values, kept across re-renders
let bugLastFeedback = null;

function openBugCase(id){
  if(needsAccount(id)){ showAuthGate(id); return; }
  if(!isBugUnlocked(id)) return;
  activeBug = bugCases[id];
  bugHintsUsed = 0; bugAttempts = 0; bugWrong = 0; caseFinished = false; bugAssistOpen = false; bugFixed = [];
  bugPatched = {}; bugSelectedLine = null; bugDraft = {}; bugLastFeedback = null;
  bugMode = 'stack'; bugActiveTab = 'brief'; bugPane1 = 'code'; bugPane2 = 'submit'; bugSelectingPane = 1;
  document.getElementById('bugContentWrap').innerHTML = '';
  document.getElementById('bugCaseNum').textContent = activeBug.num;
  document.getElementById('bugXpTag').textContent = 'UP TO ' + maxFor(activeBug) + ' XP';
  document.getElementById('bugStatusFile').textContent = 'casequery_sandbox • ' + activeBug.file;
  document.getElementById('bugSideToggleBtn').classList.remove('active');
  document.getElementById('bugPaneSelector').classList.add('hidden');
  renderBugTabBar();
  renderBugContent(true);
  go('bug');
  storyIntro(id);
}

function toggleBugSideBySide(){
  captureBugDraft();
  bugMode = bugMode === 'stack' ? 'side' : 'stack';
  document.getElementById('bugSideToggleBtn').classList.toggle('active', bugMode === 'side');
  document.getElementById('bugPaneSelector').classList.toggle('hidden', bugMode === 'stack');
  if(bugMode === 'side'){ bugPane1 = bugActiveTab; bugPane2 = bugActiveTab === 'submit' ? 'code' : 'submit'; selectBugPane(1); }
  renderBugTabBar();
  renderBugContent();
}
function selectBugPane(n){
  bugSelectingPane = n;
  document.getElementById('bugPaneChip1').classList.toggle('active', n === 1);
  document.getElementById('bugPaneChip2').classList.toggle('active', n === 2);
}
function selectBugTab(tabId){
  captureBugDraft();
  bugLastFeedback = null;
  if(bugMode === 'stack'){ bugActiveTab = tabId; }
  else{ if(bugSelectingPane === 1) bugPane1 = tabId; else bugPane2 = tabId; }
  renderBugTabBar();
  renderBugContent();
}
function openBugSubmit(){
  if(bugMode === 'stack'){ selectBugTab('submit'); return; }
  if(bugPane1 !== 'submit' && bugPane2 !== 'submit'){ bugPane2 = 'submit'; renderBugTabBar(); renderBugContent(); }
}
function renderBugTabBar(){
  const bar = document.getElementById('bugTabButtons');
  bar.innerHTML = BUG_TABS.map(t=>{
    let isActive = bugMode === 'stack' ? bugActiveTab === t.id : false;
    let tag = '';
    if(bugMode === 'side'){
      if(bugPane1 === t.id){ tag += '<span class="pane-tag p1">Tab 1</span>'; isActive = true; }
      if(bugPane2 === t.id){ tag += '<span class="pane-tag p2">Tab 2</span>'; isActive = true; }
    }
    return `<button class="tab-pro ${isActive?'active':''}" onclick="selectBugTab('${t.id}')"><svg class="icon" width="13" height="13" viewBox="0 0 24 24">${t.icon}</svg>${t.label}${tag}</button>`;
  }).join('');
}
function renderBugContent(fresh){
  if(!fresh) captureBugDraft();
  const wrap = document.getElementById('bugContentWrap');
  if(bugMode === 'stack'){
    wrap.className = 'sql-content-wrap';
    wrap.innerHTML = `<div class="pane-col">${bugTabContent(bugActiveTab,'')}</div>`;
  }else{
    wrap.className = 'sql-content-wrap side-mode';
    const label = id => BUG_TABS.find(t=>t.id===id).label.toUpperCase();
    wrap.innerHTML = `
      <div class="pane-col"><div class="pane-col-label">TAB 1 — ${label(bugPane1)}</div>${bugTabContent(bugPane1,'_1')}</div>
      <div class="pane-col"><div class="pane-col-label">TAB 2 — ${label(bugPane2)}</div>${bugTabContent(bugPane2,'_2')}</div>`;
  }
  applyBugFeedback();
}
function captureBugDraft(){
  const l = document.querySelector('#bugContentWrap [id^="bugLine"]');
  if(!l) return;
  const d = document.querySelector('#bugContentWrap [id^="bugDiag"]');
  const f = document.querySelector('#bugContentWrap [id^="bugFix"]');
  bugDraft = {line:l.value, diag:d ? d.value : '', fix:f ? f.value : ''};
}
function setBugFeedback(msg, cls, html){
  bugLastFeedback = {msg, cls, html:html || ''};
  applyBugFeedback();
}
function applyBugFeedback(){
  document.querySelectorAll('#bugContentWrap [id^="bugFeedback"]').forEach(el=>{
    if(bugLastFeedback){ el.innerHTML = esc(bugLastFeedback.msg) + bugLastFeedback.html; el.className = 'feedback show ' + bugLastFeedback.cls; }
    else{ el.textContent = ''; el.className = 'feedback'; }
  });
}

function bugTabContent(tabId, s){
  const c = activeBug;
  if(tabId === 'tutorial') return tutorialPanelHTML(c);
  const patchedCount = Object.keys(bugPatched).length;
  if(tabId === 'brief'){
    const t = TIERS[c.difficulty];
    const hintText = bugHintsUsed > 0 ? `HINT ${bugHintsUsed}: ${esc(c.hints[bugHintsUsed-1])}` : '';
    return `
      ${storyCardHTML(c.id)}
      <div class="case-brief-card"><h4>Case ${c.num}: ${c.title} <span class="badge ${t.badge}">${c.difficulty}</span><span class="badge badge-blue">JAVA</span></h4><p>${c.briefing}</p></div>
      <div class="objectives-card"><h4>Objectives</h4><div class="obj-list">${c.objectives.map((o,i)=>`<div class="obj-item"><span class="obj-n">${i+1}.</span><span>${o}</span></div>`).join('')}</div></div>
      ${howToHTML(c)}
      <div class="hint-inline"><span class="hint-label">Defects patched: <b style="color:var(--green)">${patchedCount}/${c.bugs.length}</b> &nbsp;·&nbsp; Stuck? ${bugHintsUsed}/${c.hints.length} hints used</span><button class="btn btn-secondary hint-btn" onclick="useBugHint()">REQUEST HINT <span class="mono" style="color:var(--text-3)">(-50 XP)</span></button></div>
      <div class="hint-box ${bugHintsUsed>0?'show':''}">${hintText}</div>
      ${bugWrong>=ADAPT.assistAfterWrong ? assistBoxHTML('bug') : ''}`;
  }
  if(tabId === 'code'){
    const lines = c.code.map((txt,i)=>{
      const n = i + 1;
      const fix = bugPatched[n];
      const cls = (fix ? ' patched' : '') + (!fix && bugSelectedLine === n ? ' selected' : '');
      return `<div class="jline${cls}" onclick="selectBugLine(${n})"><span class="ln">${n}</span><span class="jtxt">${highlightJava(fix || txt) || '&nbsp;'}</span></div>`;
    }).join('');
    const remaining = c.bugs.length - patchedCount;
    const consoleLines = c.console.map(l=>{
      const k = /^\$/.test(l) ? 'cmd' : /FAIL|Exception|LEAK|never terminates|^\s+at /.test(l) ? 'err' : '';
      return `<div class="${k}">${esc(l)}</div>`;
    }).join('');
    const note = patchedCount > 0 ? `<div class="ok">PATCH ACCEPTED — ${patchedCount} fix${patchedCount===1?'':'es'} applied. Recompiling… still failing: ${remaining} defect${remaining===1?'':'s'} remaining.</div>` : '';
    return `
      <div class="sql-terminal java-terminal">
        <div class="term-header"><div class="term-title"><svg class="icon" width="12" height="12" viewBox="0 0 24 24"><polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/></svg>${c.file}</div><span class="mono" style="font-size:0.625rem;color:var(--text-3)">Java 17 · ${c.code.length} lines</span></div>
        <div class="java-code">${lines}</div>
        <div class="term-actions"><div class="shortcut-hint">${bugSelectedLine ? 'Suspect: <b style="color:var(--blue)">line '+bugSelectedLine+'</b>' : 'Click a line to mark it as your suspect'}</div><button class="execute-btn" onclick="openBugSubmit()"><svg class="icon" width="12" height="12" viewBox="0 0 24 24" style="stroke:#09090b"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/></svg>Patch</button></div>
      </div>
      <div class="results-panel">
        <div class="panel-header"><div class="panel-title err"><span class="dot" style="background:var(--rose)"></span>CONSOLE // javac + java</div><span class="mono" style="font-size:0.625rem;color:var(--text-3)">exit code 1</span></div>
        <div class="console-body">${consoleLines}${note}</div>
      </div>`;
  }
  if(tabId === 'reference'){
    return `
      <div class="notes-card"><h4>Java Quick Reference</h4>
        ${c.refs.map(r=>`<div class="ref-card"><h5>${r[0]}</h5><pre class="ref-code">${highlightJava(r[1])}</pre></div>`).join('')}
        <span class="notes-hint">Reference snippets relevant to this case. They describe the concept — you still have to spot the line.</span>
      </div>`;
  }
  if(tabId === 'notes'){
    const saved = localStorage.getItem('case404_notes_' + c.id) || '';
    return `
      <div class="notes-card"><h4>Investigation Notes</h4>
      <textarea class="notes-textarea" id="notesInput${s}" placeholder="Take notes about your investigation here..." oninput="saveBugNotes('${s}')">${esc(saved)}</textarea>
      <span class="notes-hint">Your notes are automatically saved locally and will persist between sessions.</span></div>`;
  }
  if(tabId === 'submit'){
    const opts = c.code.map((t,i)=>({n:i+1, t:t.trim()})).filter(o=>o.t && !/^[{}]+;?$/.test(o.t) && !bugPatched[o.n]);
    const selLine = String(bugDraft.line || '');
    return `
      <div class="accuse-card">
        <h4>DEPLOY PATCH</h4>
        <p class="submit-intro">Pick the defective line, diagnose the bug and write the corrected Java. Defects patched: <b style="color:var(--green)">${patchedCount}/${c.bugs.length}</b></p>
        <div class="patch-field"><span class="diag-label">1. Defective line</span>
          <select class="diag-select mono" id="bugLine${s}" onchange="onBugLineChange('${s}')">
            <option value="">— Select the defective line —</option>
            ${opts.map(o=>`<option value="${o.n}" ${selLine===String(o.n)?'selected':''}>Line ${o.n}: ${esc(o.t.length>58 ? o.t.slice(0,58)+'…' : o.t)}</option>`).join('')}
          </select></div>
        <div class="patch-field"><span class="diag-label">2. Diagnosed error type</span>
          <select class="diag-select mono" id="bugDiag${s}">
            <option value="">— Select an error type —</option>
            ${c.diagKeys.map(k=>`<option value="${k}" ${bugDraft.diag===k?'selected':''}>${DIAG[k]}</option>`).join('')}
          </select></div>
        <div class="patch-field"><span class="diag-label">3. Corrected code for that line</span>
          <textarea class="fix-input mono" id="bugFix${s}" spellcheck="false" placeholder="Write the corrected Java here…">${esc(bugDraft.fix || '')}</textarea></div>
        <div class="feedback" id="bugFeedback${s}"></div>
        <div><button class="btn btn-primary" onclick="deployBugPatch('${s}')">DEPLOY PATCH</button></div>
      </div>`;
  }
  return '';
}

function selectBugLine(n){
  captureBugDraft();
  if(bugPatched[n]) return;
  bugSelectedLine = (bugSelectedLine === n) ? null : n;
  bugDraft.line = bugSelectedLine ? String(n) : '';
  renderBugContent(true);
}
function onBugLineChange(s){
  captureBugDraft();
  bugSelectedLine = parseInt(bugDraft.line, 10) || null;
  if(bugMode === 'side') renderBugContent(true);
}
function saveBugNotes(s){
  localStorage.setItem('case404_notes_' + activeBug.id, document.getElementById('notesInput' + s).value);
}
function useBugHint(){
  if(caseFinished || bugHintsUsed >= activeBug.hints.length) return;
  captureBugDraft();
  bugHintsUsed++; recordHintUse(activeBug);
  renderBugContent(true);
}
function deployBugPatch(s){
  if(caseFinished) return;
  captureBugDraft();
  const c = activeBug;
  const line = parseInt(bugDraft.line, 10), diag = bugDraft.diag, fix = bugDraft.fix || '';
  if(!line || !diag || !fix.trim()){
    setBugFeedback('Select the defective line, a diagnosis and write the corrected code before deploying.', 'bad');
    return;
  }
  bugAttempts++;
  const bug = c.bugs.find(b => b.line === line && !bugPatched[b.line]);
  if(!bug){
    bugWrong++; recordMistake(c);
    setBugFeedback('Line ' + line + ' compiles and behaves as intended, so there is no defect there. Re-read the console output and look for the line that causes it.', 'bad', helpLinksHTML(c, null, bugWrong));
    return;
  }
  const concept = DIAG_CONCEPT[bug.diag] || conceptsOf(c)[0];
  if(diag !== bug.diag){
    bugWrong++; recordMistake(c, concept);
    setBugFeedback('Line ' + line + ' does have a defect, but that diagnosis does not match what is happening there. ' + (bug.nudge || ''), 'bad', helpLinksHTML(c, concept, bugWrong));
    return;
  }
  if(!bug.check(fix)){
    bugWrong++; recordMistake(c, concept);
    setBugFeedback('Right line and right diagnosis, but the patch still fails validation. Check the Java syntax and the logic of your fix. ' + (bug.nudge || ''), 'bad', helpLinksHTML(c, concept, bugWrong));
    return;
  }
  bugPatched[line] = fix.trim(); bugFixed.push(bug);
  bugSelectedLine = null; bugDraft = {};
  if(Object.keys(bugPatched).length === c.bugs.length){
    finishCase('bug', c, bugHintsUsed, bugWrong);
    return;
  }
  bugLastFeedback = {msg:'Patch accepted on line ' + line + '. ' + (bug.explain || '') + ' ' + (c.bugs.length - Object.keys(bugPatched).length) + ' defect(s) remaining.', cls:'good', html:''};
  renderBugContent(true);
}

/* ================= COMPLETE ================= */
function finishCase(kind, c, hints, wrong){
  if(caseFinished) return;                  // double-clicks and repeated submissions can never score twice
  caseFinished = true;
  const res = computeScore(c, hints, wrong);
  const prev = progress[c.id];
  const wasSolved = !!(prev && prev.completed);
  const prevEarned = wasSolved ? Math.min(prev.earned || 0, maxFor(c)) : 0;
  const badgesBefore = earnedBadges();
  let awarded = 0;
  if(!c.preview){
    if(!wasSolved || res.total > prevEarned){
      awarded = res.total - prevEarned;     // only the improvement over your best score is ever added
      progress[c.id] = {completed:true, grade:res.grade, earned:res.total, hints, wrong, at:Date.now(), plays:((prev && prev.plays) || 0) + 1};
    }else{
      progress[c.id] = Object.assign({}, prev, {plays:((prev && prev.plays) || 0) + 1});
    }
    if(!wasSolved) recordSolve(c);
    runScore += awarded;
    saveProgress();
  }
  const newBadges = c.preview ? [] : earnedBadges().filter(id => !badgesBefore.includes(id));

  document.getElementById('completeTitle').textContent = c.preview ? 'PREVIEW COMPLETE' : (kind==='sql' ? 'CASE SOLVED' : 'PATCH DEPLOYED');
  document.getElementById('completeSub').textContent = c.title.toUpperCase() + (c.preview ? ' — PREVIEW (NO POINTS)' : ' — RESOLVED');
  document.getElementById('statHints').textContent = hints;
  document.getElementById('statAttempts').textContent = wrong;
  document.getElementById('statXp').textContent = c.preview ? 'PREVIEW' : '+' + awarded;
  document.getElementById('statGrade').textContent = res.grade;

  const row = (l, v, cls) => `<div class="bd-row ${cls || ''}"><span>${l}</span><b class="mono">${v}</b></div>`;
  const bd = document.getElementById('completeBreakdown');
  if(bd) bd.innerHTML = `<div class="bd-title mono">HOW YOUR POINTS WERE CALCULATED</div>
    ${row('Base points (' + c.difficulty + ')', res.base)}
    ${res.hints ? row('Hints used × ' + res.hints, '−' + res.hintPenalty, 'neg') : ''}
    ${res.wrong ? row('Wrong submissions × ' + res.wrong, '−' + res.wrongPenalty, 'neg') : ''}
    ${res.bonus ? row('Flawless bonus (no hints, no wrong submissions)', '+' + res.bonus, 'pos') : ''}
    ${row('Case score', res.total, 'sum')}
    ${c.preview ? '<p class="bd-note">Preview mode: nothing was saved and no points were awarded.</p>'
      : !wasSolved ? '<p class="bd-note">First solve: ' + awarded + ' points added to your total.</p>'
      : awarded > 0 ? '<p class="bd-note">New personal best! Your previous score was ' + prevEarned + ', so ' + awarded + ' points were added.</p>'
      : '<p class="bd-note">You already earned ' + prevEarned + ' on this case. Points are awarded once per case and your best score is kept, so this replay added 0.</p>'}`;

  const fb = document.getElementById('completeFeedback');
  if(fb) fb.innerHTML = feedbackHTML(kind, c, res, hints, wrong, newBadges);
  renderEpilogue(c.id);
  const nx = nextCase(kind), nb = document.getElementById('completeNext');
  if(nb){ nb.hidden = !nx || !!c.preview; if(nx){ nb.onclick = () => startCase(kind, nx.id); } }
  go('complete');
  if(!c.preview) storyOutro(c.id);
}
function gradeFromRatio(r){
  for(const [g, cut] of SCORING.gradeCuts){ if(r >= cut - 1e-9) return g; }
  return 'D';
}
/* The single scoring formula (SCORING in content.js): points depend on difficulty, hints and wrong submissions only. */
function computeScore(c, hints, wrong){
  const base = baseFor(c);
  const h = Math.min(hints, 3), w = Math.min(wrong, SCORING.wrongPenaltyCap);
  const hintPenalty = Math.round(base * SCORING.hintPenalty) * h;
  const wrongPenalty = Math.round(base * SCORING.wrongPenalty) * w;
  const bonus = (hints === 0 && wrong === 0) ? Math.round(base * SCORING.flawlessBonus) : 0;
  const floor = Math.round(base * SCORING.floor);
  const total = Math.max(floor, base - hintPenalty - wrongPenalty + bonus);
  return {base, hintPenalty, wrongPenalty, bonus, floor, total, hints:h, wrong:w, ratio:total / base, grade:gradeFromRatio(total / base)};
}

/* ================= ACCOUNTS, GUEST MODE, DASHBOARD & LEADERBOARD ================= */
const TIERS = {
  Easy:     {badge:'badge-green', color:'var(--green)', border:'rgba(16,185,129,.3)'},
  Medium: {badge:'badge-blue',  color:'var(--blue)',  border:'rgba(37,99,235,.3)'},
  Hard:     {badge:'badge-rose',  color:'var(--rose)',  border:'rgba(244,63,94,.3)'}
};
const BUG_ORDER = [501, 502, 503, 504, 505, 506];   // each Bug Hunter case unlocks after the previous one is solved
const LOCK_BUG_CASES = true;                         // set to false to open every Bug Hunter case (for signed-in users)
const GUEST_FREE_CASES = [401, 501, 502];            // intro cases that guests can play without an account
const GUEST_KEY = 'case404_progress';                // guest progress lives in this browser only
const RANKS = [[0,'Recruit'],[150,'Junior Analyst'],[600,'Analyst'],[1200,'Senior Analyst'],[2000,'Lead Investigator']];
const ICON_DB = '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>';
const ICON_CODE = '<polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/>';
const ICON_FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>';
const ICON_LOCK = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>';

// Placeholder until auth.js (module) has loaded; it replaces window.CQAuth with the real thing.
if(!window.CQAuth){
  const notReady = async () => { const e = new Error('Still connecting to Firebase — try again in a moment. If this keeps showing, open the site through a local web server (e.g. VS Code Live Server) instead of double-clicking index.html.'); e.code = 'cq/not-ready'; throw e; };
  window.CQAuth = {configured:false, ready:false, signInGoogle:notReady, signInGithub:notReady, signUpEmail:notReady, signInEmail:notReady, resetPassword:notReady, signOut:async()=>{}, loadProgress:notReady, saveProgress:notReady, fetchLeaderboard:notReady, countPlayers:notReady, countAbove:notReady};
}
let currentUser = null;      // {uid, displayName, email, photoURL} while signed in, otherwise null (guest)
let pendingCase = null;      // locked case a guest tried to open — opened after they sign in
let syncPromise = null, syncedUid = null;

/* ---------- scoring helpers ---------- */
function caseById(id){ return sqlCases[id] || bugCases[id]; }
function totalEarned(){
  return Object.keys(progress).reduce((sum, id)=>{
    const p = progress[id], c = caseById(id);
    if(!p || !p.completed || !c) return sum;
    return sum + Math.min(typeof p.earned === 'number' ? p.earned : c.xp, maxFor(c));
  }, 0);
}
function solvedCount(){ return Object.keys(progress).filter(id => progress[id] && progress[id].completed && caseById(id)).length; }
function totalCases(){ return Object.values(sqlCases).concat(Object.values(bugCases)).filter(c => !c.disabled).length; }
function rankInfo(x){
  let i = 0; RANKS.forEach((r,k)=>{ if(x >= r[0]) i = k; });
  const cur = RANKS[i], next = RANKS[i+1];
  return {title:cur[1], pct: next ? Math.round((x - cur[0]) / (next[0] - cur[0]) * 100) : 100};
}
function mergeProgress(a, b){
  const out = Object.assign({}, a);
  Object.keys(b || {}).forEach(id=>{
    const x = out[id], y = b[id];
    if(!y || !y.completed) return;
    if(!x || !x.completed || (y.earned || 0) > (x.earned || 0)) out[id] = y;
  });
  return out;
}
function readJSON(key){ try{ return JSON.parse(localStorage.getItem(key) || '{}') || {}; }catch(e){ return {}; } }
function writeJSON(key, v){ try{ localStorage.setItem(key, JSON.stringify(v)); }catch(e){} }

/* ---------- progress persistence: guests -> this browser, accounts -> Firestore ---------- */
function persistProgress(){
  if(currentUser){
    writeJSON('cq_progress_' + currentUser.uid, progress);
    saveStatsLocal();
    if(window.CQAuth && CQAuth.configured){
      const user = currentUser, snapshot = JSON.parse(JSON.stringify(progress));
      CQAuth.saveProgress(user, snapshot, {xp: totalEarned(), sqlXp: earnedFor('sql'), bugXp: earnedFor('bug'), solved: solvedCount()}, JSON.parse(JSON.stringify(learnerStats)))
        .catch(err => console.warn('CaseQuery: could not sync progress to Firestore', err));
    }
  }else{
    writeJSON(GUEST_KEY, progress);
    saveStatsLocal();
  }
}
function syncUser(user){
  currentUser = user;
  if(syncedUid === user.uid && syncPromise) return syncPromise;
  syncedUid = user.uid;
  syncPromise = (async ()=>{
    // keep whatever they already did: cached copy + anything earned as a guest on this browser
    progress = mergeProgress(readJSON('cq_progress_' + user.uid), readJSON(GUEST_KEY));
    learnerStats = mergeStats(readJSON('cq_stats_' + user.uid), readJSON('cq_stats_guest'));
    refreshChrome(currentScreen());
    try{
      const remote = await CQAuth.loadProgress(user.uid);
      progress = mergeProgress(progress, remote.progress || {});
      learnerStats = mergeStats(learnerStats, remote.stats || {});
    }
    catch(err){ console.warn('CaseQuery: could not load saved progress', err); }
    persistProgress();
    loadRemoteContent();
    refreshChrome(currentScreen());
  })();
  return syncPromise;
}
window.addEventListener('cq-auth-state', e=>{
  const user = e.detail && e.detail.user;
  if(user && user.disabled){
    // an instructor switched this account off: no play, no saving
    try{ CQAuth.signOut(); }catch(err){}
    toast('This account has been disabled by an instructor. Please contact your teacher.', 'bad');
    return;
  }
  if(user){ syncUser(user); }
  else if(currentUser){
    currentUser = null; syncedUid = null; syncPromise = null;
    progress = readJSON(GUEST_KEY);
    learnerStats = Object.assign({cases:{}, concepts:{}}, readJSON('cq_stats_guest'));
    if(currentScreen() === 'teacher') go('login');
    refreshChrome(currentScreen());
  }else{
    loadRemoteContent();
    refreshChrome(currentScreen());
  }
});

/* ---------- guest gating ---------- */
const isStaff = () => !!currentUser && (currentUser.role === 'teacher' || currentUser.role === 'admin');
const isAdmin = () => !!currentUser && currentUser.role === 'admin';
const roleLabel = r => ({admin:'Administrator', teacher:'Teacher'}[r] || 'Learner');
function needsAccount(id){ return !currentUser && !GUEST_FREE_CASES.includes(Number(id)); }
function isBugUnlocked(id){
  if(!LOCK_BUG_CASES) return true;
  const i = BUG_ORDER.indexOf(id);
  if(i <= 0) return true;
  const prev = progress[BUG_ORDER[i-1]];
  return !!(prev && prev.completed);
}
function showAuthGate(id){
  pendingCase = id;
  openAuth('register', caseById(id));
}

/* ---------- design tokens for the two tracks ---------- */
const TRACKS = {
  sql: {
    name:'SQL Detective', crumb:'DATABASE DIVISION', tag:'Follow the records. Connect the evidence. Close the case.',
    cls:'t-sql', file:'evidence.sql',
    cols:{Easy:'SELECT / FILTER / DISCOVER', Medium:'JOIN / CORRELATE / RECONSTRUCT', Hard:'DEDUCE / VERIFY / CLOSE'}
  },
  bug: {
    name:'Bug Hunter', crumb:'DEBUGGING DIVISION', tag:'Trace the failure. Patch the vulnerability. Secure the system.',
    cls:'t-bug', file:'AuthCheck.java',
    cols:{Easy:'ISOLATE / REPRODUCE / PATCH', Medium:'TRACE / DIAGNOSE / VALIDATE', Hard:'REVERSE / CONTAIN / SECURE'}
  }
};
// topic line + estimated minutes shown on each case card
const CASE_META = {
  401:['SELECT · WHERE · ORDER BY', 15], 402:['JOIN · DATE FUNCTIONS', 25],
  501:['JAVA · LOGIC ERRORS', 15], 502:['JAVA · ARRAYS · LOOPS', 20], 503:['JAVA · NULL SAFETY', 25],
  504:['JAVA · LOOPS · COUNTERS', 30], 505:['JAVA · RESOURCE LEAKS', 40], 506:['JAVA · CONCURRENCY', 45]
};
const DIFFS = ['Easy','Medium','Hard'];
const DIFF_ICON = {
  Easy:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  Medium:'<path d="M12 11c0 3-1 5-3 7M12 11a4 4 0 0 0-8 0c0 2 .5 3.5 1.5 5M12 11a4 4 0 0 1 8 0c0 3-1 6-2.5 8M12 7a8 8 0 0 0-8 4"/>',
  Hard:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>'
};
const I = {
  home:'<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  folder:ICON_FOLDER, help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/>',
  db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/>',
  bug:'<rect x="8" y="7" width="8" height="12" rx="4"/><path d="M9 7a3 3 0 0 1 6 0M4 13h4M16 13h4M5 7l3 3M19 7l-3 3M5 19l3-3M19 19l-3-3"/>',
  chart:'<path d="M3 3v18h18"/><path d="M7 15l4-6 3 3 5-8"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V22h16"/>',
  cog:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  lock:ICON_LOCK, check:'<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>', circle:'<circle cx="12" cy="12" r="9"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', arrow:'<path d="M7 17L17 7M8 7h9v9"/>', search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  term:'<path d="M5 8l4 4-4 4M12 16h7"/>', crown:'<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>', medal:'<circle cx="12" cy="15" r="6"/><path d="M8.5 3L12 9l3.5-6M12 12v6"/>',
  gauge:'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', trend:'<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>'
};
const ic = (name, size) => `<svg class="icon" width="${size||16}" height="${size||16}" viewBox="0 0 24 24">${I[name]}</svg>`;

// Locked placeholders so each SQL tier shows a full row of files (these have no gameplay yet)
const SQL_SOON = [
  {num:'#409', title:'The Last Transaction', difficulty:'Hard', xp:300, desc:'A network of false identities hides one final transfer. Connect the records.', meta:'MULTI-STEP SUBQUERIES', min:50}
];
let dashTrack = 'sql';
let dashFilter = {q:'', status:'all'};

function metaFor(c){
  const m = CASE_META[c.id];
  return m || [c.metaLine || (CASE_INFO[c.id] && CASE_INFO[c.id].meta) || '', c.minutes || 20];
}
const storyOrder = c => (STORY[c.id] && STORY[c.id].ch) || 99;
function trackCases(kind){
  const real = Object.values(kind === 'sql' ? sqlCases : bugCases).filter(c => !c.disabled)
    .sort((a, b) => storyOrder(a) - storyOrder(b) || a.id - b.id)
    .map(c => { const m = metaFor(c); return Object.assign({}, c, {kind, meta:m[0], min:m[1]}); });
  const soon = kind === 'sql' ? SQL_SOON.map(c => Object.assign({}, c, {kind, soon:true})) : [];
  return real.concat(soon);
}
function earnedFor(kind){
  const set = kind === 'sql' ? sqlCases : bugCases;
  return Object.keys(progress).reduce((sum, id) => {
    const p = progress[id], c = set[id];
    return (!p || !p.completed || !c) ? sum : sum + Math.min(typeof p.earned === 'number' ? p.earned : c.xp, maxFor(c));
  }, 0);
}
function caseState(c){
  if(c.soon) return {key:'soon', label:'Coming soon', icon:'clock', action:'Not yet released', lock:true};
  const done = !!(progress[c.id] && progress[c.id].completed);
  if(needsAccount(c.id)) return {key:'locked', label:'Locked', icon:'lock', action:'Log in to unlock', lock:true, click:`showAuthGate(${c.id})`};
  if(c.kind === 'bug' && !isBugUnlocked(c.id)){
    const prev = bugCases[BUG_ORDER[BUG_ORDER.indexOf(c.id) - 1]];
    return {key:'locked', label:'Locked', icon:'lock', action:'Close ' + prev.title, lock:true};
  }
  if(!done){
    const tu = tierUnlock(c.kind, c.difficulty);              // difficulty opens gradually (adaptive.js)
    if(!tu.open) return {key:'locked', label:'Locked', icon:'lock', action:tu.need, lock:true};
  }
  const open = `startCase('${c.kind}', ${c.id})`;
  return done ? {key:'closed', label:'Closed', icon:'check', action:'Replay case', click:open}
              : {key:'available', label:'Available', icon:'circle', action:'Open case file', click:open};
}
const SQL_KW = /\b(SELECT|FROM|WHERE|LIMIT|JOIN|GROUP BY|ORDER BY)\b/g;
// Preview shown on the "active file" card: real opening lines of the case (never the buggy line / the answer)
function previewHTML(c){
  if(c.kind === 'bug' && c.code){
    const secret = (c.bugs || []).map(b => b.at).filter(Boolean);
    const lines = c.code.filter(l => l.trim() && !secret.some(a => l.includes(a))).slice(0, 4).map(l => l.replace(/^ {0,4}/, ''));
    return esc(lines.join('\n')).replace(/\b[A-Za-z_]+\b/g, w => JAVA_KW.has(w) ? `<span class="kw">${w}</span>` : w);
  }
  const tbl = (c.schema && c.schema[0] && c.schema[0].name) || 'evidence';
  return esc(`SELECT *\nFROM ${tbl}\nLIMIT 5;`).replace(SQL_KW, '<span class="kw">$1</span>');
}

/* ---------- shell: top bar + sidebar shared by dashboard / progress / leaderboard ---------- */
function topHTML(screen){
  return `<div class="logo" onclick="go('dashboard')"><span class="logo-mark">::CQ</span><span class="logo-name">CASEQUERY</span></div>
    <nav class="cq-nav" aria-label="Primary">
      <button onclick="go('landing')">${ic('home',14)}Home</button>
      <button class="${screen==='dashboard'?'on':''}" onclick="go('dashboard')">${ic('folder',14)}Cases</button>
      <button disabled title="Coming soon">${ic('help',14)}Help</button>
    </nav>
    <div class="cq-top-right">
      <div class="xp-meter"><span class="rank mono">Recruit</span>
        <div class="xp-bar-row"><div class="xp-track"><div class="xp-fill"></div></div><span class="xp-val mono">0 XP</span></div></div>
      <div class="user-slot"></div>
    </div>`;
}
function sideHTML(screen){
  const trk = (k, icon) => `<button class="side-item ${TRACKS[k].cls} ${screen==='dashboard' && dashTrack===k ? 'on' : ''}" onclick="setTrack('${k}')">${ic(icon)}<span>${TRACKS[k].name}</span>${screen==='dashboard' && dashTrack===k ? '<i class="dot"></i>' : ''}</button>`;
  const nav = (id, icon, label) => `<button title="${label}" aria-label="${label}" class="side-item ${screen===id?'on t-sql':''}" onclick="go('${id}')">${ic(icon)}<span>${label}</span>${screen===id?'<i class="dot"></i>':''}</button>`;
  const rank = rankInfo(totalEarned()).title;
  return `<div class="side-group"><div class="side-label mono">INVESTIGATION TRACKS</div>${trk('sql','db')}${trk('bug','bug')}</div>
    <div class="side-rule"></div>
    <div class="side-group">${isStaff() ? nav('teacher','shield','Teacher dashboard') : ''}${nav('profile','chart','My progress')}${nav('leaderboard','trophy','Leaderboard')}
      <button class="side-item" disabled title="Coming soon">${ic('book')}<span>Field manual</span></button>
      <button class="side-item" disabled title="Coming soon">${ic('cog')}<span>Settings</span></button></div>
    <div class="side-spacer"></div>
    <div class="clearance"><span class="clr-ic">${ic('shield',18)}</span><b>${esc(rank)} clearance</b><p>Every closed case brings you closer to the truth.</p></div>
    <div class="secure mono"><i class="dot"></i>SECURE CONNECTION</div>`;
}
function renderShell(screen){
  const root = document.getElementById('screen-' + screen);
  if(!root) return;
  const top = root.querySelector('[data-shell="top"]'), side = root.querySelector('[data-shell="side"]');
  if(top) top.innerHTML = topHTML(screen);
  if(side) side.innerHTML = sideHTML(screen);
}
function setTrack(k){ dashTrack = k; go('dashboard'); }

/* ---------- dashboard ---------- */
function caseCardHTML(c, st, isNext){
  const t = TRACKS[c.kind];
  const chip = `<span class="chip ${st.key}${isNext?' next':''}">${isNext && st.key==='available' ? '<i class="pulse"></i>Up next' : ic(st.icon,12) + st.label}</span>`;
  const body = `<div class="cc-top mono"><span>CASE ${c.num}</span>${chip}</div>
    <h4 class="cc-title">${esc(c.title)}</h4><p class="cc-desc">${esc(c.desc)}</p>
    <div class="cc-meta mono"><span>${esc(c.meta)}</span><span>${c.min} MIN</span></div>
    <div class="cc-foot"><span class="cc-xp mono">+${c.xp} XP</span><span class="cc-act">${esc(st.action)}${st.lock ? ic('lock',12) : ic('arrow',12)}</span></div>`;
  const cls = `case2 ${t.cls} ${st.key}${isNext?' next':''}`;
  return st.click
    ? `<button class="${cls}" onclick="${st.click}">${body}</button>`
    : `<div class="${cls}" aria-disabled="true">${body}</div>`;
}
function nextCase(kind){
  return trackCases(kind).find(c => { const s = caseState(c); return s.key === 'available'; }) || null;
}
function renderDashCases(){
  const kind = dashTrack, next = nextCase(kind), all = trackCases(kind);
  const q = dashFilter.q.trim().toLowerCase();
  const shown = all.filter(c => {
    const st = caseState(c).key;
    const okStatus = dashFilter.status === 'all' || (dashFilter.status === 'locked' ? (st === 'locked' || st === 'soon') : st === dashFilter.status);
    const okQ = !q || (c.title + ' ' + c.num + ' ' + c.desc + ' ' + c.meta).toLowerCase().includes(q);
    return okStatus && okQ;
  });
  document.getElementById('dashCount').textContent = String(shown.length).padStart(2, '0') + ' FILES';
  document.getElementById('dashCols').innerHTML = DIFFS.map(d => {
    const list = all.filter(c => c.difficulty === d);
    const cards = list.filter(c => shown.includes(c)).map(c => caseCardHTML(c, caseState(c), next && next.id === c.id && !c.soon)).join('');
    return `<section class="tier"><header><h3><svg class="icon tier-ic" width="16" height="16" viewBox="0 0 24 24">${DIFF_ICON[d]}</svg>${d}</h3><span class="mono">${String(list.length).padStart(2,'0')}</span></header>
      <div class="tier-sub mono">${TRACKS[kind].cols[d]}</div>${cards || '<div class="tier-empty mono">No matching files</div>'}</section>`;
  }).join('');
}
function renderDashboard(){
  const kind = dashTrack, T = TRACKS[kind], all = trackCases(kind);
  const closed = all.filter(c => caseState(c).key === 'closed').length;
  const pct = Math.round(closed / all.length * 100);
  const next = nextCase(kind);
  const active = next || all.find(c => !c.soon);
  const activeDone = !next;
  const other = kind === 'sql' ? 'bug' : 'sql';
  const guest = currentUser ? '' : `<div class="guest-note2"><div><b>You're playing as a guest</b><span>The intro cases are free. Create an account to unlock every case, save your progress and get ranked.</span></div>
    <div><button class="btn2 ghost" onclick="openAuth('login')">Log in</button><button class="btn2 solid" onclick="openAuth('register')">Sign up</button></div></div>`;
  const upcoming = all.filter(c => caseState(c).key !== 'closed' && c.num !== active.num).sort((x, y) => x.xp - y.xp)[0];
  const nextName = upcoming ? upcoming.title : '—';
  document.getElementById('dashMain').innerHTML = `<div class="${T.cls}">
    ${guest}
    <div class="crumb mono">CASE FILES / ${T.crumb}</div>
    <div class="dash-head">
      <div><h1 class="dash-title">${T.name}</h1><p class="dash-tag">${T.tag}</p></div>
      <div class="seg" role="tablist">
        <button class="${kind==='sql'?'on t-sql':''}" onclick="setTrack('sql')">${ic('db',14)}SQL Detective</button>
        <button class="${kind==='bug'?'on t-bug':''}" onclick="setTrack('bug')">${ic('bug',14)}Bug Hunter</button>
      </div>
    </div>
    <div class="hero2">
      <div class="active-file">
        <div class="af-copy">
          <span class="mono af-eyebrow"><i class="dot"></i>${activeDone ? 'ALL AVAILABLE FILES CLOSED' : 'ACTIVE FILE / CASE ' + active.num + (STORY[active.id] ? ' · CHAPTER ' + STORY[active.id].ch : '')}</span>
          <h2>${esc(active.title)}</h2><p>${esc(active.desc)}</p>${STORY[active.id] ? `<p class="af-hook">“${esc(STORY[active.id].hook)}”</p>` : ''}
          <div class="af-actions"><button class="btn2 track" onclick="startCase('${active.kind}', ${active.id})">${activeDone ? 'Replay investigation' : (closed === 0 ? 'Start investigation' : 'Continue investigation')} &rarr;</button>
            <span class="mono af-note">${active.difficulty.toUpperCase()} &middot; UP TO ${maxFor(active)} XP &middot; ${active.min} MIN</span></div>
        </div>
        <div class="term"><div class="term-top mono"><span>${active.kind==='bug' ? esc(active.file || T.file) : T.file}</span>${ic('term',13)}</div>
          <pre class="mono">${previewHTML(active)}</pre><div class="term-saved mono">${ic('check',11)} WORKSPACE SAVED</div></div>
      </div>
      <div class="track-card">
        <div class="tc-top mono"><span>TRACK PROGRESS</span>${ic('gauge',14)}</div>
        <div class="tc-big"><b>${closed}</b><span>/ ${all.length} cases closed</span></div>
        <div class="bar2"><i style="width:${pct}%"></i></div>
        <div class="tc-row mono"><span class="tc-xp">${earnedFor(kind)} TRACK XP</span><span>${pct}%</span></div>
        <div class="tc-next">Next: ${esc(nextName)}</div>
      </div>
    </div>
    ${coachHTML()}
    ${evidenceHTML(kind)}
    <div class="mission-head">
      <h3>Mission assignments <span class="mono" id="dashCount"></span></h3>
      <div class="tools">
        <label class="search">${ic('search',14)}<input id="dashSearch" type="text" placeholder="Search case files..." value="${esc(dashFilter.q)}" oninput="dashFilter.q=this.value;renderDashCases()"><kbd class="mono">/</kbd></label>
        <select class="select2" onchange="dashFilter.status=this.value;renderDashCases()" aria-label="Filter by status">
          ${[['all','All statuses'],['available','Available'],['closed','Closed'],['locked','Locked']].map(o => `<option value="${o[0]}" ${dashFilter.status===o[0]?'selected':''}>${o[1]}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="tiers" id="dashCols"></div>
    <div class="dash-foot"><span>${ic('help',14)} Need a lead? Read the ${kind==='sql'?'SQL':'debugging'} field manual. <u>Open manual &#8599;</u></span>
      <span class="mono">${currentUser ? 'PROGRESS SYNCED // ' + esc((currentUser.displayName || 'AGENT').toUpperCase().replace(/\s+/g,'_')) : 'PROGRESS SAVED ON THIS DEVICE // GUEST'}</span></div>
  </div>`;
  renderDashCases();
}
document.addEventListener('keydown', e => {
  if(e.key === '/' && currentScreen() === 'dashboard' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')){
    const s = document.getElementById('dashSearch'); if(s){ e.preventDefault(); s.focus(); }
  }
});

/* ---------- header chrome: XP, rank, user chip ---------- */
function currentScreen(){
  const el = document.querySelector('.screen.active');
  return el ? el.id.replace('screen-', '') : 'landing';
}
function userInitial(u){ return esc(((u && u.displayName) || 'A').trim().charAt(0).toUpperCase() || 'A'); }
function avatarHTML(u){
  return u && u.photoURL
    ? `<img class="avatar-img" src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar-initial">${userInitial(u)}</span>`;
}
function renderUserSlots(){
  document.querySelectorAll('.user-slot').forEach(slot=>{
    if(currentUser){
      const name = esc(currentUser.displayName || 'Agent');
      slot.innerHTML = `<div class="user-chip">
        <button class="avatar user-avatar" onclick="toggleUserMenu(event)" aria-haspopup="true" aria-label="Account menu" title="${name}">${avatarHTML(currentUser)}</button>
        <div class="user-menu" hidden>
          <div class="um-name">${name}</div><div class="um-mail">${esc(currentUser.email || '')}</div><div class="um-role mono">${esc(roleLabel(currentUser.role).toUpperCase())}</div>
          ${isStaff() ? `<button onclick="go('teacher')">Teacher dashboard</button>` : ''}
          <button onclick="go('profile')">My profile</button>
          <button onclick="go('leaderboard')">Leaderboard</button>
          <button onclick="signOutUser()">Sign out</button>
        </div></div>`;
    }else{
      slot.innerHTML = `<div class="guest-actions"><button class="btn btn-secondary btn-sm" onclick="openAuth('login')">LOG IN</button>` +
        (slot.dataset.guest === 'login' ? '' : `<button class="btn btn-primary btn-sm" onclick="openAuth('register')">SIGN UP</button>`) + `</div>`;
    }
  });
}
function toggleUserMenu(e){
  e.stopPropagation();
  const menu = e.currentTarget.parentElement.querySelector('.user-menu');
  const open = menu.hidden;
  document.querySelectorAll('.user-menu').forEach(m => { m.hidden = true; });
  menu.hidden = !open;
}
document.addEventListener('click', ()=>{ document.querySelectorAll('.user-menu').forEach(m => { m.hidden = true; }); });
async function signOutUser(){
  try{ await CQAuth.signOut(); }catch(err){ console.warn(err); }
  go('landing');
}
function renderProfile(){
  const r = rankInfo(xp);
  const nm = document.getElementById('profileName');
  if(nm) nm.textContent = currentUser ? (currentUser.displayName || 'Agent') : 'GUEST_AGENT';
  const rk = document.getElementById('profileRank'); if(rk) rk.textContent = r.title.toUpperCase();
  const sv = document.getElementById('profileSolved'); if(sv) sv.textContent = solvedCount() + '/' + totalCases();
  const av = document.getElementById('profileAvatar'); if(av) av.innerHTML = currentUser ? avatarHTML(currentUser) : '';
  const set = (id, html) => { const el = document.getElementById(id); if(el) el.innerHTML = html; };
  set('profileScore', scoreSummaryHTML());
  set('skillList', skillBarsHTML());
  set('badgeGrid', badgeGridHTML());
  set('profileAdvice', adviceListHTML());
}
function refreshChrome(id){
  if(!['sql','bug','complete'].includes(id) && typeof clearPreviews === 'function') clearPreviews();
  xp = totalEarned();
  if(['dashboard','profile','leaderboard','teacher'].includes(id)) renderShell(id);
  const r = rankInfo(xp);
  document.querySelectorAll('.xp-meter .xp-val').forEach(e => { e.textContent = xp.toLocaleString() + ' XP'; });
  document.querySelectorAll('.xp-meter .rank').forEach(e => { e.textContent = (currentUser ? '' : 'Guest · ') + r.title; });
  document.querySelectorAll('.xp-meter .xp-fill').forEach(e => { e.style.width = Math.max(4, r.pct) + '%'; });
  renderUserSlots();
  const hs = document.getElementById('heroStart'); if(hs) hs.textContent = currentUser ? 'OPEN DASHBOARD' : 'CONTINUE AS GUEST';
  const gn = document.getElementById('guestNote'); if(gn) gn.hidden = !!currentUser;
  if(id === 'dashboard') renderDashboard();
  if(id === 'leaderboard') renderLeaderboard();
  if(id === 'profile') renderProfile();
  if(id === 'teacher' && typeof renderTeacher === 'function') renderTeacher();
}

/* ---------- leaderboard (Firestore) ---------- */
let lbToken = 0;
let lbTab = 'overall', lbPage = 0, lbRows = [], lbStats = null;
const LB_FIELD = {overall:'xp', sql:'sqlXp', bug:'bugXp'};
const LB_PAGE = 8;
const num = n => (Number(n) || 0).toLocaleString('en-US');
const handle = s => esc(String(s || 'Agent').trim().replace(/\s+/g, '_').toUpperCase());
function lbAvatar(r){
  return r.photoURL ? `<span class="lb-av"><img src="${esc(r.photoURL)}" alt="" referrerpolicy="no-referrer"></span>`
                    : `<span class="lb-av">${esc(String(r.displayName || 'A').replace(/[^A-Za-z0-9]/g,'').slice(0,2).toUpperCase() || 'A')}</span>`;
}
function setLbTab(t){ lbTab = t; lbPage = 0; renderLeaderboard(); }
function setLbPage(p){ lbPage = p; paintLeaderboard(); }
function myScore(){
  return {xp: totalEarned(), sqlXp: earnedFor('sql'), bugXp: earnedFor('bug'), solved: solvedCount()};
}
async function renderLeaderboard(){
  const my = ++lbToken, root = document.getElementById('lbMain');
  const field = LB_FIELD[lbTab];
  paintLeaderboard('loading');
  if(!window.CQAuth || !CQAuth.configured){ paintLeaderboard('offline'); return; }
  try{
    if(syncPromise) await syncPromise.catch(()=>{});
    const mine = myScore();
    const [rows, total, higher] = await Promise.all([
      CQAuth.fetchLeaderboard(50, field),
      CQAuth.countPlayers().catch(() => null),
      currentUser ? CQAuth.countAbove(field, mine[field]).catch(() => null) : Promise.resolve(null)
    ]);
    if(my !== lbToken) return;
    lbRows = rows; lbStats = {total, rank: higher === null ? null : higher + 1};
    paintLeaderboard('ready');
  }catch(err){
    if(my !== lbToken) return;
    console.warn('CaseQuery: leaderboard failed', err);
    paintLeaderboard('error', err);
  }
}
function paintLeaderboard(state, err){
  const root = document.getElementById('lbMain');
  if(!root) return;
  state = state || 'ready';
  const field = LB_FIELD[lbTab], mine = myScore();
  const rank = lbStats && lbStats.rank;
  const me = currentUser
    ? `<div class="me-avatar">${avatarHTML(currentUser)}</div><div><b class="mono">${handle(currentUser.displayName)}</b><span>${esc(rankInfo(mine.xp).title)} &middot; Your agency standing</span></div>`
    : `<div class="me-avatar"><span class="avatar-initial">?</span></div><div><b class="mono">GUEST_AGENT</b><span>Log in to get ranked on the board</span></div>`;
  const stat = (label, val, cls) => `<div class="me-stat"><span class="mono">${label}</span><b class="${cls||''}">${val}</b></div>`;
  const head = `<div class="crumb mono">AGENCY NETWORK / GLOBAL STANDINGS</div>
    <div class="dash-head"><div><h1 class="dash-title">Leaderboard</h1><p class="dash-tag">The sharpest minds in the grid. Every solved case counts.</p></div>
      <div class="lb-live mono">${window.CQAuth && CQAuth.configured ? '<span><i class="dot"></i>LIVE RANKINGS</span>' : '<span class="off"><i class="dot"></i>OFFLINE</span>'}${lbStats && lbStats.total != null ? `<span class="dim">${num(lbStats.total)} ACTIVE AGENTS</span>` : ''}</div></div>
    <div class="me-card t-sql"><div class="me-id">${me}</div>
      <div class="me-stats">${stat('GLOBAL RANK', currentUser ? (rank ? '#' + num(rank) : '—') : '—', 'big')}${stat('TOTAL EXPERIENCE', num(mine.xp) + ' XP', 'green')}${stat('CASES CLOSED', mine.solved + '/' + totalCases(), '')}</div></div>
    <div class="lb-toolbar"><div class="seg lb-seg">
      <button class="${lbTab==='overall'?'on t-sql':''}" onclick="setLbTab('overall')">${ic('gauge',14)}Overall</button>
      <button class="${lbTab==='sql'?'on t-sql':''}" onclick="setLbTab('sql')">${ic('db',14)}SQL Detective</button>
      <button class="${lbTab==='bug'?'on t-bug':''}" onclick="setLbTab('bug')">${ic('bug',14)}Bug Hunter</button></div>
      <span class="mono lb-rankedby">RANKED BY ${lbTab==='overall'?'TOTAL XP':lbTab==='sql'?'SQL XP':'BUG XP'} &middot; ALL TIME</span></div>`;
  if(state !== 'ready'){
    const msg = {
      loading:'Loading rankings…',
      offline:'The online leaderboard is not connected yet. Add your Firebase web app config to <code>firebase-config.js</code> to turn it on.',
      error:`Could not load the leaderboard (${esc((err && (err.code || err.message)) || 'error')}). Check that Firestore is created and the security rules are published.`
    }[state];
    root.innerHTML = '<div class="t-sql">' + head + `<div class="lb-state">${msg}</div></div>`;
    return;
  }
  const podium = [0,1,2].map(i => {
    const r = lbRows[i];
    const icon = i === 0 ? 'crown' : 'medal';
    const lbl = ['Chief Investigator','Principal Analyst','Principal Analyst'][i];
    return r ? `<div class="pod p${i+1}"><span class="pod-ic">${ic(icon,18)}</span><span class="pod-n mono">0${i+1}</span>
        <div><b class="mono">${handle(r.displayName)}</b><small>${lbl}</small><strong class="mono">${num(r[field])}</strong></div><em class="mono">XP</em></div>`
      : `<div class="pod empty p${i+1}"><span class="pod-n mono">0${i+1}</span><div><b class="mono">—</b><small>Open seat</small><strong class="mono">0</strong></div><em class="mono">XP</em></div>`;
  }).join('');
  const rest = lbRows.slice(3);
  const pages = Math.max(1, Math.ceil(rest.length / LB_PAGE));
  lbPage = Math.min(lbPage, pages - 1);
  const slice = rest.slice(lbPage * LB_PAGE, (lbPage + 1) * LB_PAGE);
  const inList = currentUser && lbRows.some(r => r.uid === currentUser.uid);
  const row = (r, n, isMe) => `<div class="lb-tr ${isMe?'me':''}"><span class="rk mono">#${n}</span>
    <span class="ag">${isMe ? `<span class="lb-av">${avatarHTML(currentUser)}</span>` : lbAvatar(r)}<span><b class="mono">${handle(r.displayName)}${isMe?' <em class="you">YOU</em>':''}</b><small>${esc(rankInfo(Number(r.xp)||0).title)}</small></span></span>
    <span class="mono sqlx">${num(r.sqlXp)}</span><span class="mono bugx">${num(r.bugXp)}</span><span class="mono cl">${Number(r.solved)||0}</span><span class="mono tot">${num(r.xp)}</span></div>`;
  const body = slice.map((r, i) => row(r, 4 + lbPage * LB_PAGE + i, currentUser && r.uid === currentUser.uid)).join('') ||
    '<div class="lb-state small">No further agents ranked yet — close a case while logged in to claim a seat.</div>';
  const myRow = (currentUser && !inList && rank)
    ? `<div class="lb-gap mono">&middot;&middot;&middot;</div>` + row({displayName: currentUser.displayName, xp: mine.xp, sqlXp: mine.sqlXp, bugXp: mine.bugXp, solved: mine.solved}, num(rank), true) : '';
  const pager = `<div class="pager mono">${Array.from({length: pages}, (_, p) => `<button class="${p===lbPage?'on':''}" onclick="setLbPage(${p})">${String(p+1).padStart(2,'0')}</button>`).join('')}</div>`;
  root.innerHTML = '<div class="t-sql">' + head + `<div class="podium">${podium}</div>
    <div class="lb-table"><div class="lb-tr lb-th mono"><span>RANK</span><span>AGENT</span><span>SQL XP</span><span>BUG XP</span><span>CLOSED</span><span>TOTAL XP</span></div>${body}${myRow}
      <div class="lb-tfoot mono"><span>SHOWING TOP ${lbRows.length} OF ${lbStats && lbStats.total != null ? num(lbStats.total) : lbRows.length} AGENTS</span>${pager}</div></div>
    <div class="lb-foot"><span>XP is earned from case completions. Ties are broken by cases closed.</span><span class="mono">UPDATED JUST NOW</span></div></div>`;
}

/* ---------- login / register (full-page screens) ---------- */
let authBusy = false;
const $a = id => document.getElementById(id);
const PW_MIN = 12;   // matches the "Use 12+ characters with a number and a symbol" hint
function openAuth(mode, gateCase){
  if(!gateCase) pendingCase = null;
  const kind = mode === 'register' ? 'register' : 'login';
  ['login','register'].forEach(k => {
    const g = $a(k + 'Gate'); if(!g) return;
    g.hidden = !gateCase;
    if(gateCase) $a(k + 'GateText').innerHTML = `<b>${esc(gateCase.title)}</b> is locked for guests. Create a free account or log in to unlock more cases, save your progress and join the leaderboard.`;
    $a(k + 'Feedback').className = 'feedback';
  });
  go(kind);
  setTimeout(() => { const f = $a(kind === 'register' ? 'registerName' : 'loginEmail'); if(f) f.focus(); }, 30);
}
function closeAuth(){ pendingCase = null; go('dashboard'); }
function togglePass(id, btn){
  const el = $a(id), show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
}
function setAuthBusy(b){
  authBusy = b;
  document.querySelectorAll('.auth-submit, [data-auth-social]').forEach(el => { el.disabled = b; });
}
function authMsg(kind, msg, cls){ const f = $a(kind + 'Feedback'); f.textContent = msg; f.className = 'feedback show ' + (cls || 'bad'); }
function friendlyAuthError(err){
  const code = (err && err.code) || '';
  const map = {
    'cq/not-configured': err && err.message,
    'cq/not-ready': err && err.message,
    'cq/sdk-load-failed': err && err.message,
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/wrong-password': 'Incorrect email or password.',
    'auth/user-not-found': 'Incorrect email or password.',
    'auth/invalid-login-credentials': 'Incorrect email or password.',
    'auth/email-already-in-use': 'An account with that email already exists — try logging in instead.',
    'auth/account-exists-with-different-credential': 'An account with this email already exists using a different sign-in method. Log in with that method first.',
    'auth/weak-password': 'That password is too weak — use a longer one.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/popup-closed-by-user': 'The sign-in window was closed before it finished.',
    'auth/cancelled-popup-request': 'The sign-in window was closed before it finished.',
    'auth/popup-blocked': 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.',
    'auth/unauthorized-domain': 'This domain is not authorized in Firebase. Add it under Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled in the Firebase console yet.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/network-request-failed': 'Network error — check your connection and try again.'
  };
  return map[code] || ('Something went wrong' + (code ? ' (' + code + ')' : '') + '. Please try again.');
}
async function afterAuthSuccess(user){
  await syncUser(user);
  setAuthBusy(false);
  ['login','register'].forEach(k => { ['Pass','Pass2'].forEach(s => { const el = $a(k + s); if(el) el.value = ''; }); });
  const id = pendingCase; pendingCase = null;
  if(id){ if(sqlCases[id]) openSqlCase(id); else openBugCase(id); }
  else go(isStaff() ? 'teacher' : 'dashboard');
}
async function authSocial(provider, kind){
  if(authBusy) return;
  setAuthBusy(true); $a(kind + 'Feedback').className = 'feedback';
  try{
    const remember = kind === 'login' ? $a('loginRemember').checked : true;
    const user = provider === 'github' ? await CQAuth.signInGithub(remember) : await CQAuth.signInGoogle(remember);
    await afterAuthSuccess(user);
  }catch(err){ setAuthBusy(false); authMsg(kind, friendlyAuthError(err)); }
}
async function submitAuth(e, kind){
  e.preventDefault();
  if(authBusy) return false;
  const reg = kind === 'register';
  const name = reg ? $a('registerName').value.trim() : '';
  const email = $a(kind + 'Email').value.trim(), pass = $a(kind + 'Pass').value;
  if(reg && (name.length < 3 || name.length > 20)) return authMsg(kind, 'Agent alias must be 3–20 characters.'), false;
  if(!/^\S+@\S+\.\S+$/.test(email)) return authMsg(kind, 'Please enter a valid email address.'), false;
  if(reg){
    if(pass.length < PW_MIN || !/\d/.test(pass) || !/[^A-Za-z0-9]/.test(pass)) return authMsg(kind, `Password needs ${PW_MIN}+ characters with a number and a symbol.`), false;
    if(pass !== $a('registerPass2').value) return authMsg(kind, 'The two passwords do not match.'), false;
    if(!$a('registerTerms').checked) return authMsg(kind, 'Please accept the Terms of Service and Privacy Policy.'), false;
  }else if(!pass) return authMsg(kind, 'Enter your password.'), false;
  setAuthBusy(true);
  try{
    const user = reg ? await CQAuth.signUpEmail(name, email, pass) : await CQAuth.signInEmail(email, pass, $a('loginRemember').checked);
    await afterAuthSuccess(user);
  }catch(err){ setAuthBusy(false); authMsg(kind, friendlyAuthError(err)); }
  return false;
}
async function authReset(){
  const email = $a('loginEmail').value.trim();
  if(!/^\S+@\S+\.\S+$/.test(email)) return authMsg('login', 'Enter your email above first, then click “Forgot password?”.');
  try{ await CQAuth.resetPassword(email); authMsg('login', 'If an account exists for ' + email + ', a reset link is on its way.', 'good'); }
  catch(err){ authMsg('login', friendlyAuthError(err)); }
}

/* ---------- story engine (data lives in story.js) ---------- */
let storySeen = {};
try{ storySeen = JSON.parse(localStorage.getItem('cq_story_seen') || '{}') || {}; }catch(e){}
function markSeen(k){ storySeen[k] = 1; try{ localStorage.setItem('cq_story_seen', JSON.stringify(storySeen)); }catch(e){} }
function agentName(){ const n = (currentUser && currentUser.displayName) || ''; return n.trim().split(/\s+/)[0] || 'Rookie'; }
function storyText(t){ return t.replace(/\{agent\}/g, agentName()); }
function caseTitleOf(id){ const c = sqlCases[id] || bugCases[id]; return c ? c.title : ''; }
function actorHead(a){ return a.name ? `<b class="mono">${esc(a.name)}${a.tag ? `<em>${esc(a.tag)}</em>` : ''}</b>` : ''; }
function storyLogHTML(lines){
  return lines.map(l => { const a = STORY_ACTORS[l.who] || STORY_ACTORS.NARR; return `<div class="sline ${a.cls}">${actorHead(a)}<p>${esc(storyText(l.text))}</p></div>`; }).join('');
}

let ST = null;
const REDUCED_MOTION = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function playStory(o){
  const ov = document.getElementById('storyOverlay');
  if(ST) return;
  ST = {o, i:0, typing:null, prevFocus:document.activeElement};
  document.getElementById('storyTag').textContent = o.tag;
  document.getElementById('storyPlace').textContent = o.place;
  document.getElementById('storyTitle').textContent = o.title;
  document.getElementById('storyLog').innerHTML = '';
  ov.hidden = false; document.body.classList.add('story-open');
  storyAdvance();
}
function storyUpdateUI(){
  if(!ST) return;
  const n = ST.o.lines.length, btn = document.getElementById('storyNext');
  const more = ST.i < n;
  btn.textContent = ST.typing ? 'Skip text' : (more ? 'Continue ▸' : ST.o.cta);
  document.getElementById('storyHint').textContent = `${ST.i} / ${n}`;
  btn.focus({preventScroll:true});
}
function storyAdvance(){
  if(!ST) return;
  if(ST.typing){ ST.typing.finish(); return; }
  if(ST.i < ST.o.lines.length){ storyTypeLine(ST.o.lines[ST.i++]); }
  else storyClose();
}
function storyTypeLine(l){
  const log = document.getElementById('storyLog'), a = STORY_ACTORS[l.who] || STORY_ACTORS.NARR;
  const div = document.createElement('div'); div.className = 'sline ' + a.cls;
  div.innerHTML = actorHead(a) + '<p></p>'; log.appendChild(div);
  const p = div.querySelector('p'), full = storyText(l.text);
  const done = () => { p.textContent = full; log.scrollTop = log.scrollHeight; };
  if(REDUCED_MOTION){ done(); ST.typing = null; storyUpdateUI(); return; }
  let n = 0; const step = Math.max(1, Math.ceil(full.length / 70));
  const timer = setInterval(() => { n = Math.min(full.length, n + step); p.textContent = full.slice(0, n); log.scrollTop = log.scrollHeight; if(n >= full.length) finish(); }, 22);
  function finish(){ clearInterval(timer); done(); if(ST){ ST.typing = null; storyUpdateUI(); } }
  ST.typing = {finish};
  storyUpdateUI();
}
function storyClose(){
  if(!ST) return;
  if(ST.typing) ST.typing.finish();
  const o = ST.o, back = ST.prevFocus; ST = null;
  document.getElementById('storyOverlay').hidden = true; document.body.classList.remove('story-open');
  if(back && back.focus) try{ back.focus({preventScroll:true}); }catch(e){}
  if(o.onDone) o.onDone();
}
function storySkip(){ storyClose(); }
document.addEventListener('keydown', e => {
  if(!ST) return;
  if(e.key === 'Escape'){ e.preventDefault(); storySkip(); }
  else if(e.key === 'ArrowRight'){ e.preventDefault(); storyAdvance(); }
});
window.addEventListener('popstate', () => { if(ST){ ST.o.onDone = null; storyClose(); } });

function storyIntro(id, force){
  const s = STORY[id]; if(!s || s.soon) return;
  if(!force && storySeen[id + ':intro']) return;
  playStory({tag:`CASE #${id} · CHAPTER ${s.ch}`, place:`${s.place}  ·  ${s.time}`, title:caseTitleOf(id), lines:s.intro, cta:'Take the case ▸', onDone:() => markSeen(id + ':intro')});
}
function storyOutro(id){
  const s = STORY[id]; if(!s || s.soon || storySeen[id + ':outro']) return;
  playStory({tag:`CASE #${id} · CASE FILE UPDATE`, place:`${s.place}  ·  ${s.time}`, title:caseTitleOf(id), lines:s.outro, cta:'File the report ▸', onDone:() => markSeen(id + ':outro')});
}
function storyCardHTML(id){
  const s = STORY[id]; if(!s) return '';
  return `<div class="story-card"><div class="story-card-top mono"><span><i class="dot"></i>CHAPTER ${s.ch} · ${esc(s.time)}</span>
      <button onclick="storyIntro(${id}, true)">▶ Replay briefing</button></div>
    <div class="story-card-place mono">${esc(s.place)}</div><p class="story-card-hook">“${esc(s.hook)}”</p></div>`;
}
function renderEpilogue(id){
  const s = STORY[id], box = document.getElementById('completeStory');
  if(!box) return;
  if(!s || s.soon){ box.innerHTML = ''; return; }
  box.innerHTML = `<div class="ep-head mono">CASE FILE UPDATE · CHAPTER ${s.ch}</div>
    <div class="story-log static">${storyLogHTML(s.outro)}</div>
    <div class="ep-evidence"><span class="mono">NEW EVIDENCE</span><b>${esc(s.evidence.name)}</b><p>${esc(s.evidence.detail)}</p></div>
    <div class="ep-next"><span class="mono">NEXT LEAD</span><p>${esc(s.next)}</p></div>`;
}
function evidenceHTML(kind){
  const slots = trackCases(kind)
    .map(c => { const id = c.id || parseInt(String(c.num).slice(1), 10); return {id, soon:!!c.soon, s:STORY[id]}; })
    .filter(x => x.s).sort((a, b) => a.s.ch - b.s.ch);
  const got = slots.filter(x => !x.soon && progress[x.id] && progress[x.id].completed).length;
  const cells = slots.map((x, i) => {
    const n = String(i + 1).padStart(2, '0');
    if(!x.soon && progress[x.id] && progress[x.id].completed)
      return `<div class="ev got"><span class="ev-n mono">EVIDENCE ${n}</span><b>${esc(x.s.evidence.name)}</b><p>${esc(x.s.evidence.detail)}</p></div>`;
    return `<div class="ev"><span class="ev-n mono">EVIDENCE ${n}</span><i class="redact"></i><i class="redact short"></i>
      <p class="ev-hint mono">${x.soon ? 'CLASSIFIED · ' + esc(x.s.teaser) : 'SOLVE CASE #' + x.id + ' TO UNCOVER'}</p></div>`;
  }).join('');
  return `<div class="evidence"><div class="ev-title mono"><span>EVIDENCE BOARD</span><span>${got} / ${slots.length} COLLECTED</span></div><div class="ev-grid">${cells}</div></div>`;
}

/* ---------- feedback after a case ---------- */
const GRADE_MSG = {
  A:'Flawless detective work. You solved it cleanly.',
  B:'Strong work. A little more care and you will earn the full bonus.',
  C:'Case closed, with room to improve. Review the explanation below.',
  D:'You got there. Use the tutorial and try a replay for a better score.'
};
function feedbackHTML(kind, c, res, hints, wrong, newBadges){
  const lines = [`<p class="fb-grade"><b>${res.grade}</b> ${esc(GRADE_MSG[res.grade])}</p>`];
  if(hints > 0) lines.push(`<p>You used ${hints} hint${hints===1?'':'s'}. Each hint costs ${Math.round(SCORING.hintPenalty*100)}% of the base points. Try the Tutorial tab first next time.</p>`);
  if(wrong > 0) lines.push(`<p>${wrong} wrong submission${wrong===1?'':'s'} cost ${Math.round(SCORING.wrongPenalty*100)}% of the base points each. Check your result against the objectives before you submit.</p>`);
  if(hints === 0 && wrong === 0) lines.push('<p>No hints and no wrong submissions: you earned the flawless bonus.</p>');
  if(kind === 'bug' && c.bugs){
    const fixed = c.bugs.filter(b => b.explain);
    if(fixed.length) lines.push('<div class="fb-why"><b>What you fixed</b>' + fixed.map(b => `<p>Line ${b.line}: ${esc(b.explain)}</p>`).join('') + '</div>');
  }
  if(newBadges.length) lines.push('<div class="fb-badges">' + newBadges.map(id => { const b = BADGES.find(x => x.id === id); return `<span class="badge-chip">★ ${esc(b.name)}</span>`; }).join('') + '</div>');
  const adv = c.preview ? null : adaptiveAdvice()[0];
  if(adv) lines.push(`<div class="fb-next"><span>${esc(adv.text)}</span><button class="btn2 ghost" onclick="${adv.action}">${esc(adv.cta)}</button></div>`);
  return lines.join('');
}

/* ---------- tutorials, instructions, adaptive help ---------- */
function tutorialHTML(key){
  const t = TUTORIALS[key]; if(!t) return '';
  return `<div class="tut"><div class="tut-top mono">${t.track === 'sql' ? 'SQL' : 'JAVA'} TRAINING</div>
    <h4>${esc(t.title)}</h4><p class="tut-tag">${esc(t.tagline)}</p>
    ${t.body.map(p => `<p>${esc(p)}</p>`).join('')}
    <div class="tut-ex"><pre class="mono">${esc(t.example.code)}</pre><span>${esc(t.example.note)}</span></div>
    <h5>How to approach it</h5><ol>${t.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <p class="tut-warn"><b>Common mistake:</b> ${esc(t.mistake)}</p></div>`;
}
function tutorialPanelHTML(c){
  const html = conceptsOf(c).map(tutorialHTML).join('');
  return html || '<div class="case-brief-card"><p>No tutorial has been written for this case yet. Read the objectives and the reference or schema tab.</p></div>';
}
function openTutorial(key){
  openModal({title:'Detective training', wide:true, body:tutorialHTML(key), actions:[{label:'Back to the case', cls:'solid'}]});
}
function howToHTML(c){
  const steps = (CASE_INFO[c.id] && CASE_INFO[c.id].steps) || c.instructions || [];
  const ks = conceptsOf(c).filter(k => TUTORIALS[k]);
  if(!steps.length && !ks.length) return '';
  return `<div class="objectives-card"><h4>How to approach this case</h4>
    ${steps.length ? `<div class="obj-list">${steps.map((x, i) => `<div class="obj-item"><span class="obj-n">${i+1}.</span><span>${esc(x)}</span></div>`).join('')}</div>` : ''}
    ${ks.length ? `<div class="tut-links">${ks.map(k => `<button class="btn2 ghost" onclick="openTutorial('${k}')">${ic('book',14)} ${esc(tutorialTitle(k))}</button>`).join('')}</div>` : ''}</div>`;
}
function assistBoxHTML(kind){
  const c = kind === 'sql' ? activeSql : activeBug, open = kind === 'sql' ? sqlAssistOpen : bugAssistOpen;
  const txt = (CASE_INFO[c.id] && CASE_INFO[c.id].assist) || c.assist;
  if(!txt) return '';
  return `<div class="assist-box"><b>Detective’s Assist</b>${open
    ? `<p>${esc(txt)}</p><small>Free: this did not cost you any points.</small>`
    : `<p>You have had several wrong submissions. A free assist is available.</p><button class="btn2 solid" onclick="revealAssist('${kind}')">Reveal assist (no points lost)</button>`}</div>`;
}
function revealAssist(kind){
  if(kind === 'sql'){ sqlAssistOpen = true; renderSqlContent(); } else { bugAssistOpen = true; renderBugContent(true); }
}

/* ---------- case file: instructions, difficulty and scoring rules shown before every case ---------- */
function startCase(kind, id){
  if(needsAccount(id)){ showAuthGate(id); return; }
  openCaseFile(kind, id);
}
function openCaseFile(kind, id){
  const c = caseById(id); if(!c) return;
  const t = TIERS[c.difficulty], info = CASE_INFO[id] || {}, story = STORY[id];
  const base = baseFor(c), hp = Math.round(base * SCORING.hintPenalty), wp = Math.round(base * SCORING.wrongPenalty);
  const bonus = Math.round(base * SCORING.flawlessBonus), floor = Math.round(base * SCORING.floor);
  const clues = (info.clues && info.clues.length) ? info.clues
    : (c.schema ? c.schema.map(tb => tb.name + ': ' + tb.cols.length + ' columns') : (c.file ? [c.file + ': the source code', 'Console output showing the symptoms'] : []));
  const steps = info.steps || c.instructions || [];
  const ks = conceptsOf(c).filter(k => TUTORIALS[k]);
  const tu = tierUnlock(kind, c.difficulty);
  const body = `<div class="cf">
    <div class="cf-chips"><span class="badge ${t.badge}">${c.difficulty}</span><span class="badge ${kind === 'sql' ? 'badge-green' : 'badge-blue'}">${kind === 'sql' ? 'SQL' : 'JAVA'}</span>
      <span class="cf-chip mono">UP TO ${maxFor(c)} XP</span><span class="cf-chip mono">~${c.minutes || info.minutes || 20} MIN</span>${tu.fast ? '<span class="cf-chip mono fast">FAST-TRACKED BY YOUR RESULTS</span>' : ''}</div>
    ${story ? `<p class="cf-story"><span class="mono">CHAPTER ${story.ch} · ${esc(story.place)} · ${esc(story.time)}</span>“${esc(story.hook)}”</p>` : ''}
    <h5>The problem</h5><p>${esc(c.briefing || c.desc)}</p>
    ${clues.length ? `<h5>Clues you will have</h5><ul>${clues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <h5>Objectives</h5><ol>${(c.objectives || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    ${steps.length ? `<h5>How to approach it</h5><ol>${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${ks.length ? `<h5>Training</h5><div class="tut-links">${ks.map(k => `<button class="btn2 ghost" data-tut="${k}">${ic('book',14)} ${esc(tutorialTitle(k))}</button>`).join('')}</div>` : ''}
    <h5>How you are scored</h5>
    <p class="cf-score">${c.difficulty} cases are worth <b>${base}</b> points. Each hint costs <b>${hp}</b>. Each wrong submission costs <b>${wp}</b> (up to ${SCORING.wrongPenaltyCap}). Solve with no hints and no wrong submissions for a <b>+${bonus}</b> bonus. A solved case is always worth at least <b>${floor}</b>. Points are awarded once per case; a replay only counts if it beats your best score.</p>
  </div>`;
  openModal({title:'Case file ' + c.num + ' · ' + c.title, wide:true, body,
    onOpen: bg => bg.querySelectorAll('[data-tut]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.tut; closeModal(true); openTutorialThenFile(k, kind, id); })),
    actions:[{label:'Not now', cls:'ghost'},
             {label:'Start investigation ▸', cls:'solid', onClick:() => { closeModal(true); kind === 'sql' ? openSqlCase(id) : openBugCase(id); return false; }}]});
}
function openTutorialThenFile(key, kind, id){
  openModal({title:'Detective training', wide:true, body:tutorialHTML(key),
    actions:[{label:'Back to the case file', cls:'solid', onClick:() => { setTimeout(() => openCaseFile(kind, id), 0); }}]});
}

/* ---------- learner dashboard / profile widgets (all computed from real progress) ---------- */
function coachHTML(){
  const adv = adaptiveAdvice(), got = earnedBadges(), results = solvedResults();
  const avg = results.length ? results.reduce((sum, r) => sum + Math.min(1, r.ratio), 0) / results.length : null;
  const names = got.slice(-4).map(id => BADGES.find(b => b.id === id).name);
  return `<div class="coach">
    <div class="coach-card"><span class="mono coach-h">YOUR SCORE</span><b class="coach-big">${totalEarned().toLocaleString()} <small>XP</small></b>
      <span class="coach-sub">${esc(rankInfo(totalEarned()).title)} · ${solvedCount()}/${totalCases()} cases${avg === null ? '' : ' · avg grade ' + gradeFromRatio(avg)}</span></div>
    <div class="coach-card wide"><span class="mono coach-h">RECOMMENDED FOR YOU</span>
      ${adv.length ? adv.slice(0, 2).map(a => `<div class="coach-row"><span>${esc(a.text)}</span><button class="btn2 ghost" onclick="${a.action}">${esc(a.cta)}</button></div>`).join('') : '<span class="coach-sub">Close your first case and recommendations will adapt to how you play.</span>'}</div>
    <div class="coach-card"><span class="mono coach-h">BADGES</span><b class="coach-big">${got.length} <small>/ ${BADGES.length}</small></b>
      <span class="coach-sub">${names.length ? esc(names.join(' · ')) : 'None yet. Your first solved case earns one.'} <a class="coach-link" onclick="go('profile')">View all</a></span></div>
  </div>`;
}
function skillBarsHTML(){
  const m = conceptMastery();
  return m.length ? m.map(x => { const col = x.track === 'sql' ? 'green' : 'blue';
    return `<div class="skill-row"><div class="skill-top"><span>${esc(x.title)}</span><b style="color:var(--${col})">${x.pct}%</b></div>
    <div class="skill-track"><div class="skill-fill" style="width:${x.pct}%;background:var(--${col})"></div></div>
    <small class="skill-meta mono">${x.solved}/${x.total} cases${x.wrong ? ' · ' + x.wrong + ' wrong answers' : ''}</small></div>`; }).join('') : '<p class="empty-note">No data yet.</p>';
}
function badgeGridHTML(){
  const got = earnedBadges();
  return BADGES.map(b => { const on = got.includes(b.id);
    return `<div class="ach ${on ? 'unlocked' : 'locked'}"><svg class="icon" width="24" height="24" viewBox="0 0 24 24" ${on ? 'style="stroke:var(--green)"' : ''}><circle cx="12" cy="8" r="5"/><path d="M8 13l-2 8 6-3 6 3-2-8"/></svg><h5>${esc(b.name)}</h5><p>${esc(b.desc)}</p></div>`; }).join('');
}
function adviceListHTML(){
  const adv = adaptiveAdvice(), weak = weakConcepts();
  return (adv.length ? adv.map(a => `<div class="coach-row"><span>${esc(a.text)}</span><button class="btn2 ghost" onclick="${a.action}">${esc(a.cta)}</button></div>`).join('') : '<p class="empty-note">Solve a case to get recommendations.</p>')
    + (weak.length ? '<div class="weak-list"><b>Areas to improve</b>' + weak.map(w => `<p>${esc(tutorialTitle(w.key))}: ${w.wrong} wrong answers so far</p>`).join('') + '</div>' : '');
}
function scoreSummaryHTML(){
  const res = solvedResults();
  const avg = res.length ? res.reduce((sum, r) => sum + Math.min(1, r.ratio), 0) / res.length : null;
  const hints = res.reduce((sum, r) => sum + (r.p.hints || 0), 0), wrong = res.reduce((sum, r) => sum + (r.p.wrong || 0), 0);
  const row = (l, v) => `<div class="bd-row"><span>${l}</span><b class="mono">${v}</b></div>`;
  return row('Total points', totalEarned().toLocaleString()) + row('SQL Detective', earnedFor('sql').toLocaleString()) + row('Bug Hunter', earnedFor('bug').toLocaleString()) +
    row('Cases closed', solvedCount() + ' / ' + totalCases()) + row('Average grade', avg === null ? '—' : gradeFromRatio(avg)) +
    row('Hints used (closed cases)', hints) + row('Wrong submissions (closed cases)', wrong);
}

/* ================= INIT ================= */
// If you drop a photo named auth-hero.jpg next to index.html, it replaces the built-in illustration on login/register.
(function(){ const im = new Image(); im.onload = () => document.querySelectorAll('.auth-art').forEach(e => { e.style.display = 'none'; }); im.src = 'auth-hero.jpg'; })();
registerContent();
learnerStats = Object.assign({cases:{}, concepts:{}}, loadStatsLocal());
loadRemoteContent();
history.replaceState({id:'landing'}, '', '#landing');
show('landing');
