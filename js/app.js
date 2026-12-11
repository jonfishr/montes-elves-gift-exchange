// App shell: routing, live data subscriptions, rendering and all user actions.
import { createStore } from './store/index.js';
import { html, toast, showDialog, copyText, fromLocalInput } from './ui/html.js';
import {
  MODES, landingView, newEventView, eventHeader, tabsNav, signupView, peopleView, linkBox, nameOf,
} from './ui/views/common.js';
import { santaMeView } from './ui/views/santa.js';
import { elephantMeView, boardView, giftTitle } from './ui/views/elephant.js';
import { organizerView } from './ui/views/organizer.js';
import { shrinkImage } from './ui/image.js';
import { drawSecretSanta } from './logic/draw.js';
import { replay, createConfig, shuffled, legalMoves, results } from './logic/whiteElephant.js';

const appEl = document.getElementById('app');
let store;
let route = { name: 'loading' };
let ctx = null; // state for the event currently open
let landingMode = localStorage.getItem('gx-landing-mode') === 'elephant' ? 'elephant' : 'santa';
let renderQueued = false;

// ---------------------------------------------------------------- my events (this browser)
const myEventsKey = () => `gx-my-events-${store.kind}`;
function myEvents() {
  try { return JSON.parse(localStorage.getItem(myEventsKey())) || []; } catch { return []; }
}
function rememberEvent(eid, patch) {
  const list = myEvents();
  const i = list.findIndex((e) => e.eid === eid);
  const next = { ...(i >= 0 ? list[i] : { eid }), ...patch };
  if (i >= 0) list.splice(i, 1);
  list.unshift(next);
  localStorage.setItem(myEventsKey(), JSON.stringify(list.slice(0, 20)));
}

// ---------------------------------------------------------------- links
const base = () => location.origin + location.pathname + location.search;
function linksFor(eid, getKey) {
  return {
    join: `${base()}#/e/${eid}`,
    get admin() { return `${base()}#/e/${eid}/admin/${getKey()}`; },
    returnLink: (pid, claim) => `${base()}#/e/${eid}/r/${pid}/${claim}`,
  };
}

// ---------------------------------------------------------------- routing
function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length) return { name: 'landing' };
  if (parts[0] === 'new') return { name: 'new' };
  if (parts[0] === 'e' && parts[1]) {
    const eid = parts[1];
    if (parts[2] === 'r' && parts[3] && parts[4]) return { name: 'claim', eid, pid: parts[3], claim: parts[4] };
    if (parts[2] === 'admin' && parts[3]) return { name: 'admin', eid, key: parts[3] };
    const tab = ['board', 'people', 'organizer'].includes(parts[2]) ? parts[2] : 'me';
    return { name: 'event', eid, tab };
  }
  return { name: 'notfound' };
}

async function onRoute() {
  const prev = route;
  route = parseRoute();

  if (route.name === 'claim') {
    try {
      await store.claimParticipant(route.eid, route.pid, route.claim);
      rememberEvent(route.eid, {});
      toast('Welcome back! 👋');
    } catch (e) { toast(e.message, 'error'); }
    location.replace(`#/e/${route.eid}`);
    return;
  }
  if (route.name === 'admin') {
    try {
      await store.claimAdmin(route.eid, route.key);
      rememberEvent(route.eid, { adminKey: route.key });
      if (ctx?.eid === route.eid) ctx.adminKey = route.key;
      toast('You are an organizer of this exchange.');
      location.replace(`#/e/${route.eid}/organizer`);
    } catch (e) {
      toast(e.message, 'error');
      location.replace(`#/e/${route.eid}`);
    }
    return;
  }

  if (route.name === 'event') {
    if (!ctx || ctx.eid !== route.eid) openEvent(route.eid);
    ctx.tab = route.tab;
  } else {
    closeEvent();
  }
  if (prev.name !== route.name || prev.tab !== route.tab || prev.eid !== route.eid) window.scrollTo(0, 0);
  render();
}

