/* =====================================================================
   CASEQUERY — LEARNING CONTENT (data, so teachers/developers can read and edit it)

   SCORING          the one formula used by every case
   TUTORIALS        short detective-themed lessons (SQL and Java)
   CASE_INFO        per case: concepts, minutes, approach steps, clues, "Detective’s Assist"
   BUG_NOTES        per Java case and defect: why it fails + a nudge for wrong answers
   SQL_EVIDENCE     per SQL case: the expected query result the learner must reproduce
   EXTRA_SQL_CASES  the SQL cases added in this revision (#407, #408, #403)

   SQL expected results were produced by running reference queries on SQLite against the same data,
   with independently written queries agreeing.
   ===================================================================== */

const SCORING = {
  base:   { Easy:100, Medium:200, Hard:300 },   // points are decided by difficulty, never by the individual case
  hintPenalty:  0.15,   // each hint costs 15% of the base points (3 hints max)
  wrongPenalty: 0.10,   // each wrong submission costs 10% of the base points
  wrongPenaltyCap: 5,
  floor:  0.30,         // a solved case is always worth at least 30% of base
  flawlessBonus: 0.20,  // +20% for no hints and no wrong submissions
  gradeCuts: [['A', 1.0], ['B', 0.8], ['C', 0.55], ['D', 0]]
};

