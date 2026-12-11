// Demo store: keeps everything in this browser's localStorage so the whole site can be
// tried (and tested) without Firebase. Each browser TAB is a different person, so you can
// open a few tabs to play several participants. Tabs update each other live.
//
// It mirrors the Firebase store's behaviour, including who may see what.

import {
  randomId, defaultEvent, checkNewName, cleanName, cleanWishlist, cleanGift, nextGameDoc, gameDocFor,
} from './common.js';
import { replay } from '../logic/whiteElephant.js';

const DB_KEY = 'gx-demo-db-v1';
const UID_KEY = 'gx-demo-uid';

const FIRST = ['Avery', 'Jordan', 'Riley', 'Morgan', 'Casey', 'Taylor', 'Jamie', 'Quinn', 'Rowan', 'Skyler',
  'Harper', 'Emerson', 'Dakota', 'Reese', 'Parker', 'Sage', 'Hayden', 'Kendall', 'Logan', 'Blake',
  'Cameron', 'Drew', 'Elliot', 'Finley', 'Gray', 'Hollis', 'Indigo', 'Jules', 'Kai', 'Lane'];
const LAST = ['Nguyen', 'Garcia', 'Smith', 'Patel', 'Johnson', 'Kim', 'Lopez', 'Brown', 'Davis', 'Martinez',
  'Wilson', 'Anderson', 'Thomas', 'Moore', 'Jackson', 'White', 'Harris', 'Clark', 'Lewis', 'Walker',
  'Young', 'Allen', 'King', 'Wright', 'Scott', 'Torres', 'Hill', 'Green', 'Adams', 'Baker'];
const LIKES = ['coffee, hiking, sci-fi novels', 'board games and puzzles', 'baking, anything lemon', 'plants! succulents especially',
  'running gear, podcasts', 'cozy socks, tea', 'music — vinyl, jazz', 'cooking, hot sauce', 'art supplies, sketchbooks', 'gaming, LEGO'];
const GIFTS = [
  ['Something to keep you warm', 'Weighted throw blanket'], ['Small but mighty', 'Bluetooth mini speaker'],
  ['For the kitchen wizard', 'Hot sauce sampler set'], ['Desk upgrade', 'Mechanical keyboard wrist rest'],
  ['Brain teaser', '1000-piece puzzle'], ['Caffeine required', 'Pour-over coffee kit'],
  ['Green thumb', 'Self-watering herb garden'], ['Self-care', 'Spa gift set'],
  ['Game night', 'Party card game'], ['Light it up', 'Sunrise alarm clock'],
  ['Read me', 'Bestselling mystery novel'], ['Snack attack', 'Gourmet popcorn tin'],
];