// ---------------------------------------------------------------- live event data
function openEvent(eid) {
  closeEvent();
  const c = {
    eid, tab: 'me', loaded: false, event: null, isAdmin: false, myPid: undefined,
    participants: [], byId: new Map(), gifts: [], game: null, gameState: null, gameError: null,
    myAssignment: undefined, allAssignments: {}, details: {}, detailsPending: new Set(), myClaim: null,
    isDemo: store.kind === 'demo', adminKey: myEvents().find((e) => e.eid === eid)?.adminKey || null,
    revealMine: false, unsubs: [], subs: {},
  };
  c.links = linksFor(eid, () => c.adminKey);
  ctx = c;
  const on = (u) => c.unsubs.push(u);
  const byName = (a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);

  on(store.watchEvent(eid, (ev) => {
    c.event = ev; c.loaded = true;
    if (ev) rememberEvent(eid, { name: ev.name });
    resubscribe(c); schedule();
  }));
  on(store.watchIsAdmin(eid, (v) => { c.isAdmin = !!v; resubscribe(c); schedule(); }));
  on(store.watchParticipants(eid, (list) => {
    c.participants = [...(list || [])].sort(byName);
    c.byId = new Map(c.participants.map((p) => [p.id, p]));
    schedule();
  }));
  on(store.watchMyPid(eid, (pid) => {
    if (pid !== c.myPid) {
      c.myPid = pid; c.myClaim = null; c.revealMine = false;
      resubscribe(c, true);
      if (pid) {
        store.getMyClaim(eid).then((cl) => { c.myClaim = cl; schedule(); });
        loadDetails(c, [pid], true);
      }
    }
    schedule();
  }));
  on(store.watchGifts(eid, (gifts) => { c.gifts = gifts || []; schedule(); }));
  on(store.watchGame(eid, (game) => {
    c.game = game;
    c.gameState = null; c.gameError = null;
    if (game) {
      try { c.gameState = replay(game.config, game.actions || []); } catch (e) { c.gameError = e.message; }
      loadDetails(c, game.openedIds || []);
    }
    schedule();
  }));
}

// Some listeners depend on who you are and on the draw status (Firestore rules decide
// what's readable), so re-subscribe them when those change.
function resubscribe(c, force = false) {
  const status = c.event?.santa?.status;
  const allKey = `${c.isAdmin}|${status}`;
  if (force || c.subs.allKey !== allKey) {
    c.subs.all?.();
    c.subs.allKey = allKey;
    c.subs.all = store.watchAllAssignments(c.eid, (a) => { c.allAssignments = a || {}; schedule(); });
  }
  const mineKey = `${c.myPid}|${status}`;
  if (force || c.subs.mineKey !== mineKey) {
    c.subs.mine?.();
    c.subs.mineKey = mineKey;
    c.myAssignment = undefined;
    c.subs.mine = c.myPid ? store.watchMyAssignment(c.eid, c.myPid, (to) => { c.myAssignment = to ?? null; schedule(); }) : null;
  }
}

function closeEvent() {
  if (!ctx) return;
  for (const u of ctx.unsubs) u?.();
  ctx.subs.all?.();
  ctx.subs.mine?.();
  ctx = null;
}

function loadDetails(c, ids, force = false) {
  for (const id of ids) {
    if (!force && (c.details[id] || c.detailsPending.has(id))) continue;
    c.detailsPending.add(id);
    store.getGiftDetails(c.eid, id).then((d) => {
      c.detailsPending.delete(id);
      if (d) { c.details[id] = d; schedule(); }
    });
  }
}

// ---------------------------------------------------------------- rendering
function schedule() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(render, 0);
}

function render() {
  renderQueued = false;
  renderChrome();
  let view;
  switch (route.name) {
    case 'landing': view = landingView({ mode: landingMode, myEvents: myEvents(), isDemo: store.kind === 'demo' }); break;
    case 'new': view = newEventView(); break;
    case 'event': view = eventView(); break;
    case 'notfound': view = html`<div class="narrow card"><h2>404: this page has been air-gapped</h2><p><a href="#/">Go home</a></p></div>`; break;
    default: view = html`<p class="loading">Loading…</p>`;
  }
  patch(appEl, view);
}

function eventView() {
  const c = ctx;
  if (!c.loaded) return html`<p class="loading">Loading…</p>`;
  if (!c.event) {
    return html`<div class="narrow card"><h2>Exchange not found</h2>
      <p>Check that you opened the full link your organizer shared.</p><p><a href="#/">Go home</a></p></div>`;
  }
  let body;
  if (c.tab === 'people') body = peopleView(c);
  else if (c.tab === 'organizer') body = c.isAdmin ? organizerView(c) : html`<div class="card"><p>Only organizers can see this page.</p></div>`;
  else if (c.tab === 'board') {
    body = c.event.mode === 'elephant' ? boardView(c)
      : html`<div class="card"><p>The game board is used for White Elephant. This exchange is set to Secret Santa.</p></div>`;
  } else if (c.myPid === undefined) body = html`<p class="loading">Loading…</p>`;
  else if (!c.myPid) body = signupView(c);
  else body = c.event.mode === 'elephant' ? elephantMeView(c) : santaMeView(c);
  return html`${eventHeader(c)}${tabsNav(c)}${body}`;
}

