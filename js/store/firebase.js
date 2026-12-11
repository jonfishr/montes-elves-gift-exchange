// Firebase store: Cloud Firestore + anonymous sign-in, loaded straight from Google's CDN
// so the site needs no build step. Security is enforced by firestore.rules.
//
// Data layout (all under events/{eventId}):
//   (event doc)               name, mode, budget, settings…        read: anyone with the link
//   admins/{uid}              {key}                                organizer devices
//   adminKeys/{key}           {}                                   secret from the organizer link
//   participants/{pid}        names + wishlist                      read: anyone with the link
//   claims/{claim}            {pid}                                secret from a personal return link
//   members/{uid}             {pid, claim}                         which person this browser is
//   assignments/{giverPid}    {to}                                 read: that giver, organizer, or after reveal
//   gifts/{pid}               {teaser}                             wrapped-gift teaser, public
//   giftDetails/{pid}         {title, details, link}               read: the gift's owner, or once opened
//   game/state                White Elephant config + action list   read: everyone

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, initializeAuth, inMemoryPersistence, signInAnonymously, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore, doc, collection, onSnapshot, getDoc, getDocs, setDoc, updateDoc, writeBatch,
  runTransaction, query, where, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {
  randomId, defaultEvent, checkNewName, cleanWishlist, cleanGift, nextGameDoc, gameDocFor,
} from './common.js';
import { replay } from '../logic/whiteElephant.js';