const TUTORIALS = {
  'sql-select': { title:'Reading the evidence room: SELECT and WHERE', track:'sql',
    tagline:'ECHO: “A database is an evidence room. SELECT is you walking in, WHERE is you asking for one specific box.”',
    body:['SELECT chooses which columns to show. FROM names the table. WHERE keeps only the rows that match a condition, so you see the clue instead of the whole room.',
          'Text values go in single quotes (status = \'missing\'). BETWEEN keeps values inside a range, which is perfect for times: login_time BETWEEN \'02:00:00\' AND \'04:00:00\'.'],
    example:{ code:"SELECT * FROM documents\nWHERE status = 'missing';", note:'Returns only the documents marked missing.' },
    steps:['Read the Schema tab to learn the table and column names.','Start with SELECT * and a WHERE that matches the clue in the story.','Add columns or conditions until you see only the evidence you need.'],
    mistake:'Forgetting the quotes around text, or writing = when you want a range (use BETWEEN).' },
  'sql-join': { title:'Connecting the dots: JOIN', track:'sql',
    tagline:'ECHO: “One table tells you a username. Another tells you a name. A JOIN is the string between the pins on your board.”',
    body:['A JOIN combines rows from two tables where a column matches. The matching column is the link between them, for example documents.last_accessed_by and staff.username.',
          'Write the link in ON. Add WHERE after the JOIN to keep only the rows you care about.'],
    example:{ code:"SELECT s.real_name\nFROM documents d\nJOIN staff s ON d.last_accessed_by = s.username\nWHERE d.status = 'missing';", note:'d and s are short nicknames (aliases) for the tables.' },
    steps:['Find the column that appears in both tables.','Write JOIN other_table ON table1.column = table2.column.','Filter with WHERE and pick the columns you want to show.'],
    mistake:'Joining on the wrong columns, which returns too many rows. A good join on this case returns very few.' },
  'sql-like': { title:'Searching statements: LIKE and DISTINCT', track:'sql',
    tagline:'ECHO: “Witnesses never use the exact words you expect. LIKE finds the word anywhere in the sentence.”',
    body:['LIKE searches text for a pattern. The % symbol means “anything”, so \'%courier%\' matches any statement that contains the word courier.','DISTINCT removes repeated results, so a witness who spoke twice is listed once.'],
    example:{ code:"SELECT DISTINCT witness\nFROM interviews\nWHERE statement LIKE '%courier%';", note:'Lists each witness who mentioned a courier, once.' },
    steps:['Pick the keyword from the story.','Wrap it in % on both sides inside LIKE.','Add DISTINCT if names repeat, then read the statements to decide who matters.'],
    mistake:'Writing LIKE \'courier\' with no % signs. That only matches the exact text “courier”.' },
  'sql-group': { title:'Following the money: GROUP BY and HAVING', track:'sql',
    tagline:'ECHO: “Single transfers prove nothing. Patterns do. GROUP BY gathers transfers by account; HAVING picks the suspicious groups.”',
    body:['GROUP BY puts rows with the same value into one group, and aggregate functions such as COUNT(*) and SUM(amount) summarize each group.','WHERE filters rows before grouping. HAVING filters the groups after they are counted: HAVING COUNT(*) >= 3.'],
    example:{ code:"SELECT to_account, COUNT(*), SUM(amount)\nFROM transfers\nGROUP BY to_account\nHAVING COUNT(*) >= 3;", note:'Shows only accounts that received three or more transfers.' },
    steps:['Decide what to group by (the receiving account).','Add COUNT or SUM to summarize each group.','Use HAVING to keep only the groups that look suspicious.'],
    mistake:'Using WHERE COUNT(*) >= 3. Counts exist only after grouping, so the condition must go in HAVING.' },
  'sql-subquery': { title:'Questions inside questions: subqueries', track:'sql',
    tagline:'ECHO: “Some answers need an answer first. Work out the average, then ask who beat it.”',
    body:['A subquery is a SELECT inside another query, wrapped in parentheses. It can produce a single value (AVG) or a list of values for IN and NOT IN.','Build it in layers: test the inner query on its own, then place it inside the outer one. Combine conditions with AND.'],
    example:{ code:"SELECT full_name FROM users\nWHERE user_id IN (\n  SELECT user_id FROM audit_logs\n  WHERE records > (SELECT AVG(records) FROM audit_logs)\n);", note:'Users whose records value is above the overall average.' },
    steps:['Write and test the innermost query first.','Wrap it in parentheses and use it in a WHERE condition.','Add the second condition (for example NOT IN) once the first works.'],
    mistake:'Writing the whole query at once. If it fails, you cannot tell which layer is wrong. Test each layer separately.' },
  'java-equals': { title:'Same text, different objects: == vs equals()', track:'bug',
    tagline:'ECHO: “Two keys can have identical teeth and still be two different keys. == asks if it is the same key. equals() compares the teeth.”',
    body:['For objects such as String, == checks whether both variables point to the very same object in memory. It does not compare the text inside.','Use a.equals(b) to compare content. Put the value you know is not null first (STORED.equals(input)) to avoid a NullPointerException.'],
    example:{ code:'String a = new String("x");\nString b = new String("x");\na == b        // false: different objects\na.equals(b)   // true: same text', note:'Both strings read “x”, yet == says false.' },
    steps:['Find where two objects are compared.','Ask: do I want the same object, or the same content?','Switch to equals() when you mean the same content.'],
    mistake:'Assuming == works for Strings because it sometimes does with string literals. It is not reliable for objects created at runtime.' },
  'java-loops': { title:'Walking the evidence trail: loop bounds', track:'bug',
    tagline:'ECHO: “A loop is a patrol route. Start at the wrong door or never turn around and the patrol breaks.”',
    body:['Array positions start at 0, so an array of length 5 has valid indexes 0 to 4. A loop condition like i <= length steps one past the end and throws ArrayIndexOutOfBoundsException. Use i < length.','A loop also needs its counter to move toward the stopping condition. If the condition says pass < 3, the counter must go up (pass++), not down.'],
    example:{ code:'for (int i = 0; i < logs.length; i++) {\n    scan(logs[i]);\n}', note:'Visits indexes 0 to length-1 and stops.' },
    steps:['Write down the first and last valid index.','Check that the loop starts and ends exactly there.','Check that the counter moves toward the end condition.'],
    mistake:'Using <= with length, or counting in the wrong direction.' },
  'java-null': { title:'The empty folder: null safety', track:'bug',
    tagline:'ECHO: “Opening a folder that is not there does not return an empty folder. It crashes the building.”',
    body:['null means “no object”. Calling a method on null, such as user.isEmpty(), throws NullPointerException.','Guard the call first: user != null && user.isEmpty() == false. Because && stops at the first false, the second part never runs on null.'],
    example:{ code:'if (user != null && !user.isEmpty()) {\n    grantAccess(user);\n}', note:'Checks for null before using the object.' },
    steps:['Find values that could be missing (parameters, lookups).','Add a null check before the method call.','Decide what the program should do for null (usually reject).'],
    mistake:'Putting the null check after the method call, or on the wrong variable.' },
  'java-math': { title:'Numbers that lie: integer division', track:'bug',
    tagline:'ECHO: “3 divided by 10 is 0.3, unless both numbers are ints. Then it is 0, and your alarm never rings.”',
    body:['When both operands are int, Java divides as integers and throws away the fraction: 3 / 10 is 0.','Make at least one side a double before dividing: (double) failed / total. Assigning to a double variable is not enough, because the division happens first.'],
    example:{ code:'int failed = 3, total = 10;\ndouble bad  = failed / total;          // 0.0\ndouble good = (double) failed / total; // 0.3', note:'The cast happens before the division.' },
    steps:['Find divisions where both sides are ints.','Cast one side to double.','Check any comparison that uses the result.'],
    mistake:'Casting the result instead of an operand: (double)(failed / total) is still 0.0.' },
  'java-resources': { title:'Leaving doors open: resources and collections', track:'bug',
    tagline:'ECHO: “Every file you open must be closed, and you cannot remove a folder from a drawer while you are flipping through it.”',
    body:['Streams and readers hold file handles. If the method returns or crashes before closing them, the handles leak. try-with-resources closes them automatically: try (BufferedReader r = ...) { ... }.','Removing items from a list inside a for-each loop throws ConcurrentModificationException. Use an Iterator and call iterator.remove(), or use list.removeIf(...).'],
    example:{ code:'try (BufferedReader r = new BufferedReader(new FileReader(path))) {\n    return r.readLine();\n}\n\nentries.removeIf(e -> e.isExpired());', note:'The reader closes itself; the list is changed safely.' },
    steps:['Find everything that is opened.','Wrap it in try-with-resources.','Never modify a collection while a for-each loop is reading it.'],
    mistake:'Closing the stream only on the happy path, so exceptions still leak it.' },
  'java-concurrency': { title:'Two hands in the same safe: race conditions', track:'bug',
    tagline:'ECHO: “If two agents check the balance at the same moment, both see enough money. Both withdraw. Now the vault is negative.”',
    body:['When threads share data, a check followed by an update can be interleaved: both threads pass the check before either updates. This is a race condition.','Make the check-and-update one atomic step with synchronized (or a lock) so only one thread runs it at a time. Also compare token objects with equals(), not ==.'],
    example:{ code:'public synchronized void withdraw(int amount) {\n    if (balance >= amount) {\n        balance -= amount;\n    }\n}', note:'Only one thread can be inside withdraw at a time.' },
    steps:['Find data that several threads touch.','Find any check-then-update sequence on it.','Protect the whole sequence with synchronized.'],
    mistake:'Synchronizing only the update and not the check that decides whether to update.' }
};

