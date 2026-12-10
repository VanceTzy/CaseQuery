/* CaseQuery — Firebase Authentication (email/password, Google, GitHub) and Firestore (profiles + roles, progress, leaderboard, teacher-managed cases).
   Exposes window.CQAuth for script.js and fires a "cq-auth-state" event whenever the signed-in user changes.
   The Firebase SDK is loaded dynamically so the app still works (as guest-only) if it can't be reached. */
import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const configured = !!firebaseConfig.apiKey && !/^YOUR_/i.test(firebaseConfig.apiKey) &&
                   !/^YOUR_/i.test(firebaseConfig.appId || "");

const emit = user => window.dispatchEvent(new CustomEvent("cq-auth-state", { detail: { user } }));

/* Public player name: never expose an email address. "Jane Doe" -> "Jane D." */
function publicName(u) {
  const raw = (u.displayName || "").trim();
  if (!raw) return "Agent_" + u.uid.slice(0, 5);
  const parts = raw.split(/\s+/);
  const name = parts.length > 1 ? parts[0] + " " + parts[parts.length - 1].charAt(0).toUpperCase() + "." : parts[0];
  return name.slice(0, 40);
}
const toUser = (u, profile) => u ? { uid: u.uid, displayName: publicName(u), email: u.email || "", photoURL: u.photoURL || "",
                                     role: (profile && profile.role) || "learner", disabled: !!(profile && profile.disabled) } : null;
const ms = t => (t && typeof t.toMillis === "function") ? t.toMillis() : (typeof t === "number" ? t : 0);

/* A CQAuth whose every online call fails with a readable message (used when Firebase isn't usable). */
function unavailable(message, code) {
  const fail = async () => { const e = new Error(message); e.code = code; throw e; };
  return { configured: false, ready: true, signInGoogle: fail, signInGithub: fail, signUpEmail: fail, signInEmail: fail,
           resetPassword: fail, signOut: async () => {}, loadProgress: fail, saveProgress: fail, fetchLeaderboard: fail,
           countPlayers: fail, countAbove: fail, listUsers: fail, setDisabled: fail, setRole: fail,
           saveCase: fail, listCases: fail, reviewCase: fail, deleteCase: fail, saveOverlay: fail };
}

