# Going live: setup guide

This takes about 15 minutes, once. You need:

- a **GitHub** account, to host the website for free with GitHub Pages
- a **Google** account, to create a free Firebase project that stores sign-ups and game data

Until you finish step 3, the site runs in **demo mode**. Everything is saved only in your own browser, which is good for trying it out but can't be shared.

---

## 1. Put the site on GitHub

1. On GitHub, click **New repository**. Give it a name (e.g. `gift-exchange`) and make it **Public**. Free GitHub Pages needs a public repo, and nothing in this project is secret.
2. Upload every file and folder in this project, including the hidden `.nojekyll` file:
   - **Easiest:** on the new repo's page, click **uploading an existing file** and drag the project's contents in, then **Commit changes**.
   - **Or with git:**
     ```bash
     git init && git add . && git commit -m "Gift exchange site"
     git branch -M main
     git remote add origin https://github.com/YOUR-USERNAME/gift-exchange.git
     git push -u origin main
     ```
3. In the repo, go to **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
4. After a minute or two your site is live at `https://YOUR-USERNAME.github.io/gift-exchange/`. It will still say "Demo mode" until step 3.

## 2. Create the Firebase project (free)

1. Go to <https://console.firebase.google.com> and click **Create a project**. Any name works. You can turn **off** Google Analytics because it isn't needed.
2. **Turn on anonymous sign-in.** This is how people join with just their name:
   **Build → Authentication → Get started → Sign-in method → Anonymous → Enable → Save**.
3. **Create the database:**
   **Build → Firestore Database → Create database**. Pick a location near your team (e.g. `nam5 (United States)`), start in **production mode**, and click **Create**.
4. **Add the security rules.** These keep each person's Secret Santa private.
   In Firestore, open the **Rules** tab, delete everything there, paste in the full contents of [`firestore.rules`](firestore.rules), and click **Publish**.

## 3. Connect the site to Firebase

1. In Firebase, click the **gear icon → Project settings**. Under **Your apps**, click the **web icon `</>`**. Give it a nickname, leave *Firebase Hosting* unticked, and click **Register app**.
2. Firebase shows a `firebaseConfig = { ... }` block. Copy just the `{ ... }` part.
3. Open [`js/config.js`](js/config.js) in your repo. On GitHub you can click the file, then the ✏️ pencil to edit it. Replace `null` so it looks like this:
   ```js
   export const firebaseConfig = {
     apiKey: "AIza…",
     authDomain: "your-project.firebaseapp.com",
     projectId: "your-project",
     storageBucket: "your-project.firebasestorage.app",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abc123",
   };
   ```
   Commit the change. These values are **not secrets**: Firebase web config is designed to be public, and your data is protected by the rules from step 2.4.
4. Recommended: in Firebase go to **Authentication → Settings → Authorized domains** and add `YOUR-USERNAME.github.io`.

Wait a minute for GitHub Pages to update, then reload your site. The "Demo mode" banner should be gone.

## 4. Run your exchange

1. Open your site and click **Create a new exchange**. Name it and pick Secret Santa or White Elephant (you can switch any time with the switch at the top).
2. On the **Organizer** tab:
   - Copy the **team link** and post it in your team chat. People open it and sign up with their first and last name.
   - Keep the **private organizer link** somewhere safe (e.g. a note to yourself). Open it on any other device to manage the exchange there. Give it to someone else only if you want a co-organizer.
3. **Secret Santa:** when everyone has joined, add any **exclusions** (pairs who shouldn't draw each other), then click **Draw names**. On reveal day, click **Reveal Secret Santas to everyone**.
4. **White Elephant:** everyone registers the gift they're bringing on their own page. At game time, get everyone on a video call, share your screen on the **Game board** tab, and click **Start the game**. Players can click on their own turn from their own device, or you can click for them. **Undo** fixes mis-clicks. When it's over, the board shows the winner of each gift, and **Copy list** gives you a list to paste into chat.

### If someone loses their personal link
Organizer tab → Roster → **New link** next to their name, then send them the new link privately. The browser they signed up on keeps working either way.

---

## Good to know

- **Cost:** Firebase's free plan allows 50,000 reads and 20,000 writes per day. A 50-person exchange uses a few thousand at most, even during a live game.
- **Who can see what:**
  - Participants see only their own giftee until the organizer reveals.
  - White Elephant gift details stay hidden from everyone but the giver until the gift is opened. That includes photos and product links. Photos are shrunk in the browser and stored in the database itself, so no Firebase file storage (a paid feature) is needed.
  - **Organizers can technically see all Secret Santa pairings.** They're tucked behind a "spoilers" section. If the organizer is also taking part, that part is on the honor system.
- **Who can join:** anyone with the team link. If a stranger or a duplicate shows up, remove them from the roster. Untick **Sign-ups open** in Settings once everyone's in.
- **Optional hardening:** in the [Google Cloud console](https://console.cloud.google.com/apis/credentials) for your Firebase project, you can restrict the browser API key to HTTP referrer `https://YOUR-USERNAME.github.io/*`.
- **Trying things safely:** add `?demo` to the site address (e.g. `https://you.github.io/gift-exchange/?demo`) to use demo mode even after Firebase is connected. Demo mode has buttons to add 50 sample people.