const DIAG_CONCEPT = { ref:'java-equals', aioobe:'java-loops', loop:'java-loops', npe:'java-null', intdiv:'java-math', overflow:'java-math',
  leak:'java-resources', cme:'java-resources', race:'java-concurrency', syntax:'java-loops' };

const CASE_INFO = {
  401: { concepts:['sql-select','sql-join'], minutes:15, meta:'SELECT · WHERE · JOIN',
    steps:['Open the Schema tab and read both tables: documents and staff.','In the SQL Workspace, use WHERE to find the document whose status is \'missing\'.','See which column says who touched it last, then JOIN it to staff to get a real name.','In Submit, send your query as evidence first, then file your accusation.'],
    clues:['documents: four files with their status and who last opened them','staff: usernames matched to real names and departments'],
    assist:'Detective’s Assist: JOIN staff ON documents.last_accessed_by = staff.username, and keep only the row WHERE documents.status = \'missing\'.',
    evidenceNudge:'The evidence is one record: the person who last opened the missing file. Filter with WHERE and JOIN the staff table to get the name.' },
  402: { concepts:['sql-select','sql-join'], minutes:25, meta:'BETWEEN · JOIN · IP MATCH',
    steps:['Read both tables in the Schema tab.','Filter system_audit_logs to logins between 02:00:00 and 04:00:00.','Note the IP address behind those logins.','JOIN (or filter) suspects on that IP to reveal the real person, then submit.'],
    clues:['system_audit_logs: every login with username, IP address and time','suspects: names, roles and the IP address each one uses'],
    assist:'Detective’s Assist: JOIN suspects ON system_audit_logs.ip_address = suspects.ip_address and add WHERE login_time BETWEEN \'02:00:00\' AND \'04:00:00\'.',
    evidenceNudge:'The evidence is the person (or IP address) behind the off-hours logins. Filter the times, then match the IP address to suspects.' },
  407: { concepts:['sql-like'], minutes:20, meta:'LIKE · DISTINCT · FILTERS',
    steps:['Read the interviews table in the Schema tab.','Search the statement column for the word courier with LIKE \'%courier%\'.','Add DISTINCT so each witness shows once.','Re-read the statements: who actually saw the courier? Submit evidence, then name them.'],
    clues:['interviews: seven witness statements with role and time logged'],
    assist:'Detective’s Assist: SELECT DISTINCT witness FROM interviews WHERE statement LIKE \'%courier%\' lists two witnesses. Only one describes watching the courier.',
    evidenceNudge:'Keep only the statements that mention the courier. Use LIKE with % on both sides of the word.' },
  408: { concepts:['sql-group'], minutes:30, meta:'GROUP BY · HAVING',
    steps:['Read the accounts and transfers tables in the Schema tab.','Group transfers by to_account and count them with COUNT(*).','Use HAVING COUNT(*) >= 3 to keep the accounts that receive money repeatedly.','Look the account up in accounts, submit evidence, then name the holder.'],
    clues:['transfers: ten payments between accounts','accounts: who holds each account and what kind it is'],
    assist:'Detective’s Assist: SELECT to_account, COUNT(*) FROM transfers GROUP BY to_account HAVING COUNT(*) >= 3, then match the account ID in accounts.',
    evidenceNudge:'Group the transfers by receiving account and keep only the group(s) with three or more transfers. That needs HAVING.' },
  403: { concepts:['sql-subquery'], minutes:45, meta:'SUBQUERIES · AGGREGATES',
    steps:['Read all three tables in the Schema tab.','First find the average export size: SELECT AVG(records) FROM audit_logs WHERE action = \'export\'.','Use that as a subquery to find exports larger than the average.','Exclude users found in export_approvals, join users for the name, submit evidence, then accuse.'],
    clues:['audit_logs: logins and exports with number of records','export_approvals: who had permission to export','users: usernames, full names and departments'],
    assist:'Detective’s Assist: SELECT full_name FROM users WHERE user_id IN (large exports) AND user_id NOT IN (SELECT user_id FROM export_approvals).',
    evidenceNudge:'Two conditions are needed: an export larger than the average, and no row in export_approvals. The result should be one person.' },
  501: { concepts:['java-equals'], minutes:15, meta:'JAVA · LOGIC ERRORS',
    steps:['Read the console output: what should the program print, and what does it print?','Find the line that decides whether the password matches.','Choose the line number and the diagnosis that fits what the line is doing.','Write the corrected line and deploy the patch.'],
    clues:['AuthCheck.java: the login service source','Console output showing ACCESS DENIED for the correct password'],
    assist:'Detective’s Assist: the defect is on the line that compares input to STORED_PASSWORD. Look at which operator it uses.' },
  502: { concepts:['java-loops'], minutes:20, meta:'JAVA · ARRAYS · LOOPS',
    steps:['Read the console output and note where the program stops.','Find the loop that walks the array.','Compare the loop condition to the last valid index.','Patch the loop and deploy.'],
    clues:['LogScanner.java: the log scanner source','Console output ending in an exception'],
    assist:'Detective’s Assist: the defect is in the for loop condition. An array of length n has valid indexes 0 to n-1.' },
  503: { concepts:['java-null'], minutes:25, meta:'JAVA · NULL SAFETY',
    steps:['Read the console output and find the exception type.','Find the line that uses the user value.','Ask what happens when that value is null.','Add the missing safeguard and deploy.'],
    clues:['SessionManager.java: the session check source','Console output showing a crash on an unknown token'],
    assist:'Detective’s Assist: the defect is the line that returns a result from the user value. Check null before calling a method on it.' },
  504: { concepts:['java-math','java-loops'], minutes:30, meta:'JAVA · MATH · LOOPS',
    steps:['Read the console: the alert never fires and the scan never ends. Two symptoms, two defects.','Find the line that calculates the failure ratio and check the types.','Find the scan loop and check which way its counter moves.','Patch each defect one at a time.'],
    clues:['BruteForceTracker.java: the tracker source','Console output showing a ratio of 0.0 and a scan that never finishes'],
    assist:'Detective’s Assist: one defect is the line that divides failed by total, the other is the loop whose counter moves the wrong way.' },
  505: { concepts:['java-resources'], minutes:40, meta:'JAVA · RESOURCE LEAKS',
    steps:['Read the console: one resource problem and one collection problem.','Find the method that opens a stream and decide where it should close.','Find the loop that removes entries while iterating.','Patch each defect one at a time.'],
    clues:['VaultReader.java: the vault reader source','Console output showing leaked handles and a crash during purge'],
    assist:'Detective’s Assist: one defect is where the reader returns without closing the stream, the other is the for-each loop that removes items while iterating.' },
  506: { concepts:['java-concurrency','java-equals'], minutes:45, meta:'JAVA · CONCURRENCY',
    steps:['Read the console: balances go negative and tokens fail to match.','Find the method that checks and updates the balance.','Find the helper that compares two tokens.','Patch each defect one at a time.'],
    clues:['TokenBank.java: the token bank source','Console output showing a negative balance'],
    assist:'Detective’s Assist: one defect is the unprotected check-then-update in withdraw, the other is how two tokens are compared.' }
};

