// Helpers shared by the demo store and the Firebase store.
import { replay } from '../logic/whiteElephant.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Unguessable random id (default 20 chars ≈ 115 bits). */
export function randomId(length = 20) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export function defaultEvent({ name, uid, mode = 'santa', budget = '$25' }) {
  return {
    name: String(name || '').trim().slice(0, 80) || "Monte's Elves Holiday Gift Exchange",
    createdBy: uid,
    mode: mode === 'elephant' ? 'elephant' : 'santa', // the switch at the top of the page
    budget: String(budget ?? '').trim().slice(0, 40),
    signupsOpen: true,
    santa: { status: 'open', deadline: '', revealAt: '', exclusions: [] },
    elephant: { gameAt: '', stealLimit: 3, finalSwap: true },
  };
}

export function cleanName(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

export function nameKey(first, last) {
  return `${cleanName(first)} ${cleanName(last)}`.toLowerCase();
}

/** Throws a friendly error if a name is invalid or already taken. */
export function checkNewName(participants, firstName, lastName, exceptPid = null) {
  const f = cleanName(firstName);
  const l = cleanName(lastName);
  if (!f || !l) throw new Error('Please enter both a first and a last name.');
  const key = nameKey(f, l);
  const clash = participants.find((p) => p.id !== exceptPid && nameKey(p.firstName, p.lastName) === key);
  if (clash) {
    throw new Error(`Someone named ${f} ${l} has already signed up. If that's you, open your personal return link ` +
      `(or ask the organizer for a new one). Otherwise, add a middle initial so people can tell you apart.`);
  }
  return { firstName: f, lastName: l };
}

/** Keep only web links (http/https); anything else is rejected with a friendly error. */
function cleanLink(v) {
  const s = String(v ?? '').trim().slice(0, 500);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch { /* fall through */ }
  throw new Error('Links must be web addresses starting with https://');
}

export function cleanWishlist(w = {}) {
  const s = (v, n) => String(v ?? '').trim().slice(0, n);
  return {
    likes: s(w.likes, 600),
    dislikes: s(w.dislikes, 400),
    sizes: s(w.sizes, 200),
    link: cleanLink(w.link),
  };
}

export function cleanGift(g = {}) {
  const s = (v, n) => String(v ?? '').trim().slice(0, n);
  return {
    teaser: s(g.teaser, 140),
    title: s(g.title, 100),
    details: s(g.details, 500),
    link: cleanLink(g.link),
    image: cleanImage(g.image),
  };
}

/** Photos are small JPEG data URLs made in the browser (see js/ui/image.js). */
export const MAX_IMAGE_CHARS = 200_000;
function cleanImage(v) {
  if (!v) return '';
  const s = String(v);
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)) throw new Error('That photo could not be saved. Please choose it again.');
  if (s.length > MAX_IMAGE_CHARS) throw new Error('That photo is too large. Please choose a smaller one.');
  return s;
}

/** Next stored game document after one action. Throws RuleError when illegal. */
export function nextGameDoc(doc, action) {
  const actions = [...(doc.actions || []), action];
  const state = replay(doc.config, actions);
  return gameDocFor(doc.config, actions, state);
}

export function gameDocFor(config, actions, state = replay(config, actions)) {
  return {
    config,
    actions,
    activePid: state.active ?? null,
    openedIds: [...state.opened],
    phase: state.phase,
  };
}
