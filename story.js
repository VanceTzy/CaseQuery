/* =====================================================================
   CASEQUERY — STORY
   One connected plot across both tracks:

   SQL Detective  : the Blue Note Lounge break-in -> who ordered it?
   Bug Hunter     : the Archivist’s attack on the Nova Grid -> stop it.
   The two tracks meet at the end: the Archivist’s trail loops back to Blue Note.

   Each case has:
     ch        chapter number inside its track
     place     location shown on the briefing scene
     time      in-world timestamp
     hook      one-line teaser shown on the dashboard
     intro[]   briefing scene played before the case   ({who, text})
     outro[]   epilogue played after the case is solved
     evidence  the clue you collect for the Evidence Board
     next      the lead that points to the following case

   `{agent}` in any line is replaced with the player’s name.
   Story text never reveals the answer to its own case.
   ===================================================================== */

const STORY_ACTORS = {
  NARR:      { name:'',                 tag:'',            cls:'narr'  },
  VALE:      { name:'Director Vale',    tag:'DCU CHIEF',   cls:'vale'  },
  ECHO:      { name:'ECHO',             tag:'TERMINAL AI', cls:'echo'  },
  ARCHIVIST: { name:'The Archivist',    tag:'UNKNOWN',     cls:'arch'  },
  VOSS:      { name:'Diego Voss',       tag:'ARCHIVES',    cls:'wit'   },
  REYES:     { name:'Kara Reyes',       tag:'CONTRACTOR',  cls:'wit'   },
  OPS:       { name:'Nova Grid Ops',    tag:'OPERATIONS',  cls:'ops'   }
};

