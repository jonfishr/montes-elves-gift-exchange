import { html, fmtDate, fmtDateTime, plural } from '../html.js';

export const MODES = {
  santa: { label: 'Secret Santa', icon: '🎅' },
  elephant: { label: 'White Elephant', icon: '🐘' },
};

export function nameOf(ctx, pid) {
  const p = ctx.byId?.get(pid);
  return p ? `${p.firstName} ${p.lastName}` : 'someone who left';
}

export function linkBox(url, { label = 'Copy link', id = '' } = {}) {
  return html`<div class="linkbox">
    <input type="text" readonly value="${url}" ${id ? html`id="${id}"` : ''} aria-label="Link" onfocus="this.select()">
    <button type="button" class="btn small" data-action="copy" data-copy="${url}">${label}</button>
  </div>`;
}

export function rulesList(mode, ev = {}) {
  const limit = ev.elephant?.stealLimit ?? 3;
  const finalSwap = ev.elephant?.finalSwap ?? true;
  if (mode === 'elephant') {
    return html`<ol class="rules">
      <li>Sign up with your first and last name, then <strong>register the gift you're bringing</strong>: a short teaser everyone sees while it's "wrapped", and what it really is (hidden until someone opens it).</li>
      <li>At game time, everyone joins the video call and the <strong>turn order is drawn at random</strong>.</li>
      <li>On your turn, either <strong>open a wrapped gift</strong> or <strong>steal a gift</strong> someone has already opened.</li>
      <li>If your gift is stolen, you go right away: open a wrapped gift or steal a different one. <strong>No stealing back</strong> the gift that was just taken from you.</li>
      <li>${limit > 0 ? html`A gift is <strong>locked after ${plural(limit, 'steal')}</strong> and stays with whoever has it.` : 'There is no limit on how many times a gift can be stolen.'}</li>
      <li>A turn ends when someone opens a wrapped gift. Then the next person in order goes.</li>
      ${finalSwap ? html`<li><strong>Final round:</strong> player #1 (who never got to steal) may swap their gift for any unlocked gift, or keep it.</li>` : ''}
      <li>When the game ends, the site <strong>declares the winner of each gift</strong>. Givers and winners arrange delivery offline.</li>
    </ol>`;
  }
  return html`<ol class="rules">
    <li>Sign up with your first and last name. No email or password needed.</li>
    <li>Fill in your <strong>wishlist</strong> (likes, dislikes, sizes, a wishlist link) so your Secret Santa knows what you like.</li>
    <li>The organizer <strong>draws names</strong>. Everyone gives one gift and gets one gift, nobody draws themselves, and everyone forms one big loop.</li>
    <li>Come back here to see <strong>who you're buying for</strong>, and keep it secret!</li>
    <li>Buy a gift within the budget and arrange delivery offline.</li>
    <li>On <strong>reveal day</strong>, the site shows everyone who their Secret Santa was.</li>
  </ol>`;
}

export function factsList(ev) {
  const items = [];
  if (ev.budget) items.push(html`<li><strong>Budget</strong>${ev.budget}</li>`);
  if (ev.mode === 'santa') {
    if (ev.santa?.deadline) items.push(html`<li><strong>Send gifts by</strong>${fmtDate(ev.santa.deadline)}</li>`);
    if (ev.santa?.revealAt) items.push(html`<li><strong>Reveal</strong>${fmtDateTime(ev.santa.revealAt)}</li>`);
  } else {
    if (ev.elephant?.gameAt) items.push(html`<li><strong>Game time</strong>${fmtDateTime(ev.elephant.gameAt)}</li>`);
    const limit = ev.elephant?.stealLimit ?? 3;
    items.push(html`<li><strong>Steal limit</strong>${limit > 0 ? `Locked after ${plural(limit, 'steal')}` : 'No limit'}</li>`);
  }
  return items.length ? html`<ul class="facts">${items}</ul>` : '';
}

export function landingView({ mode, myEvents, isDemo }) {
  const m = MODES[mode];
  return html`<div class="narrow">
    <section class="hero">
      <div class="emoji" aria-hidden="true">${m.icon}🎁</div>
      <h1>Monte's Elves Holiday Gift Exchange</h1>
      <p class="muted">Run a Secret Santa or White Elephant exchange for a remote team. People join with just their first and last name: no email, no password, nothing to phish.</p>
      <p><a class="btn primary big" href="#/new">Create a new exchange</a></p>
    </section>
    ${myEvents.length ? html`<section class="card">
      <h2>Your exchanges</h2>
      <ul>${myEvents.map((e) => html`<li><a href="#/e/${e.eid}">${e.name || 'Gift exchange'}</a>${e.adminKey ? html` <span class="pill green">organizer</span>` : ''}</li>`)}</ul>
    </section>` : ''}
    <section class="card">
      <h2>${m.icon} How ${m.label} works</h2>
      <p class="muted small">Use the switch at the top to compare the two rule sets. The organizer picks which one an exchange uses, and can change it later.</p>
      ${rulesList(mode)}
    </section>
    <section class="card">
      <h2>Joining an exchange?</h2>
      <p>Open the link your organizer shared in chat. It takes you straight to the sign-up page.</p>
      ${isDemo ? html`<p class="small muted">Demo mode: everything is saved only in this browser. Open more tabs to act as other people.</p>` : ''}
    </section>
  </div>`;
}

export function newEventView() {
  return html`<div class="narrow">
    <form class="card" data-form="create-event">
      <h1>Create a gift exchange</h1>
      <p class="muted">You'll get a link to share with your team and a private organizer link for yourself. You can change everything later.</p>
      <label for="ne-name">Exchange name</label>
      <input id="ne-name" name="name" type="text" maxlength="80" required value="Monte's Elves Holiday Gift Exchange ${new Date().getFullYear()}">
      <label>Which game?</label>
      <label class="check"><input type="radio" name="mode" value="santa" checked> 🎅 Secret Santa</label>
      <label class="check"><input type="radio" name="mode" value="elephant"> 🐘 White Elephant</label>
      <label for="ne-budget">Gift budget <span class="hint">(optional)</span></label>
      <input id="ne-budget" name="budget" type="text" maxlength="40" value="$25">
      <div class="form-actions"><button class="btn primary">Create exchange</button><a class="btn" href="#/">Cancel</a></div>
    </form>
  </div>`;
}

export function eventHeader(ctx) {
  const ev = ctx.event;
  const m = MODES[ev.mode] || MODES.santa;
  return html`<div class="event-title">
    <h1>${ev.name}</h1>
    <span class="pill gold">${m.icon} ${m.label}</span>
    ${ev.signupsOpen ? html`<span class="pill green">Sign-ups open</span>` : html`<span class="pill">Sign-ups closed</span>`}
  </div>`;
}

export function tabsNav(ctx) {
  const t = (tab, label) => html`<a href="#/e/${ctx.eid}${tab === 'me' ? '' : '/' + tab}" ${ctx.tab === tab ? html`aria-current="page"` : ''}>${label}</a>`;
  return html`<nav class="tabs" aria-label="Sections">
    ${t('me', ctx.myPid ? 'My page' : 'Sign up')}
    ${ctx.event.mode === 'elephant' ? t('board', '🎲 Game board') : ''}
    ${t('people', `Who's in (${ctx.participants.length})`)}
    ${ctx.isAdmin ? t('organizer', '⚙️ Organizer') : ''}
  </nav>`;
}

export function signupView(ctx) {
  const ev = ctx.event;
  if (!ev.signupsOpen) {
    return html`<div class="narrow"><div class="card warn">
      <h2>Sign-ups are closed</h2>
      <p>If you already signed up on another device, open the personal return link you saved. Lost it? Ask the organizer for a new one.</p>
    </div></div>`;
  }
  return html`<div class="narrow">
    <form class="card" data-form="signup">
      <h2>Join the exchange</h2>
      <p class="muted">Just your name. No email, no password, nothing to phish. 🎣🚫</p>
      <div class="form-row">
        <div><label for="su-first">First name</label><input id="su-first" name="firstName" type="text" maxlength="40" autocomplete="given-name" required></div>
        <div><label for="su-last">Last name</label><input id="su-last" name="lastName" type="text" maxlength="40" autocomplete="family-name" required></div>
      </div>
      <div class="form-actions"><button class="btn primary">Sign me up</button></div>
      ${ctx.isAdmin ? html`<p class="small muted">You're the organizer. Sign up here only if you're also taking part.</p>` : ''}
    </form>
    ${ctx.participants.length ? html`<p class="center muted">${plural(ctx.participants.length, 'person has', 'people have')} joined so far.</p>` : ''}
    <details class="card" id="rules-details"><summary><strong>How ${MODES[ev.mode].label} works</strong></summary>${rulesList(ev.mode, ev)}</details>
  </div>`;
}

export function peopleView(ctx) {
  const q = (ctx.peopleFilter || '').toLowerCase();
  const list = ctx.participants.filter((p) => !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q));
  const giftIds = new Set(ctx.gifts.map((g) => g.id));
  const elephant = ctx.event.mode === 'elephant';
  return html`<div class="card">
    <div class="row spread">
      <h2>${plural(ctx.participants.length, 'person', 'people')} signed up</h2>
      <input id="people-filter" type="search" placeholder="Search names…" value="${ctx.peopleFilter || ''}" data-input="people-filter" style="max-width:240px" aria-label="Search names">
    </div>
    ${list.length ? html`<ul class="people">${list.map((p) => html`<li>${p.firstName} ${p.lastName}${p.id === ctx.myPid ? html` <span class="pill green">you</span>` : ''}${elephant && giftIds.has(p.id) ? html` <span title="Gift registered">🎁</span>` : ''}</li>`)}</ul>`
      : html`<p class="muted">${q ? 'No matches.' : 'Nobody yet. Share the link!'}</p>`}
    ${elephant ? html`<p class="small muted">🎁 = gift registered for the game.</p>` : ''}
  </div>`;
}

/** Personal return link. `collapsible: false` keeps it always visible. */
export function returnLinkCard(ctx, { collapsible = true } = {}) {
  const body = html`<p class="small">This personal link signs you back in as <strong>${nameOf(ctx, ctx.myPid)}</strong> on any phone or computer.
    Treat it like a session token: don't share it.</p>
    ${ctx.myClaim ? linkBox(ctx.links.returnLink(ctx.myPid, ctx.myClaim)) : html`<p class="small muted">Loading…</p>`}`;
  const title = '🔑 Use this on another device';
  return collapsible
    ? html`<details class="card" id="return-link-card"><summary><strong>${title}</strong></summary>${body}</details>`
    : html`<div class="card" id="return-link-card"><h3>${title}</h3>${body}</div>`;
}