const BUG_NOTES = {
  501: { ref:{ explain:'== on two String objects asks “are these the very same object?”, not “is the text the same?”. new String(...) creates a separate object, so the check was always false. equals() compares the text.', nudge:'Think about what == compares when both sides are objects, and which String method compares the text inside.' } },
  502: { aioobe:{ explain:'Valid indexes run from 0 to length-1. With i <= logs.length the last pass reads logs[length], which does not exist, so Java throws ArrayIndexOutOfBoundsException. i < logs.length stops one step earlier.', nudge:'For an array with 5 items, what is the last valid index? Compare it to the last value the loop reaches.' } },
  503: { npe:{ explain:'When user is null, calling user.isEmpty() throws NullPointerException. Checking user != null first (with &&) means the method is only called on a real object.', nudge:'What happens when you call a method on a variable that holds null? Where could that happen on this line?' } },
  504: { intdiv:{ explain:'failed and total are ints, so failed / total is integer division and the decimals are discarded (3 / 10 becomes 0). Casting one side to double first, (double) failed / total, keeps the fraction.', nudge:'Check the types on both sides of the division. What does Java do when both are int?' },
         loop:{ explain:'The loop runs while pass < 3, but pass-- moves it further below 3, so it never ends. pass++ moves toward the stopping condition.', nudge:'Which direction does the counter move, and which direction does the condition need it to go?' } },
  505: { leak:{ explain:'The stream is opened but the method returns without closing it, so the file handle leaks. try-with-resources (or a finally block) guarantees the stream is closed even when something fails.', nudge:'Follow the stream from the moment it is opened. Is there a path where it is never closed?' },
         cme:{ explain:'Removing from a list while a for-each loop is iterating it makes the iterator throw ConcurrentModificationException. Use an Iterator with iterator.remove(), or entries.removeIf(...).', nudge:'What is the loop doing to the list while it is reading it?' } },
  506: { race:{ explain:'Two threads can both pass the balance check before either subtracts, so the balance goes negative. Making withdraw synchronized turns the check and the update into one step that only one thread can run at a time.', nudge:'Imagine two threads entering this method at the same instant. What do they both see, and what do they both do?' },
         ref:{ explain:'The tokens are objects, so == compares references and identical tokens look different. equals() compares their content.', nudge:'Two tokens with the same value can still be different objects. Which operator asks whether they are the same object?' } }
};