let lastChrome = '';
function renderChrome() {
  let mode = null; let editable = false; let label = '';
  if (route.name === 'event' && ctx?.event) {
    mode = ctx.event.mode; editable = ctx.isAdmin; label = editable ? 'Game:' : 'Game (set by organizer):';
  } else if (route.name === 'landing') {
    mode = landingMode; editable = true; label = 'Rules:';
  }
  const sw = mode ? html`<div class="mode-switch"><span class="label">${label}</span>
    <div class="segmented" role="group" aria-label="Choose game rules">
      ${['santa', 'elephant'].map((m) => html`<button type="button" data-action="set-mode" data-mode="${m}"
        aria-pressed="${String(mode === m)}" ${editable ? '' : 'disabled'}>${MODES[m].icon} ${MODES[m].label}</button>`)}
    </div></div>` : '';
  const banner = store.kind === 'demo'
    ? html`<div class="banner">🧪 <strong>Demo mode</strong>: data is saved only in this browser, and each tab acts as a different person. See SETUP.md to go live.</div>`
    : '';
  const next = String(sw) + '|' + String(banner);
  if (next !== lastChrome) {
    lastChrome = next;
    document.getElementById('mode-switch-slot').innerHTML = String(sw);
    document.getElementById('banner-slot').innerHTML = String(banner);
  }
  const name = ctx?.event?.name;
  document.title = name ? `${name} · ${MODES[ctx.event.mode]?.label}` : "Monte's Elves Holiday Gift Exchange";
}

// Replace content while keeping what the user is typing, focus, and open <details>.
function patch(el, content) {
  const next = String(content);
  if (el._last === next) return;
  el._last = next;
  const keep = [];
  el.querySelectorAll('input[id], textarea[id], select[id]').forEach((f) => {
    if (f.dataset.dirty && f.type !== 'file') keep.push([f.id, f.type === 'checkbox' || f.type === 'radio' ? { checked: f.checked } : { value: f.value }]);
  });
  const openDetails = [...el.querySelectorAll('details[id]')].map((d) => [d.id, d.open]);
  const active = document.activeElement;
  const activeId = active && active !== el && el.contains(active) ? active.id : null;
  let sel = null;
  try { if (activeId) sel = [active.selectionStart, active.selectionEnd]; } catch { /* not a text field */ }

  el.innerHTML = next;

  for (const [id, v] of keep) {
    const f = document.getElementById(id);
    if (!f) continue;
    if ('checked' in v) f.checked = v.checked; else f.value = v.value;
    f.dataset.dirty = '1';
  }
  for (const [id, open] of openDetails) {
    const d = document.getElementById(id);
    if (d) d.open = open;
  }
  if (activeId) {
    const f = document.getElementById(activeId);
    if (f) {
      f.focus({ preventScroll: true });
      if (sel && sel[0] != null) { try { f.setSelectionRange(sel[0], sel[1]); } catch { /* ignore */ } }
    }
  }
}

// ---------------------------------------------------------------- actions
const ask = (msg) => window.confirm(msg);

async function doDraw() {
  const ids = ctx.participants.map((p) => p.id);
  const exclusions = (ctx.event.santa?.exclusions || []).map((x) => [x.a, x.b]);
  const assignments = drawSecretSanta(ids, exclusions);
  await store.saveDraw(ctx.eid, assignments);
  toast(`🎅 Names drawn for ${ids.length} people! Sign-ups are now closed.`);
}

/** People eligible to play White Elephant: still signed up, with a registered gift. */
function playerIds(c) {
  return c.gifts.filter((g) => g.teaser && c.byId.has(g.id)).map((g) => g.id);
}

function gameMove(action) {
  return store.gameAction(ctx.eid, { ...action, by: ctx.gameState.active });
}