export function createDemoStore() {
  let uid = sessionStorage.getItem(UID_KEY);
  if (!uid) { uid = 'demo-' + randomId(10); sessionStorage.setItem(UID_KEY, uid); }

  const watchers = new Set();
  const load = () => {
    try { return JSON.parse(localStorage.getItem(DB_KEY)) || { events: {} }; } catch { return { events: {} }; }
  };
  const save = (db) => { localStorage.setItem(DB_KEY, JSON.stringify(db)); notify(); };
  const notify = () => { for (const w of watchers) w.check(); };
  window.addEventListener('storage', (e) => { if (e.key === DB_KEY) notify(); });

  function watch(compute, cb) {
    const w = {
      last: undefined,
      check() {
        let value;
        try { value = compute(load()); } catch (err) { console.error(err); return; }
        const json = JSON.stringify(value);
        if (json !== this.last) { this.last = json; cb(value === undefined ? null : JSON.parse(json)); }
      },
    };
    watchers.add(w);
    queueMicrotask(() => w.check());
    return () => watchers.delete(w);
  }

  // Run a change against the database; `fn` may throw to abort.
  async function mutate(eid, fn) {
    const db = load();
    const ev = eid ? db.events[eid] : null;
    if (eid && !ev) throw new Error('This event no longer exists.');
    const result = fn(ev, db);
    save(db);
    return result;
  }

  const isAdmin = (ev) => !!ev?.admins?.[uid];
  const myPid = (ev) => {
    const pid = ev?.members?.[uid]?.pid;
    return pid && ev.participants[pid] ? pid : null;
  };
  const requireAdmin = (ev) => { if (!isAdmin(ev)) throw new Error('Only the organizer can do that.'); };
  const participantList = (ev) => Object.entries(ev.participants).map(([id, p]) => ({ id, ...p }));

  function setPath(obj, path, value) {
    const parts = path.split('.');
    let o = obj;
    for (const k of parts.slice(0, -1)) o = o[k] ??= {};
    o[parts.at(-1)] = value;
  }

  function addParticipant(ev, { firstName, lastName }, member) {
    const names = checkNewName(participantList(ev), firstName, lastName);
    const pid = randomId(12);
    const claim = randomId(24);
    ev.participants[pid] = { ...names, wishlist: cleanWishlist(), createdBy: uid, joinedAt: Date.now() };
    ev.claims[claim] = { pid };
    if (member) ev.members[uid] = { pid, claim };
    return { pid, claim };
  }

  return {
    kind: 'demo',
    get uid() { return uid; },
    async init() { return uid; },

    async createEvent({ name, mode, budget }) {
      const db = load();
      const eid = randomId(16);
      const adminKey = randomId(24);
      db.events[eid] = {
        event: { ...defaultEvent({ name, uid, mode, budget }), createdAt: Date.now() },
        admins: { [uid]: { key: adminKey } },
        adminKeys: { [adminKey]: true },
        participants: {}, claims: {}, members: {}, assignments: {}, gifts: {}, giftDetails: {}, game: null,
      };
      save(db);
      return { eventId: eid, adminKey };
    },

    watchEvent(eid, cb) { return watch((db) => db.events[eid]?.event ?? null, cb); },

    async updateEvent(eid, patch) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        for (const [k, v] of Object.entries(patch)) setPath(ev.event, k, v);
      });
    },

    async claimAdmin(eid, key) {
      return mutate(eid, (ev) => {
        if (!ev.adminKeys[key]) throw new Error('That organizer link is not valid.');
        ev.admins[uid] = { key };
      });
    },

    watchIsAdmin(eid, cb) { return watch((db) => isAdmin(db.events[eid]), cb); },

    watchParticipants(eid, cb) {
      return watch((db) => {
        const ev = db.events[eid];
        if (!ev) return [];
        return participantList(ev).map(({ id, firstName, lastName, wishlist, joinedAt }) => ({ id, firstName, lastName, wishlist, joinedAt }));
      }, cb);
    },

    watchMyPid(eid, cb) { return watch((db) => myPid(db.events[eid]), cb); },

    async signUp(eid, names) {
      return mutate(eid, (ev) => {
        if (!ev.event.signupsOpen) throw new Error('Sign-ups are closed.');
        if (myPid(ev)) throw new Error('This browser is already signed up.');
        return addParticipant(ev, names, true);
      });
    },

    async addParticipantAsAdmin(eid, names) {
      return mutate(eid, (ev) => { requireAdmin(ev); return addParticipant(ev, names, false); });
    },

    async claimParticipant(eid, pid, claim) {
      return mutate(eid, (ev) => {
        if (ev.claims[claim]?.pid !== pid || !ev.participants[pid]) throw new Error('That return link is not valid any more. Ask the organizer for a new one.');
        ev.members[uid] = { pid, claim };
      });
    },

    async getMyClaim(eid) {
      const ev = load().events[eid];
      const m = ev?.members?.[uid];
      return m && ev.participants[m.pid] ? m.claim : null;
    },

    async updateParticipant(eid, pid, patch) {
      return mutate(eid, (ev) => {
        if (!isAdmin(ev) && myPid(ev) !== pid) throw new Error('You can only edit your own details.');
        const p = ev.participants[pid];
        if (!p) throw new Error('That person is no longer signed up.');
        if ('firstName' in patch || 'lastName' in patch) {
          Object.assign(p, checkNewName(participantList(ev), patch.firstName ?? p.firstName, patch.lastName ?? p.lastName, pid));
        }
        if ('wishlist' in patch) p.wishlist = cleanWishlist(patch.wishlist);
      });
    },

    async removeParticipant(eid, pid) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        delete ev.participants[pid];
        delete ev.assignments[pid];
        delete ev.gifts[pid];
        delete ev.giftDetails[pid];
        for (const [c, v] of Object.entries(ev.claims)) if (v.pid === pid) delete ev.claims[c];
        for (const [u, v] of Object.entries(ev.members)) if (v.pid === pid) delete ev.members[u];
      });
    },

    async newReturnLink(eid, pid) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        for (const [c, v] of Object.entries(ev.claims)) if (v.pid === pid) delete ev.claims[c];
        const claim = randomId(24);
        ev.claims[claim] = { pid };
        return claim;
      });
    },

    // ---- Secret Santa ----
    async saveDraw(eid, assignments) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        ev.assignments = {};
        for (const [giver, to] of Object.entries(assignments)) ev.assignments[giver] = { to };
        ev.event.santa.status = 'drawn';
        ev.event.signupsOpen = false;
      });
    },

    async resetDraw(eid) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        ev.assignments = {};
        ev.event.santa.status = 'open';
      });
    },

    watchMyAssignment(eid, pid, cb) {
      return watch((db) => {
        const ev = db.events[eid];
        if (!ev || (myPid(ev) !== pid && !isAdmin(ev))) return null;
        return ev.assignments[pid]?.to ?? null;
      }, cb);
    },

    watchAllAssignments(eid, cb) {
      return watch((db) => {
        const ev = db.events[eid];
        if (!ev || (!isAdmin(ev) && ev.event.santa.status !== 'revealed')) return {};
        return Object.fromEntries(Object.entries(ev.assignments).map(([g, v]) => [g, v.to]));
      }, cb);
    },

    // ---- White Elephant ----
    watchGifts(eid, cb) {
      return watch((db) => {
        const ev = db.events[eid];
        if (!ev) return [];
        return Object.entries(ev.gifts).map(([id, g]) => ({ id, teaser: g.teaser }));
      }, cb);
    },

    async saveGift(eid, pid, gift) {
      return mutate(eid, (ev) => {
        if (myPid(ev) !== pid) throw new Error('You can only register your own gift.');
        if (ev.game) throw new Error('The game has started, so gifts are locked in.');
        const g = cleanGift(gift);
        if (!g.teaser || !g.title) throw new Error('Please fill in both the wrapped teaser and what the gift is.');
        ev.gifts[pid] = { teaser: g.teaser };
        ev.giftDetails[pid] = { title: g.title, details: g.details, link: g.link, image: g.image };
      });
    },

    async getGiftDetails(eid, giftId) {
      const ev = load().events[eid];
      if (!ev) return null;
      const opened = ev.game?.openedIds?.includes(giftId);
      if (!opened && myPid(ev) !== giftId) return null;
      return ev.giftDetails[giftId] ?? null;
    },

    watchGame(eid, cb) { return watch((db) => db.events[eid]?.game ?? null, cb); },

    async startGame(eid, config) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        if (ev.game) throw new Error('The game has already started.');
        ev.game = { ...gameDocFor(config, []), startedAt: Date.now() };
      });
    },

    async gameAction(eid, action) {
      return mutate(eid, (ev) => {
        if (!ev.game) throw new Error('The game has not started.');
        if (!isAdmin(ev) && myPid(ev) !== ev.game.activePid) throw new Error("It isn't your turn.");
        ev.game = { ...ev.game, ...nextGameDoc(ev.game, action) };
      });
    },

    async undoGame(eid) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        if (!ev.game?.actions?.length) throw new Error('Nothing to undo.');
        const actions = ev.game.actions.slice(0, -1);
        ev.game = { ...ev.game, ...gameDocFor(ev.game.config, actions, replay(ev.game.config, actions)) };
      });
    },

    async resetGame(eid) {
      return mutate(eid, (ev) => { requireAdmin(ev); ev.game = null; });
    },

    // ---- Demo-only helpers ----
    async seedDemo(eid, count, { withGifts = true } = {}) {
      return mutate(eid, (ev) => {
        requireAdmin(ev);
        const taken = new Set(participantList(ev).map((p) => `${p.firstName} ${p.lastName}`.toLowerCase()));
        let added = 0;
        for (let i = 0; added < count && i < count * 20; i++) {
          const first = FIRST[Math.floor(Math.random() * FIRST.length)];
          const last = LAST[Math.floor(Math.random() * LAST.length)];
          const key = `${first} ${last}`.toLowerCase();
          if (taken.has(key)) continue;
          taken.add(key);
          const pid = randomId(12);
          ev.participants[pid] = {
            firstName: cleanName(first), lastName: cleanName(last), createdBy: 'seed', joinedAt: Date.now() + added,
            wishlist: cleanWishlist({ likes: LIKES[added % LIKES.length], dislikes: added % 3 ? '' : 'strong scents', sizes: added % 2 ? 'M' : 'L' }),
          };
          ev.claims[randomId(24)] = { pid };
          if (withGifts && !ev.game) {
            const [teaser, title] = GIFTS[added % GIFTS.length];
            ev.gifts[pid] = { teaser };
            ev.giftDetails[pid] = { title, details: '', link: '' };
          }
          added++;
        }
        return added;
      });
    },

    async resetDemo() { localStorage.removeItem(DB_KEY); notify(); },
  };
}
