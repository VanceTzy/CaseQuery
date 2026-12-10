# CaseQuery — Firebase setup (project `casequery-735e2`)

The code is already wired to Firebase Authentication (email/password + Google) and Firestore.
You only need to do the console steps below once.

## 1. Register the web app and paste the config
1. Open the [Firebase console](https://console.firebase.google.com/) → project **casequery-735e2**.
2. ⚙ **Project settings → General → Your apps → Add app → Web (`</>`)**.
3. Nickname: `CaseQuery Web` (you can skip Firebase Hosting) → **Register app**.
4. Copy the `firebaseConfig` values into **`firebase-config.js`** (replace `YOUR_API_KEY`, `YOUR_MESSAGING_SENDER_ID`, `YOUR_APP_ID`; check the other fields match).
   These values only identify your project — they are not secrets.

## 2. Turn on the sign-in methods
**Build → Authentication → Get started → Sign-in method**
- **Email/Password** → Enable → Save
- **Google** → Enable → pick a project support email → Save
- **GitHub** (the "Continue with GitHub" button) → Enable. Firebase shows a **callback URL**; copy it, then on GitHub go to
  *Settings → Developer settings → OAuth Apps → New OAuth App*, paste it as the *Authorization callback URL*, create the app,
  and paste its **Client ID** and a generated **Client secret** back into Firebase → Save.
  (Don't want GitHub? Delete its button in `index.html` — the two `authSocial('github', …)` buttons.)

**Authentication → Settings → Authorized domains** → **Add domain** → `127.0.0.1`
(`localhost` is there by default, but VS Code Live Server uses `127.0.0.1`.) Add your real domain here when you deploy.

## 3. Create Firestore and publish the rules
**Build → Firestore Database → Create database** (production mode, any region), then **Rules** tab →
paste the contents of **`firestore.rules`** → **Publish**.

Or with the CLI (the project is already set in `.firebaserc`):
```
npm i -g firebase-tools
firebase login
firebase deploy --only firestore:rules
```

> **Re-publish the rules after this update.** The leaderboard now stores `sqlXp` and `bugXp` next to `xp`
> (for the SQL Detective / Bug Hunter tabs). Old rules reject those fields, so scores would silently fail to sync until
> you publish the new `firestore.rules`.

## 4. Run it
Serve the folder over http — double-clicking `index.html` will **not** work (browsers block ES modules and Google pop-ups on `file://`).
VS Code → *Live Server* → `http://127.0.0.1:5500`, or `npx serve .` / `python3 -m http.server`.

## How it works
| Piece | What it does |
|---|---|
| `auth.js` | Loads the Firebase SDK, exposes `window.CQAuth` (Google, email/password, reset, Firestore sync, leaderboard). |
| `firebase-config.js` | Your web app config. While it still says `YOUR_…` the app runs as guest-only and says Firebase isn't connected. |
| `users/{uid}` | Private: email + saved case progress. Only the signed-in owner can read/write. |
| `leaderboard/{uid}` | Public: display name, photo, total XP, SQL XP, Bug XP, solved count. **No email.** Anyone can read; only the owner can write. |
| Guests | Can play cases **#401, #501, #502** with progress saved in the browser only. Everything else prompts to log in / register. |
| After login | Guest progress is merged into the account; the existing rule still applies (Bug Hunter cases unlock one after another). |

Free guest cases: edit `GUEST_FREE_CASES` in `script.js`.

## New in this version
- **Dashboards** for SQL Detective and Bug Hunter (sidebar / toggle switches track), search (`/` focuses it) and status filter.
- **Leaderboard** with Overall / SQL Detective / Bug Hunter tabs, top-3 podium, your pinned rank, and live agent count (Firestore count queries).
- **Login / Register** are full pages (the old pop-up is gone). "Remember this device" keeps you signed in across restarts; unchecked = this tab only.
- Registration needs a 12+ character password with a number and a symbol (change `PW_MIN` in `script.js` to relax it).
- Login is by **email** (Firebase Auth has no built-in alias login).
- Drop a photo called `auth-hero.jpg` next to `index.html` to replace the built-in illustration on the login/register pages.
- SQL cases #403, #407, #408, #409 are locked "Coming soon" placeholders so each tier shows a full row.

## Story mode
All story text lives in **`story.js`** (no code changes needed to edit it). Each case has an `intro` (briefing scene shown the first
time you open it), an `outro` (epilogue after you solve it), an `evidence` clue for the Evidence Board, and a `next` lead.
Use `{agent}` in a line to insert the player's name. To add story for a new case, add an entry keyed by its case id.
Which scenes you've already seen is remembered per device (`cq_story_seen` in localStorage); "Replay briefing" on the Case Brief tab replays one.

## Good to know
- Scores are reported by the browser, so a determined user could fake XP. The rules cap XP/solved counts and keep users from editing anyone else's entry, but a tamper-proof leaderboard needs server-side checks (Cloud Functions, Blaze plan).
- If you add more cases, raise the caps in `firestore.rules` (`xp <= 3000`, `solved <= 20`).