if (!configured) {
  window.CQAuth = unavailable("Firebase is not connected yet. Paste your web app config into firebase-config.js (see FIREBASE_SETUP.md).", "cq/not-configured");
  console.info("CaseQuery: Firebase config not set — running in guest-only mode.");
  emit(null);
} else {
  try {
    const [{ initializeApp }, A, F] = await Promise.all([
      import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = A.getAuth(app);
    const db = F.getFirestore(app);

    /* users/{uid}: created once with role "learner". Roles can only be changed by an administrator (Firestore rules),
       so a learner can never promote themselves. Accounts created before roles existed simply have no role = learner. */
    const profiles = {};
    function ensureProfile(u) {
      if (profiles[u.uid]) return profiles[u.uid];
      profiles[u.uid] = (async () => {
        const ref = F.doc(db, "users", u.uid);
        try {
          const snap = await F.getDoc(ref);
          if (!snap.exists()) {
            await F.setDoc(ref, { displayName: publicName(u), email: u.email || "", role: "learner", disabled: false,
                                  createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(), lastSeen: F.serverTimestamp() });
            return { role: "learner", disabled: false };
          }
          const d = snap.data();
          F.updateDoc(ref, { lastSeen: F.serverTimestamp() }).catch(() => {});
          return { role: d.role || "learner", disabled: d.disabled === true };
        } catch (err) {
          console.warn("CaseQuery: could not read/create the user profile (are the Firestore rules published?)", err);
          return { role: "learner", disabled: false };
        }
      })();
      return profiles[u.uid];
    }

    window.CQAuth = {
      configured: true,
      ready: false,

      /* "Remember this device": keep the session across browser restarts, or only for this tab */
      async persist(remember) {
        await A.setPersistence(auth, remember === false ? A.browserSessionPersistence : A.browserLocalPersistence);
      },
      async signInGoogle(remember) {
        await this.persist(remember);
        const provider = new A.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        const cred = await A.signInWithPopup(auth, provider);
        return toUser(cred.user, await ensureProfile(cred.user));
      },
      async signInGithub(remember) {
        await this.persist(remember);
        const cred = await A.signInWithPopup(auth, new A.GithubAuthProvider());
        return toUser(cred.user, await ensureProfile(cred.user));
      },
      async signUpEmail(name, email, password) {
        const cred = await A.createUserWithEmailAndPassword(auth, email, password);
        if (name) await A.updateProfile(cred.user, { displayName: name });
        const user = toUser(auth.currentUser, await ensureProfile(auth.currentUser));
        emit(user);                     // refresh the UI with the display name we just set
        return user;
      },
      async signInEmail(email, password, remember) {
        await this.persist(remember);
        const cred = await A.signInWithEmailAndPassword(auth, email, password);
        return toUser(cred.user, await ensureProfile(cred.user));
      },
      resetPassword: email => A.sendPasswordResetEmail(auth, email),
      signOut: () => A.signOut(auth),

      /* users/{uid} — private: only the owner can read or write it */
      async loadProgress(uid) {
        const snap = await F.getDoc(F.doc(db, "users", uid));
        const d = snap.exists() ? snap.data() : {};
        return { progress: d.progress || {}, stats: d.stats || {} };
      },
      /* leaderboard/{uid} — public display name + score only (no email) */
      async saveProgress(user, progress, score, stats) {
        await ensureProfile({ uid: user.uid, displayName: user.displayName, email: user.email });
        await F.setDoc(F.doc(db, "users", user.uid),
          { displayName: user.displayName, email: user.email, progress, stats: stats || {}, updatedAt: F.serverTimestamp() }, { merge: true });
        await F.setDoc(F.doc(db, "leaderboard", user.uid),
          { displayName: user.displayName, photoURL: user.photoURL || "", xp: score.xp, sqlXp: score.sqlXp, bugXp: score.bugXp,
            solved: score.solved, updatedAt: F.serverTimestamp() });
      },
      /* field: "xp" (overall), "sqlXp" or "bugXp" */
      async fetchLeaderboard(n = 50, field = "xp") {
        const snap = await F.getDocs(F.query(F.collection(db, "leaderboard"), F.orderBy(field, "desc"), F.limit(n)));
        return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
      },
      /* total ranked agents */
      async countPlayers() {
        const snap = await F.getCountFromServer(F.collection(db, "leaderboard"));
        return snap.data().count;
      },
      /* how many agents have strictly more than `value` in `field` (your rank = this + 1) */
      async countAbove(field, value) {
        const snap = await F.getCountFromServer(F.query(F.collection(db, "leaderboard"), F.where(field, ">", value)));
        return snap.data().count;
      },

      /* ===== staff (teacher / administrator) operations — every one of these is also enforced by firestore.rules ===== */
      async listUsers() {
        const snap = await F.getDocs(F.collection(db, "users"));
        return snap.docs.map(d => { const x = d.data(); return { uid: d.id, displayName: x.displayName || "", email: x.email || "", role: x.role || "learner",
          disabled: x.disabled === true, progress: x.progress || {}, stats: x.stats || {}, createdAt: ms(x.createdAt), lastSeen: ms(x.lastSeen), updatedAt: ms(x.updatedAt) }; });
      },
      setDisabled: (uid, disabled) => F.updateDoc(F.doc(db, "users", uid), { disabled: !!disabled, updatedAt: F.serverTimestamp() }),
      setRole: (uid, role) => F.updateDoc(F.doc(db, "users", uid), { role, updatedAt: F.serverTimestamp() }),

      /* cases/{id}: scope "public" = approved cases only (what learners may read); "all" = everything (staff) */
      async listCases(scope) {
        const col = F.collection(db, "cases");
        const snap = await F.getDocs(scope === "all" ? col : F.query(col, F.where("status", "==", "approved")));
        return snap.docs.map(d => { const x = d.data(); return Object.assign({}, x, { id: d.id, createdAt: ms(x.createdAt), updatedAt: ms(x.updatedAt), reviewedAt: ms(x.reviewedAt), submittedAt: ms(x.submittedAt) }); });
      },
      /* create or update a teacher-written case; the rules decide which of the two is allowed */
      async saveCase(id, data, isNew) {
        const ref = F.doc(db, "cases", String(id));
        const payload = Object.assign({}, data, { updatedAt: F.serverTimestamp(), updatedBy: auth.currentUser.uid });
        if (isNew) { payload.createdAt = F.serverTimestamp(); payload.createdBy = auth.currentUser.uid; payload.createdByName = publicName(auth.currentUser); await F.setDoc(ref, payload); }
        else await F.updateDoc(ref, payload);
      },
      /* metadata overlay for a case that ships in the code (title, text, difficulty, enabled) */
      saveOverlay(id, fields) {
        return F.setDoc(F.doc(db, "cases", String(id)), Object.assign({ builtIn: true, status: "approved", id: String(id) }, fields,
          { updatedAt: F.serverTimestamp(), updatedBy: auth.currentUser.uid }), { merge: true });
      },
      reviewCase: (id, status, feedback) => F.updateDoc(F.doc(db, "cases", String(id)),
        { status, feedback: feedback || "", reviewedBy: auth.currentUser.uid, reviewedByName: publicName(auth.currentUser), reviewedAt: F.serverTimestamp() }),
      deleteCase: id => F.deleteDoc(F.doc(db, "cases", String(id)))
    };

    A.onAuthStateChanged(auth, async u => {
      window.CQAuth.ready = true;
      emit(u ? toUser(u, await ensureProfile(u)) : null);
    });
  } catch (err) {
    console.error("CaseQuery: could not load Firebase", err);
    window.CQAuth = unavailable("Could not reach Firebase. Check your internet connection and reload the page.", "cq/sdk-load-failed");
    emit(null);
  }
}