const actions = {
  copy: (el) => copyText(el.dataset.copy),

  async 'set-mode'(el) {
    const mode = el.dataset.mode;
    if (route.name === 'landing') {
      landingMode = mode;
      localStorage.setItem('gx-landing-mode', mode);
      render();
      return;
    }
    if (!ctx?.isAdmin || ctx.event.mode === mode) return;
    await store.updateEvent(ctx.eid, { mode });
    toast(`Switched to ${MODES[mode].label} rules. Progress in the other game is kept.`);
  },

  unblur() { ctx.revealMine = true; schedule(); },

  'gift-image-remove'() { ctx.pendingImage = null; schedule(); },

  // Secret Santa
  async 'santa-draw'() {
    if (!ask(`Draw names for all ${ctx.participants.length} people now? This closes sign-ups.`)) return;
    await doDraw();
  },
  async 'santa-redraw'() {
    if (!ask('Redraw names? Everyone will get a NEW giftee, so let people know if they already started shopping.')) return;
    await doDraw();
  },
  async 'santa-reset'() {
    if (!ask('Cancel the draw? Everyone loses their giftee until you draw again.')) return;
    await store.resetDraw(ctx.eid);
    toast('Draw cancelled. You can reopen sign-ups in Settings.');
  },
  async 'santa-reveal'() {
    if (!ask('Reveal everyone\'s Secret Santa now? Everyone will see who gave to whom.')) return;
    await store.updateEvent(ctx.eid, { 'santa.status': 'revealed' });
    toast('🎉 Revealed!');
  },
  async 'santa-unreveal'() {
    await store.updateEvent(ctx.eid, { 'santa.status': 'drawn' });
    toast('The reveal is hidden again.');
  },
  async 'remove-exclusion'(el) {
    const list = [...(ctx.event.santa?.exclusions || [])];
    list.splice(Number(el.dataset.index), 1);
    await store.updateEvent(ctx.eid, { 'santa.exclusions': list });
  },
  'copy-santa-results'() {
    const lines = Object.entries(ctx.allAssignments)
      .map(([g, to]) => `${nameOf(ctx, g)} → ${nameOf(ctx, to)}`)
      .sort();
    copyText(`${ctx.event.name}: Secret Santa results\n${lines.join('\n')}`);
  },

  // White Elephant
  async 'we-start'() {
    // Only people who registered a gift play; everyone else watches.
    const ids = playerIds(ctx);
    if (ids.length < 2) throw new Error('At least 2 people need to register a gift before the game can start.');
    const missing = ctx.participants.length - ids.length;
    if (!ask(`Start the game with ${ids.length} players?${missing ? ` ${missing} people without a registered gift will watch.` : ''}\n\nThis draws a random turn order and locks in the gifts.`)) return;
    const ev = ctx.event.elephant || {};
    const config = createConfig(shuffled(ids), { stealLimit: ev.stealLimit ?? 3, finalSwap: ev.finalSwap !== false });
    await store.startGame(ctx.eid, config);
    toast('🎲 The game has started!');
    location.hash = `#/e/${ctx.eid}/board`;
  },
  async 'we-open'(el) {
    const who = ctx.gameState.active === ctx.myPid ? 'you' : nameOf(ctx, ctx.gameState.active);
    if (!ask(`Open this wrapped gift for ${who}?`)) return;
    await gameMove({ type: 'open', gift: el.dataset.gift });
  },
  async 'we-open-random'() {
    const options = legalMoves(ctx.gameState).open;
    if (!options.length) return;
    if (!ask(`Open a random wrapped gift for ${nameOf(ctx, ctx.gameState.active)}?`)) return;
    await gameMove({ type: 'open', gift: options[Math.floor(Math.random() * options.length)] });
  },
  async 'we-steal'(el) {
    const g = el.dataset.gift;
    const st = ctx.gameState;
    const who = st.active === ctx.myPid ? 'you' : nameOf(ctx, st.active);
    if (!ask(`Steal “${giftTitle(ctx, g)}” from ${nameOf(ctx, st.holderOf[g])} for ${who}?`)) return;
    await gameMove({ type: 'steal', gift: g });
  },
  async 'we-swap'(el) {
    const g = el.dataset.gift;
    const st = ctx.gameState;
    if (!ask(`Swap “${giftTitle(ctx, st.giftOf[st.active])}” for “${giftTitle(ctx, g)}” with ${nameOf(ctx, st.holderOf[g])}? This ends the game.`)) return;
    await gameMove({ type: 'swap', gift: g });
  },
  async 'we-keep'() {
    if (!ask('Keep the current gift and end the game?')) return;
    await gameMove({ type: 'keep' });
  },
  async 'we-undo'() {
    if (!ask('Undo the last move?')) return;
    await store.undoGame(ctx.eid);
    toast('Last move undone.');
  },
  async 'we-reset'() {
    if (!ask('Reset the game? All moves are erased. Gifts stay registered, and a new turn order is drawn when you start again.')) return;
    await store.resetGame(ctx.eid);
    toast('Game reset.');
  },
  'copy-elephant-results'() {
    const lines = results(ctx.gameState).map((r) => `${nameOf(ctx, r.winner)} won “${giftTitle(ctx, r.gift)}” (brought by ${nameOf(ctx, r.from)})`).sort();
    copyText(`${ctx.event.name}: White Elephant winners\n${lines.join('\n')}`);
  },

  // Roster
  async rename(el) {
    const p = ctx.byId.get(el.dataset.pid);
    if (!p) return;
    const firstName = window.prompt('First name', p.firstName);
    if (firstName == null) return;
    const lastName = window.prompt('Last name', p.lastName);
    if (lastName == null) return;
    await store.updateParticipant(ctx.eid, p.id, { firstName, lastName });
    toast('Name updated.');
  },
  async 'new-link'(el) {
    const p = ctx.byId.get(el.dataset.pid);
    if (!p || !ask(`Make a new personal link for ${p.firstName} ${p.lastName}? Their old link will stop working. Devices already signed in stay signed in.`)) return;
    const claim = await store.newReturnLink(ctx.eid, p.id);
    showDialog(html`<h2>New link for ${p.firstName} ${p.lastName}</h2>
      <p>Send this to them privately (e.g. a direct message). It signs them in as themselves.</p>
      ${linkBox(ctx.links.returnLink(p.id, claim))}`);
  },
  async remove(el) {
    const p = ctx.byId.get(el.dataset.pid);
    if (!p) return;
    const st = ctx.gameState;
    if (st && st.phase !== 'done' && st.config.order.includes(p.id)) {
      throw new Error(`${p.firstName} ${p.lastName} is playing in the White Elephant game right now. Reset the game first if you need to remove them.`);
    }
    const extra = ctx.event.santa?.status !== 'open' ? '\n\nNames have already been drawn, so you will need to redraw.' : '';
    if (!ask(`Remove ${p.firstName} ${p.lastName} from the exchange? Their wishlist and gift are deleted.${extra}`)) return;
    await store.removeParticipant(ctx.eid, p.id);
    toast(`${p.firstName} ${p.lastName} removed.`);
  },

  // Demo
  async 'demo-seed'(el) {
    const n = await store.seedDemo(ctx.eid, Number(el.dataset.count));
    toast(`Added ${n} sample people.`);
  },
  async 'demo-reset'() {
    if (!ask('Erase ALL demo data in this browser?')) return;
    await store.resetDemo();
    localStorage.removeItem(myEventsKey());
    location.hash = '#/';
  },
};