/* SQL expected evidence.
     contains: every expected row’s values must appear inside one returned row, and at most maxRows rows may be returned
     exact:    the returned rows must equal the expected rows (any order, any column names)
     alt:      optional equivalent evidence (e.g. a username instead of a real name); matching any one is enough */
const SQL_EVIDENCE = {"401": {"expect": [["Diego Voss"]], "match": "contains", "maxRows": 1, "alt": [[["r.voss"]]]}, "402": {"expect": [["Kara Reyes"]], "match": "contains", "maxRows": 2, "alt": [[["10.0.4.15"]]]}, "407": {"expect": [["Priya Nair"]], "match": "contains", "maxRows": 3}, "408": {"expect": [["X-900"]], "match": "contains", "maxRows": 2, "alt": [[["Lantern Trust"]]]}, "403": {"expect": [["Eli Marsh"]], "match": "contains", "maxRows": 1, "alt": [[["e.marsh"]]]}};

const EXTRA_SQL_CASES = {
 "407": {
  "id": 407,
  "num": "#407",
  "title": "The Silent Witness",
  "difficulty": "Easy",
  "xp": 100,
  "desc": "One witness left a timestamp. Search the interviews for the missing lead.",
  "briefing": "The Blue Note interviews are on file: seven statements in all. A courier collected something from the building after hours, but only one witness saw it first-hand. Search the `interviews` table for statements that mention the courier, then work out who actually saw him.",
  "schema": [
   {
    "name": "interviews",
    "cols": [
     [
      "interview_id",
      "INT"
     ],
     [
      "witness",
      "VARCHAR"
     ],
     [
      "role",
      "VARCHAR"
     ],
     [
      "statement",
      "VARCHAR"
     ],
     [
      "logged_at",
      "TIME"
     ]
    ]
   }
  ],
  "tables": {
   "interviews": [
    {
     "interview_id": 1,
     "witness": "Alex Chen",
     "role": "Finance",
     "statement": "I left at six. The ledger was still on my desk.",
     "logged_at": "18:02:00"
    },
    {
     "interview_id": 2,
     "witness": "Mara Ibarra",
     "role": "Legal",
     "statement": "Nothing unusual. Contracts were locked away.",
     "logged_at": "18:40:00"
    },
    {
     "interview_id": 3,
     "witness": "Priya Nair",
     "role": "Night cleaner",
     "statement": "A courier waited by the loading dock after midnight. He took a heavy envelope.",
     "logged_at": "00:20:00"
    },
    {
     "interview_id": 4,
     "witness": "Tam Nguyen",
     "role": "HR",
     "statement": "I heard a courier had been booked, but I never saw one.",
     "logged_at": "09:10:00"
    },
    {
     "interview_id": 5,
     "witness": "Priya Nair",
     "role": "Night cleaner",
     "statement": "The courier wore a grey coat and left at 00:34.",
     "logged_at": "00:41:00"
    },
    {
     "interview_id": 6,
     "witness": "Owen Hale",
     "role": "Security",
     "statement": "Cameras on the dock were switched off at midnight.",
     "logged_at": "08:55:00"
    },
    {
     "interview_id": 7,
     "witness": "Dina Park",
     "role": "Bar staff",
     "statement": "We closed at one. I saw nobody.",
     "logged_at": "01:10:00"
    }
   ]
  },
  "relation": "",
  "culprit": {
   "username": "p.nair",
   "name": "Priya Nair"
  },
  "submit": {
   "title": "NAME YOUR WITNESS",
   "intro": "Type the name of the witness who saw the courier first-hand.",
   "placeholder": "e.g. Priya Nair"
  },
  "objectives": [
   "Find every statement that mentions the courier (hint: LIKE with % wildcards).",
   "Use DISTINCT so each witness is listed only once.",
   "Decide which witness saw the courier first-hand, and name them."
  ],
  "hints": [
   "Try: SELECT * FROM interviews WHERE statement LIKE '%courier%'",
   "Add DISTINCT to list each witness once: SELECT DISTINCT witness FROM interviews WHERE statement LIKE '%courier%'",
   "Two people mention the courier. Re-read their statements: who describes watching him, and who only heard about him?"
  ]
 },
 "408": {
  "id": 408,
  "num": "#408",
  "title": "The Missing Transfer",
  "difficulty": "Medium",
  "xp": 200,
  "desc": "Follow a chain of shell accounts to find where the stolen funds landed.",
  "briefing": "Blue Note moved money through a chain of shell companies. Ten transfers are on record. Ordinary accounts receive the odd small payment, but the stolen funds all end up in one place. Group the transfers by receiving account and find the account that receives money again and again.",
  "schema": [
   {
    "name": "accounts",
    "cols": [
     [
      "account_id",
      "VARCHAR"
     ],
     [
      "holder",
      "VARCHAR"
     ],
     [
      "kind",
      "VARCHAR"
     ]
    ]
   },
   {
    "name": "transfers",
    "cols": [
     [
      "transfer_id",
      "INT"
     ],
     [
      "from_account",
      "VARCHAR"
     ],
     [
      "to_account",
      "VARCHAR"
     ],
     [
      "amount",
      "INT"
     ],
     [
      "sent_at",
      "DATE"
     ]
    ]
   }
  ],
  "tables": {
   "accounts": [
    {
     "account_id": "A-101",
     "holder": "Blue Note Holdings",
     "kind": "Business"
    },
    {
     "account_id": "S-201",
     "holder": "Cobalt Services",
     "kind": "Shell"
    },
    {
     "account_id": "S-202",
     "holder": "Tern Consulting",
     "kind": "Shell"
    },
    {
     "account_id": "S-203",
     "holder": "Marlow Partners",
     "kind": "Shell"
    },
    {
     "account_id": "C-310",
     "holder": "Harbor Catering",
     "kind": "Business"
    },
    {
     "account_id": "C-311",
     "holder": "Lin Print Shop",
     "kind": "Business"
    },
    {
     "account_id": "X-900",
     "holder": "Lantern Trust",
     "kind": "Offshore"
    }
   ],
   "transfers": [
    {
     "transfer_id": 1,
     "from_account": "A-101",
     "to_account": "S-201",
     "amount": 40000,
     "sent_at": "2026-03-02"
    },
    {
     "transfer_id": 2,
     "from_account": "A-101",
     "to_account": "S-202",
     "amount": 35000,
     "sent_at": "2026-03-02"
    },
    {
     "transfer_id": 3,
     "from_account": "A-101",
     "to_account": "S-203",
     "amount": 30000,
     "sent_at": "2026-03-03"
    },
    {
     "transfer_id": 4,
     "from_account": "S-201",
     "to_account": "X-900",
     "amount": 38000,
     "sent_at": "2026-03-04"
    },
    {
     "transfer_id": 5,
     "from_account": "S-202",
     "to_account": "X-900",
     "amount": 33000,
     "sent_at": "2026-03-04"
    },
    {
     "transfer_id": 6,
     "from_account": "S-203",
     "to_account": "X-900",
     "amount": 29000,
     "sent_at": "2026-03-05"
    },
    {
     "transfer_id": 7,
     "from_account": "A-101",
     "to_account": "C-310",
     "amount": 1200,
     "sent_at": "2026-03-01"
    },
    {
     "transfer_id": 8,
     "from_account": "A-101",
     "to_account": "C-310",
     "amount": 900,
     "sent_at": "2026-03-03"
    },
    {
     "transfer_id": 9,
     "from_account": "A-101",
     "to_account": "C-311",
     "amount": 450,
     "sent_at": "2026-03-03"
    },
    {
     "transfer_id": 10,
     "from_account": "C-310",
     "to_account": "C-311",
     "amount": 300,
     "sent_at": "2026-03-04"
    }
   ]
  },
  "relation": "transfers.to_account = accounts.account_id",
  "culprit": {
   "username": "X-900",
   "name": "Lantern Trust"
  },
  "submit": {
   "title": "NAME THE ACCOUNT HOLDER",
   "intro": "Who holds the account where the stolen funds landed?",
   "placeholder": "e.g. Lantern Trust"
  },
  "objectives": [
   "Group the transfers by the receiving account (to_account).",
   "Use COUNT and HAVING to keep only accounts that received three or more transfers.",
   "Look the account up in accounts and name its holder."
  ],
  "hints": [
   "Start with: SELECT to_account, COUNT(*) FROM transfers GROUP BY to_account",
   "HAVING filters groups (WHERE filters rows): ... GROUP BY to_account HAVING COUNT(*) >= 3",
   "Take the account ID you found and look it up in the accounts table to get the holder’s name."
  ]
 },
 "403": {
  "id": 403,
  "num": "#403",
  "title": "The Data Breach",
  "difficulty": "Hard",
  "xp": 300,
  "desc": "Millions of records exposed. Reconstruct the trail through the audit logs.",
  "briefing": "Overnight, a huge export left the Blue Note data center. Exports happen all day, so size alone is not enough: the breach is an export that is larger than the average export and has no approval on file. Two conditions across three tables. Build the trail step by step with subqueries.",
  "schema": [
   {
    "name": "users",
    "cols": [
     [
      "user_id",
      "INT"
     ],
     [
      "username",
      "VARCHAR"
     ],
     [
      "full_name",
      "VARCHAR"
     ],
     [
      "department",
      "VARCHAR"
     ]
    ]
   },
   {
    "name": "audit_logs",
    "cols": [
     [
      "log_id",
      "INT"
     ],
     [
      "user_id",
      "INT"
     ],
     [
      "action",
      "VARCHAR"
     ],
     [
      "records",
      "INT"
     ],
     [
      "logged_at",
      "TIME"
     ]
    ]
   },
   {
    "name": "export_approvals",
    "cols": [
     [
      "approval_id",
      "INT"
     ],
     [
      "user_id",
      "INT"
     ],
     [
      "approved_by",
      "VARCHAR"
     ]
    ]
   }
  ],
  "tables": {
   "users": [
    {
     "user_id": 1,
     "username": "a.chen",
     "full_name": "Alex Chen",
     "department": "Finance"
    },
    {
     "user_id": 2,
     "username": "m.ibarra",
     "full_name": "Mara Ibarra",
     "department": "Legal"
    },
    {
     "user_id": 3,
     "username": "o.hale",
     "full_name": "Owen Hale",
     "department": "Security"
    },
    {
     "user_id": 4,
     "username": "p.nair",
     "full_name": "Priya Nair",
     "department": "Facilities"
    },
    {
     "user_id": 5,
     "username": "l.sato",
     "full_name": "Lena Sato",
     "department": "Engineering"
    },
    {
     "user_id": 6,
     "username": "e.marsh",
     "full_name": "Eli Marsh",
     "department": "Engineering"
    }
   ],
   "audit_logs": [
    {
     "log_id": 1,
     "user_id": 1,
     "action": "login",
     "records": 0,
     "logged_at": "08:01:00"
    },
    {
     "log_id": 2,
     "user_id": 1,
     "action": "export",
     "records": 120,
     "logged_at": "09:15:00"
    },
    {
     "log_id": 3,
     "user_id": 2,
     "action": "export",
     "records": 80,
     "logged_at": "10:05:00"
    },
    {
     "log_id": 4,
     "user_id": 3,
     "action": "login",
     "records": 0,
     "logged_at": "20:10:00"
    },
    {
     "log_id": 5,
     "user_id": 3,
     "action": "export",
     "records": 9000,
     "logged_at": "20:15:00"
    },
    {
     "log_id": 6,
     "user_id": 5,
     "action": "export",
     "records": 200,
     "logged_at": "11:30:00"
    },
    {
     "log_id": 7,
     "user_id": 6,
     "action": "login",
     "records": 0,
     "logged_at": "02:38:00"
    },
    {
     "log_id": 8,
     "user_id": 6,
     "action": "export",
     "records": 45000,
     "logged_at": "02:41:00"
    },
    {
     "log_id": 9,
     "user_id": 4,
     "action": "export",
     "records": 90,
     "logged_at": "13:00:00"
    },
    {
     "log_id": 10,
     "user_id": 5,
     "action": "export",
     "records": 150,
     "logged_at": "15:20:00"
    }
   ],
   "export_approvals": [
    {
     "approval_id": 1,
     "user_id": 1,
     "approved_by": "Director Vale"
    },
    {
     "approval_id": 2,
     "user_id": 2,
     "approved_by": "Director Vale"
    },
    {
     "approval_id": 3,
     "user_id": 3,
     "approved_by": "Director Vale"
    },
    {
     "approval_id": 4,
     "user_id": 5,
     "approved_by": "Director Vale"
    }
   ]
  },
  "relation": [
   "audit_logs.user_id = users.user_id",
   "export_approvals.user_id = users.user_id"
  ],
  "culprit": {
   "username": "e.marsh",
   "name": "Eli Marsh"
  },
  "objectives": [
   "Calculate the average number of records in an export (AVG, inside a subquery).",
   "Find the users whose export was larger than that average.",
   "Remove anyone who has a row in export_approvals, then name the user who remains."
  ],
  "hints": [
   "Start small: SELECT AVG(records) FROM audit_logs WHERE action = 'export'",
   "Use it as a subquery: ... WHERE action = 'export' AND records > (SELECT AVG(records) FROM audit_logs WHERE action = 'export')",
   "Combine two conditions on users: user_id IN (the large exports) AND user_id NOT IN (SELECT user_id FROM export_approvals)"
  ]
 }
};
const EXTRA_CASE_META = { 407:['LIKE · DISTINCT', 20], 408:['GROUP BY · HAVING', 30], 403:['SUBQUERIES · AGGREGATES', 45] };