const STORY = {
  /* ---------------------------- SQL DETECTIVE ---------------------------- */
  401: {
    ch:1, place:'Blue Note Lounge · Archive Room', time:'DAY 01 · 06:40',
    hook:'A folder vanished overnight. Somebody touched it last.',
    intro:[
      {who:'NARR', text:'Rain on the glass. The Blue Note Lounge is closed, but the lights in the archive room are still on.'},
      {who:'VALE', text:'Welcome to the Digital Crimes Unit, {agent}. There’s no training week. You get a case.'},
      {who:'VALE', text:'Blue Note keeps files on people who pay a lot to stay unnoticed. Overnight, one of those folders disappeared from their database.'},
      {who:'ECHO', text:'I’ve patched you into the archive. Four documents, one of them marked missing. Every file logs who touched it last, and when.'},
      {who:'VALE', text:'Find the record. Find the hand. Then give me a name.'}
    ],
    outro:[
      {who:'NARR', text:'Diego Voss sits across the table with his hands flat, as if he’s trying to hold the table down.'},
      {who:'VOSS', text:'I only archived it. A message came in that night: “Put the past away.” I thought it was routine.'},
      {who:'ECHO', text:'The message has no sender. Just a mark at the bottom: ARCHIVIST::NULL.'},
      {who:'VALE', text:'Good work. Voss is a pawn. Someone gave the order, and someone logged into this server to carry it out.'}
    ],
    evidence:{ name:'Voss’s access log', detail:'Client Intake Records were last opened by r.voss at 23:47.' },
    next:'Voss got his orders over the network at night. Dig into the server’s audit logs.'
  },
  402: {
    ch:2, place:'Blue Note Lounge · Server Room', time:'DAY 02 · 04:05',
    hook:'Someone logged in while the building slept.',
    intro:[
      {who:'NARR', text:'The server room hums. Nobody should have been here at 3 a.m. Somebody was.'},
      {who:'VALE', text:'Voss says his orders came over the network. That means the intruder left footprints in the authentication logs.'},
      {who:'ECHO', text:'Off-hours logins detected between 02:00 and 04:00. One handle keeps repeating: shadow_actor.'},
      {who:'ECHO', text:'The handle is fake. The IP address behind it is not.'},
      {who:'VALE', text:'Match the address to a real person, {agent}. Unmask the phantom.'}
    ],
    outro:[
      {who:'NARR', text:'Kara Reyes doesn’t flinch when the cuffs stay in the drawer. She just looks tired.'},
      {who:'REYES', text:'I’m a contractor. I run what I’m handed. The Archivist pays on time and never asks me to understand why.'},
      {who:'REYES', text:'Blue Note was practice. The real target is the Nova Grid. Whatever they’re planning, it starts with the login service.'},
      {who:'VALE', text:'Then that’s where we go next. Switch to the Debugging Division. The Nova Grid is yours.'}
    ],
    evidence:{ name:'The phantom IP', detail:'10.0.4.15 — the “shadow_actor” login belongs to Kara Reyes.' },
    next:'Reyes named the Nova Grid as the real target. Open Bug Hunter and secure it.'
  },

  407: {
    ch:3, place:'Blue Note Lounge · Interview Room', time:'DAY 02 · 14:20',
    hook:'One witness saw the courier. The others only heard about him.',
    intro:[
      {who:'NARR', text:'The interview room smells of cold coffee. Seven statements are on file, and nobody agrees on what they saw.'},
      {who:'VALE', text:'Reyes gave us a target. But the Archivist’s courier took something out of Blue Note after hours, and that is our next lead.'},
      {who:'ECHO', text:'Statements loaded. Witnesses love to repeat themselves, {agent}. Search for the word that matters and list each person once.'},
      {who:'VALE', text:'Several people mention him. Only one actually saw him. Find the witness who did.'}
    ],
    outro:[
      {who:'NARR', text:'Priya Nair grips a paper cup with both hands. The night cleaner has waited a long time for someone to ask.'},
      {who:'ARCHIVIST', text:'The best witnesses are the ones nobody asks.'},
      {who:'VALE', text:'She saw the courier take an envelope at the loading dock and leave at 00:34. The dock cameras were switched off at midnight.'},
      {who:'ECHO', text:'An envelope means payment details. If the courier carried money instructions, the transfers will show where it went.'}
    ],
    evidence:{ name:'Priya Nair’s statement', detail:'A courier collected an envelope at the loading dock and left at 00:34.' },
    next:'The courier carried payment details. Follow the transfers.'
  },
  408: {
    ch:4, place:'Blue Note Lounge · Finance Office', time:'DAY 03 · 10:00',
    hook:'Shell accounts all feed one account. Find where it lands.',
    intro:[
      {who:'NARR', text:'Ten transfers. Most of them look like ordinary business. A few look like a river with several streams feeding one lake.'},
      {who:'ECHO', text:'Ordinary accounts receive the odd small payment. Shell accounts forward large sums in a chain, and the chain ends somewhere.'},
      {who:'VALE', text:'Counting single transfers will not show it, {agent}. Group them by receiving account and see which account keeps receiving.'}
    ],
    outro:[
      {who:'ECHO', text:'Three shell accounts, three transfers, one destination: X-900. A total of 100,000.'},
      {who:'NARR', text:'The account holder is a name nobody at Blue Note ever mentioned: Lantern Trust, registered offshore.'},
      {who:'VALE', text:'Lantern Trust is the Archivist’s paymaster. Somebody inside Blue Note was paid to move data. Let’s find them in the audit logs.'}
    ],
    evidence:{ name:'Lantern Trust (X-900)', detail:'Three shell accounts funnel 100,000 into the offshore account X-900.' },
    next:'Lantern Trust paid someone inside Blue Note. The data center audit logs will show who.'
  },
  403: {
    ch:5, place:'Blue Note Lounge · Data Center', time:'DAY 04 · 05:30',
    hook:'A huge export left the building. Nobody approved it.',
    intro:[
      {who:'NARR', text:'The data center is quiet except for the fans. Somewhere in ten log lines is the night the records walked out.'},
      {who:'ECHO', text:'People export data all day, so size alone proves nothing. A breach is an export that is bigger than the average and was never approved.'},
      {who:'VALE', text:'Two conditions, three tables. Work the way a good detective does, {agent}: find the average first, then ask who beat it, then ask who had permission.'}
    ],
    outro:[
      {who:'NARR', text:'Eli Marsh stares at the audit log on the screen. He does not need to read it twice.'},
      {who:'ARCHIVIST', text:'A ledger does not need witnesses. It needs someone who will not ask questions.'},
      {who:'VALE', text:'Marsh exported 45,000 records at 02:41 with no approval. He says his last instruction was a transaction ID the Archivist never sent.'},
      {who:'ECHO', text:'One transaction is still missing from the record. That is the finale.'}
    ],
    evidence:{ name:'The unapproved export', detail:'Eli Marsh exported 45,000 records at 02:41 with no approval on file.' },
    next:'One transaction is still missing. Find the last transaction.'
  },
  /* classified: no gameplay yet — shown as redacted slots on the Evidence Board */
  409: { ch:6, soon:true, teaser:'The last transaction.' },

  /* ------------------------------ BUG HUNTER ------------------------------ */
  501: {
    ch:1, place:'Nova Grid · Operations Center', time:'DAY 03 · 08:15',
    hook:'The login rejects everyone, even with the right password.',
    intro:[
      {who:'NARR', text:'No alarms. That’s what bothers the operators. Nothing is broken, and nobody can get in.'},
      {who:'OPS',  text:'We type the right password. It says denied. Every time. Even for the admins.'},
      {who:'ECHO', text:'The service compiles and runs. No crash, no error. The fault is a lie in the logic.'},
      {who:'VALE', text:'Reyes said it starts with the login. Patch it, {agent}, before the Grid locks the whole city out.'}
    ],
    outro:[
      {who:'OPS',  text:'We’re in. We’re actually in. What did you change?'},
      {who:'ECHO', text:'One line. But look at the deployment metadata: somebody left a signature. ARCHIVIST::NULL.'},
      {who:'VALE', text:'Same mark as Blue Note. They were here first. Find out what the log scanner saw before it went quiet.'}
    ],
    evidence:{ name:'Sabotage signature', detail:'ARCHIVIST::NULL found in the login service’s deployment metadata.' },
    next:'The scanner that reads the Grid’s logs has stopped working. Fix it.'
  },
  502: {
    ch:2, place:'Nova Grid · Log Archive', time:'DAY 03 · 11:30',
    hook:'The log scanner dies at the same spot on every run.',
    intro:[
      {who:'ECHO', text:'The scanner should count suspicious entries in the evidence array. It crashes before it prints a thing.'},
      {who:'OPS',  text:'Same crash, same spot, every run. It’s like it can’t bear to read the last line.'},
      {who:'VALE', text:'Or somebody wants it that way. The stack trace tells you where it died, not always where the mistake was made.'},
      {who:'ECHO', text:'Find the loop, {agent}. Make it read the whole array.'}
    ],
    outro:[
      {who:'ECHO', text:'Scan complete. The last entry was the one it never reached: a batch of sessions nobody ever issued.'},
      {who:'VALE', text:'Forged tokens. The Archivist isn’t guessing passwords anymore. They’re walking in with keys that don’t exist.'},
      {who:'OPS',  text:'Then why does our session manager fall over when it sees one?'}
    ],
    evidence:{ name:'The unread entry', detail:'A batch of session tokens the Grid never issued.' },
    next:'Forged tokens are hitting the session manager, and it crashes on them.'
  },
  503: {
    ch:3, place:'Nova Grid · Session Core', time:'DAY 04 · 02:50',
    hook:'An unknown token walks in. The server panics.',
    intro:[
      {who:'NARR', text:'Night shift. A single token reaches the session manager, one nobody ever issued.'},
      {who:'ECHO', text:'Known tokens work fine. This one wasn’t in the table, and the lookup assumed it would be. It crashed.'},
      {who:'VALE', text:'A crash is a door left open. Every time the manager falls over, the Archivist gets a free window.'},
      {who:'VALE', text:'Harden the lookup, {agent}. Teach the system what to do with “unknown”.'}
    ],
    outro:[
      {who:'ECHO', text:'Unknown tokens are now rejected cleanly. And counted.'},
      {who:'NARR', text:'Hundreds of rejected attempts scroll past. A pattern, a rhythm, like a heartbeat.'},
      {who:'VALE', text:'That’s not a stray intruder. That’s a machine, hammering the door. So why didn’t the alarm go off?'}
    ],
    evidence:{ name:'Forged token batch', detail:'Rejected in a steady rhythm: an automated attack.' },
    next:'Someone is hammering the login, and the alarm is silent.'
  },
  504: {
    ch:4, place:'Nova Grid · Security Desk', time:'DAY 04 · 09:20',
    hook:'The alarm that should be screaming is silent.',
    intro:[
      {who:'OPS',  text:'Thousands of failed logins in an hour, and the brute-force alert never fired.'},
      {who:'ECHO', text:'The tracker should alert when more than half of recent logins fail, then run three scan passes. The ratio looks wrong. And the scan never ends.'},
      {who:'VALE', text:'Two defects, one file. The Archivist built a quiet room inside our own tracker.'},
      {who:'VALE', text:'Patch both, {agent}. Make the alarm ring.'}
    ],
    outro:[
      {who:'NARR', text:'The alarm finally screams. Operators scramble. On the monitor, the attack traffic hesitates, then redirects.'},
      {who:'ECHO', text:'They’re leaving the front door. New target: the evidence vault.'},
      {who:'VALE', text:'Of course. Voss, Reyes, every statement we’ve taken lives in that vault. They want it gone.'}
    ],
    evidence:{ name:'Alarm log', detail:'A three-pass brute-force attack, finally detected.' },
    next:'The attack has moved to the evidence vault.'
  },
  505: {
    ch:5, place:'Nova Grid · Evidence Vault', time:'DAY 05 · 01:05',
    hook:'The vault is bleeding file handles, and it’s about to purge itself.',
    intro:[
      {who:'ECHO', text:'The vault reader loads entries from disk and purges expired ones. Under attack, it runs out of file handles and crashes mid-purge.'},
      {who:'VALE', text:'Mid-purge means half-deleted. If it dies at the wrong moment, we lose the statements that tie Blue Note to the Grid.'},
      {who:'ECHO', text:'Two defects, two different bug classes. The console gives you a lead on each.'},
      {who:'VALE', text:'Don’t lose a single file, {agent}.'}
    ],
    outro:[
      {who:'ECHO', text:'Vault stable. Handles closed, purge safe. Every statement is intact.'},
      {who:'NARR', text:'A new line appears in the vault’s access log. Not an attack. A message.'},
      {who:'ARCHIVIST', text:'Impressive. But a ledger doesn’t need witnesses. Only a balance of zero.'},
      {who:'VALE', text:'They’re going for the token bank. That’s the last wall.'}
    ],
    evidence:{ name:'The Archivist’s message', detail:'“A ledger doesn’t need witnesses. Only a balance of zero.”' },
    next:'The Archivist is going after the Grid’s token bank.'
  },
  506: {
    ch:6, place:'Nova Grid · Token Bank', time:'DAY 05 · 04:40',
    hook:'Two withdrawals hit at once. The balance goes below zero.',
    intro:[
      {who:'OPS',  text:'The token bank is draining. Balances are going negative, in a system that can’t go negative.'},
      {who:'ECHO', text:'Two threads withdraw at the same moment and both see enough funds. And a helper that should recognise identical tokens says they’re different.'},
      {who:'VALE', text:'Both defects look harmless in single-threaded tests. That’s why the Archivist picked them.'},
      {who:'VALE', text:'This is the last wall, {agent}. Fix the race. Fix the comparison. Close the case.'}
    ],
    outro:[
      {who:'NARR', text:'The balance holds. Then, slowly, the withdrawals stop. The monitors go still.'},
      {who:'ECHO', text:'Nova Grid secure. All six files closed.'},
      {who:'VALE', text:'You did what this Unit couldn’t in a decade, {agent}. But look at the trace: the signal didn’t die. It looped back to Blue Note.'},
      {who:'ARCHIVIST', text:'You closed the Grid. Now find where the money went.'},
      {who:'VALE', text:'The database files are reopening. There’s still one last transaction to find.'}
    ],
    evidence:{ name:'The looped signal', detail:'The attack trace returns to Blue Note Lounge.' },
    next:'The trail loops back to Blue Note. The SQL Detective files are about to reopen.'
  }
};