// ---------------------------------------------------------------- forms
const forms = {
  async 'create-event'(f, d) {
    const { eventId, adminKey } = await store.createEvent({ name: d.get('name'), mode: d.get('mode'), budget: d.get('budget') });
    rememberEvent(eventId, { name: d.get('name'), adminKey });
    location.hash = `#/e/${eventId}/organizer`;
    toast('🎉 Exchange created! Share the link with your team.');
  },

  async signup(f, d) {
    const { pid, claim } = await store.signUp(ctx.eid, { firstName: d.get('firstName'), lastName: d.get('lastName') });
    rememberEvent(ctx.eid, {});
    showDialog(html`<h2>🎉 You're in, ${String(d.get('firstName')).trim()}!</h2>
      <p>This browser will remember you. To get back in from <strong>another device</strong>, save this personal link
      (bookmark it, or email it to yourself). Don't share it, because it signs you in as you.</p>
      ${linkBox(ctx.links.returnLink(pid, claim))}
      <p class="small muted">You can find this link again at the bottom of your page.</p>`);
  },

  async wishlist(f, d) {
    await store.updateParticipant(ctx.eid, ctx.myPid, {
      wishlist: { likes: d.get('likes'), dislikes: d.get('dislikes'), sizes: d.get('sizes'), link: d.get('link') },
    });
    toast('Wishlist saved ✔');
  },

  async gift(f, d) {
    if (ctx.imageBusy) throw new Error('Please wait until your photo has finished processing.');
    const image = ctx.pendingImage !== undefined ? ctx.pendingImage : (ctx.details[ctx.myPid]?.image || '');
    await store.saveGift(ctx.eid, ctx.myPid, {
      teaser: d.get('teaser'), title: d.get('title'), details: d.get('details'), link: d.get('link'), image,
    });
    ctx.details[ctx.myPid] = { ...(ctx.details[ctx.myPid] || {}), image };
    ctx.pendingImage = undefined;
    loadDetails(ctx, [ctx.myPid], true);
    toast('Gift saved ✔');
  },

  async settings(f, d) {
    const name = String(d.get('name') || '').trim();
    if (!name) throw new Error('Please give the exchange a name.');
    const patch = {
      name: name.slice(0, 80),
      budget: String(d.get('budget') || '').trim().slice(0, 40),
      signupsOpen: d.get('signupsOpen') === 'on',
      'santa.deadline': String(d.get('deadline') || ''),
      'santa.revealAt': fromLocalInput(d.get('revealAt')),
      'elephant.gameAt': fromLocalInput(d.get('gameAt')),
    };
    if (!ctx.game) {
      patch['elephant.stealLimit'] = Math.min(10, Math.max(0, Math.floor(Number(d.get('stealLimit')) || 0)));
      patch['elephant.finalSwap'] = d.get('finalSwap') === 'on';
    }
    await store.updateEvent(ctx.eid, patch);
    toast('Settings saved ✔');
  },

  async 'add-exclusion'(f, d) {
    const a = d.get('a'); const b = d.get('b');
    if (!a || !b) throw new Error('Choose two people.');
    if (a === b) throw new Error('Choose two different people.');
    const list = [...(ctx.event.santa?.exclusions || [])];
    if (list.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) throw new Error('That pair is already excluded.');
    list.push({ a, b });
    await store.updateEvent(ctx.eid, { 'santa.exclusions': list });
    f.reset();
    toast(ctx.event.santa?.status === 'open' ? 'Exclusion added.' : 'Exclusion added. Redraw to apply it.');
  },

  async 'admin-add'(f, d) {
    const firstName = d.get('firstName'); const lastName = d.get('lastName');
    const { pid, claim } = await store.addParticipantAsAdmin(ctx.eid, { firstName, lastName });
    f.reset();
    showDialog(html`<h2>Added ${String(firstName).trim()} ${String(lastName).trim()}</h2>
      <p>Send them this personal link privately so they can open their page:</p>
      ${linkBox(ctx.links.returnLink(pid, claim))}`);
  },
};