// `testUser` (optional, for testing only) makes a separate, throwaway anonymous user
// that lives only in memory, so one browser can act as several people.
export function createFirebaseStore(firebaseConfig, { testUser = null } = {}) {
  const app = testUser ? initializeApp(firebaseConfig, `test-${testUser}`) : initializeApp(firebaseConfig);
  const auth = testUser ? initializeAuth(app, { persistence: inMemoryPersistence }) : getAuth(app);
  const db = getFirestore(app);
  let uid = null;

  const ev = (eid, ...rest) => doc(db, 'events', eid, ...rest);
  const col = (eid, name) => collection(db, 'events', eid, name);
  const millis = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : Date.now());

  const friendly = (err) => {
    if (err?.code === 'permission-denied') return new Error("You don't have permission to do that (or sign-ups are closed).");
    if (err?.code === 'unavailable') return new Error("Can't reach the server. Check your connection and try again.");
    return err;
  };
  const guard = (fn) => async (...args) => { try { return await fn(...args); } catch (e) { throw friendly(e); } };

  // Subscribe and report permission problems as "nothing to see" rather than crashing.
  const listen = (ref, map, cb, fallback = null) => onSnapshot(
    ref,
    (snap) => cb(map(snap)),
    (err) => { if (err.code !== 'permission-denied') console.error(err); cb(fallback); },
  );

  async function participantsNow(eid) {
    const snap = await getDocs(col(eid, 'participants'));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function addParticipant(eid, names, asMember) {
    const clean = checkNewName(await participantsNow(eid), names.firstName, names.lastName);
    const pid = randomId(12);
    const claim = randomId(24);
    const batch = writeBatch(db);
    batch.set(ev(eid, 'participants', pid), { ...clean, wishlist: cleanWishlist(), createdBy: uid, joinedAt: serverTimestamp() });
    batch.set(ev(eid, 'claims', claim), { pid });
    if (asMember) batch.set(ev(eid, 'members', uid), { pid, claim });
    await batch.commit();
    return { pid, claim };
  }

  return {
    kind: 'firebase',
    get uid() { return uid; },

    async init() {
      await new Promise((resolve, reject) => {
        const stop = onAuthStateChanged(auth, async (user) => {
          if (user) { uid = user.uid; stop(); resolve(); return; }
          try { await signInAnonymously(auth); } catch (e) { stop(); reject(e); }
        });
      });
      return uid;
    },

    createEvent: guard(async ({ name, mode, budget }) => {
      const eid = randomId(16);
      const adminKey = randomId(24);
      const batch = writeBatch(db);
      batch.set(ev(eid), { ...defaultEvent({ name, uid, mode, budget }), createdAt: serverTimestamp() });
      batch.set(ev(eid, 'adminKeys', adminKey), { createdAt: serverTimestamp() });
      batch.set(ev(eid, 'admins', uid), { key: adminKey });
      await batch.commit();
      return { eventId: eid, adminKey };
    }),

    watchEvent(eid, cb) { return listen(ev(eid), (s) => (s.exists() ? s.data() : null), cb); },

    updateEvent: guard(async (eid, patch) => updateDoc(ev(eid), patch)),

    claimAdmin: guard(async (eid, key) => {
      const k = await getDoc(ev(eid, 'adminKeys', key)).catch(() => null);
      if (!k?.exists()) throw new Error('That organizer link is not valid.');
      await setDoc(ev(eid, 'admins', uid), { key });
    }),

    watchIsAdmin(eid, cb) { return listen(ev(eid, 'admins', uid), (s) => s.exists(), cb, false); },

    watchParticipants(eid, cb) {
      return listen(col(eid, 'participants'), (snap) => snap.docs.map((d) => {
        const p = d.data();
        return { id: d.id, firstName: p.firstName, lastName: p.lastName, wishlist: p.wishlist || {}, joinedAt: millis(p.joinedAt) };
      }), cb, []);
    },

    watchMyPid(eid, cb) {
      // Membership doc, then confirm the participant still exists (they may have been removed).
      let unsubP = null;
      const unsubM = listen(ev(eid, 'members', uid), (s) => (s.exists() ? s.data().pid : null), (pid) => {
        unsubP?.(); unsubP = null;
        if (!pid) { cb(null); return; }
        unsubP = listen(ev(eid, 'participants', pid), (s) => (s.exists() ? pid : null), cb);
      });
      return () => { unsubM(); unsubP?.(); };
    },

    signUp: guard(async (eid, names) => addParticipant(eid, names, true)),
    addParticipantAsAdmin: guard(async (eid, names) => addParticipant(eid, names, false)),

    claimParticipant: guard(async (eid, pid, claim) => {
      const c = await getDoc(ev(eid, 'claims', claim)).catch(() => null);
      if (!c?.exists() || c.data().pid !== pid) throw new Error('That return link is not valid any more. Ask the organizer for a new one.');
      await setDoc(ev(eid, 'members', uid), { pid, claim });
    }),

    async getMyClaim(eid) {
      const m = await getDoc(ev(eid, 'members', uid)).catch(() => null);
      return m?.exists() ? m.data().claim : null;
    },

    updateParticipant: guard(async (eid, pid, patch) => {
      const update = {};
      if ('firstName' in patch || 'lastName' in patch) {
        const all = await participantsNow(eid);
        const cur = all.find((p) => p.id === pid) || {};
        Object.assign(update, checkNewName(all, patch.firstName ?? cur.firstName, patch.lastName ?? cur.lastName, pid));
      }
      if ('wishlist' in patch) update.wishlist = cleanWishlist(patch.wishlist);
      await updateDoc(ev(eid, 'participants', pid), update);
    }),

    removeParticipant: guard(async (eid, pid) => {
      const [members, claims] = await Promise.all([
        getDocs(query(col(eid, 'members'), where('pid', '==', pid))),
        getDocs(query(col(eid, 'claims'), where('pid', '==', pid))),
      ]);
      const batch = writeBatch(db);
      batch.delete(ev(eid, 'participants', pid));
      batch.delete(ev(eid, 'assignments', pid));
      batch.delete(ev(eid, 'gifts', pid));
      batch.delete(ev(eid, 'giftDetails', pid));
      members.forEach((d) => batch.delete(d.ref));
      claims.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }),

    newReturnLink: guard(async (eid, pid) => {
      const old = await getDocs(query(col(eid, 'claims'), where('pid', '==', pid)));
      const claim = randomId(24);
      const batch = writeBatch(db);
      old.forEach((d) => batch.delete(d.ref));
      batch.set(ev(eid, 'claims', claim), { pid });
      await batch.commit();
      return claim;
    }),

    // ---- Secret Santa ----
    saveDraw: guard(async (eid, assignments) => {
      const old = await getDocs(col(eid, 'assignments'));
      const batch = writeBatch(db);
      old.forEach((d) => { if (!(d.id in assignments)) batch.delete(d.ref); });
      for (const [giver, to] of Object.entries(assignments)) batch.set(ev(eid, 'assignments', giver), { to });
      batch.update(ev(eid), { 'santa.status': 'drawn', signupsOpen: false });
      await batch.commit();
    }),

    resetDraw: guard(async (eid) => {
      const old = await getDocs(col(eid, 'assignments'));
      const batch = writeBatch(db);
      old.forEach((d) => batch.delete(d.ref));
      batch.update(ev(eid), { 'santa.status': 'open' });
      await batch.commit();
    }),

    watchMyAssignment(eid, pid, cb) {
      return listen(ev(eid, 'assignments', pid), (s) => (s.exists() ? s.data().to : null), cb);
    },

    watchAllAssignments(eid, cb) {
      return listen(col(eid, 'assignments'), (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data().to])), cb, {});
    },

    // ---- White Elephant ----
    watchGifts(eid, cb) {
      return listen(col(eid, 'gifts'), (snap) => snap.docs.map((d) => ({ id: d.id, teaser: d.data().teaser })), cb, []);
    },

    saveGift: guard(async (eid, pid, gift) => {
      const g = cleanGift(gift);
      if (!g.teaser || !g.title) throw new Error('Please fill in both the wrapped teaser and what the gift is.');
      const batch = writeBatch(db);
      batch.set(ev(eid, 'gifts', pid), { teaser: g.teaser });
      batch.set(ev(eid, 'giftDetails', pid), { title: g.title, details: g.details, link: g.link, image: g.image });
      await batch.commit();
    }),

    async getGiftDetails(eid, giftId) {
      try {
        const s = await getDoc(ev(eid, 'giftDetails', giftId));
        return s.exists() ? s.data() : null;
      } catch { return null; }
    },

    watchGame(eid, cb) { return listen(ev(eid, 'game', 'state'), (s) => (s.exists() ? s.data() : null), cb); },

    startGame: guard(async (eid, config) => {
      await runTransaction(db, async (tx) => {
        const ref = ev(eid, 'game', 'state');
        if ((await tx.get(ref)).exists()) throw new Error('The game has already started.');
        tx.set(ref, { ...gameDocFor(config, []), startedAt: serverTimestamp() });
      });
    }),

    gameAction: guard(async (eid, action) => {
      await runTransaction(db, async (tx) => {
        const ref = ev(eid, 'game', 'state');
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('The game has not started.');
        tx.update(ref, nextGameDoc(snap.data(), action));
      });
    }),

    undoGame: guard(async (eid) => {
      await runTransaction(db, async (tx) => {
        const ref = ev(eid, 'game', 'state');
        const snap = await tx.get(ref);
        const g = snap.data();
        if (!g?.actions?.length) throw new Error('Nothing to undo.');
        const actions = g.actions.slice(0, -1);
        tx.update(ref, gameDocFor(g.config, actions, replay(g.config, actions)));
      });
    }),

    resetGame: guard(async (eid) => {
      const batch = writeBatch(db);
      batch.delete(ev(eid, 'game', 'state'));
      await batch.commit();
    }),
  };
}