// ---------------------------------------------------------------- event wiring
async function runSafely(fn) {
  try { await fn(); } catch (e) {
    console.error(e);
    toast(e?.message || String(e), 'error');
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  runSafely(() => fn(el));
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest('[role="button"][data-action]');
  if (el) { e.preventDefault(); el.click(); }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches?.('input, textarea, select')) t.dataset.dirty = '1';
  if (t.dataset?.input === 'people-filter' && ctx) { ctx.peopleFilter = t.value; schedule(); }
  if (t.dataset?.input === 'roster-filter' && ctx) { ctx.rosterFilter = t.value; schedule(); }
});

// Photo picked for a gift: shrink it right away and keep it until the form is saved.
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset?.change !== 'gift-image' || !ctx || !t.files?.[0]) return;
  const c = ctx;
  const file = t.files[0];
  c.imageBusy = true;
  schedule();
  runSafely(async () => {
    try {
      c.pendingImage = await shrinkImage(file);
      toast('Photo ready. Remember to save your gift.');
    } finally {
      c.imageBusy = false;
      schedule();
    }
  });
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  const fn = forms[f.dataset.form];
  if (!fn) return;
  e.preventDefault();
  const btns = f.querySelectorAll('button');
  btns.forEach((b) => { b.disabled = true; });
  runSafely(async () => {
    await fn(f, new FormData(f));
    f.querySelectorAll('[data-dirty]').forEach((x) => delete x.dataset.dirty);
  }).finally(() => btns.forEach((b) => { b.disabled = false; }));
});

// ---------------------------------------------------------------- boot
(async function boot() {
  try {
    store = await createStore();
    await store.init();
  } catch (e) {
    console.error(e);
    appEl.innerHTML = String(html`<div class="narrow card danger"><h2>Couldn't connect</h2>
      <p>${e?.code === 'auth/operation-not-allowed' || e?.code === 'auth/admin-restricted-operation'
        ? 'Anonymous sign-in is not turned on in Firebase. See SETUP.md, step 2.'
        : 'The site could not reach its database. Check your internet connection and reload.'}</p>
      <p class="small muted">${e?.message || ''}</p></div>`);
    return;
  }
  document.getElementById('footer-mode').textContent = store.kind === 'demo' ? '🧪 Demo mode' : '';
  window.addEventListener('hashchange', onRoute);
  onRoute();
}());
