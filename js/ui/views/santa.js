import { html, safeUrl, plural } from '../html.js';
import { nameOf, factsList, rulesList, returnLinkCard } from './common.js';

function wishlistDl(w = {}) {
  const link = safeUrl(w.link);
  const rows = [
    w.likes && html`<dt>Likes</dt><dd>${w.likes}</dd>`,
    w.dislikes && html`<dt>Please avoid</dt><dd>${w.dislikes}</dd>`,
    w.sizes && html`<dt>Sizes</dt><dd>${w.sizes}</dd>`,
    link && html`<dt>Wishlist link</dt><dd><a href="${link}" target="_blank" rel="noopener noreferrer">${link}</a></dd>`,
  ].filter(Boolean);
  return rows.length ? html`<dl class="wish">${rows}</dl>` : html`<p class="muted">They haven't filled in a wishlist yet. Check back later!</p>`;
}

function statusPill(status) {
  if (status === 'revealed') return html`<span class="pill gold">🎉 Revealed</span>`;
  if (status === 'drawn') return html`<span class="pill green">Names drawn</span>`;
  return html`<span class="pill">Waiting for the draw</span>`;
}

export function santaMeView(ctx) {
  const ev = ctx.event;
  const me = ctx.byId.get(ctx.myPid);
  const status = ev.santa?.status || 'open';
  const w = me?.wishlist || {};
  const recipient = ctx.myAssignment ? ctx.byId.get(ctx.myAssignment) : null;
  const mySanta = status === 'revealed'
    ? Object.entries(ctx.allAssignments || {}).find(([, to]) => to === ctx.myPid)?.[0]
    : null;

  return html`<div class="grid-2">
    <div class="stack">
      <div class="card">
        <div class="row spread"><h2>Hi ${me?.firstName}! 👋</h2>${statusPill(status)}</div>
        ${factsList(ev)}
      </div>

      ${status === 'open' ? html`<div class="card">
        <h2>🎅 Names haven't been drawn yet</h2>
        <p>Once everyone has signed up, the organizer will draw names and your giftee will appear right here. Meanwhile, fill in your wishlist →</p>
      </div>` : ''}

      ${status !== 'open' && recipient ? html`<div class="card highlight assignment">
        <p class="muted">You are the Secret Santa for…</p>
        <p class="who ${ctx.revealMine ? '' : 'blur'}" data-action="unblur" title="Click to show" role="button" tabindex="0">${recipient.firstName} ${recipient.lastName}</p>
        ${ctx.revealMine ? html`<p class="small muted">🤫 Keep it secret: this is strictly need-to-know.</p>` : html`<p class="small muted">Redacted in case you're sharing your screen. Click to decrypt.</p>`}
      </div>
      ${ctx.revealMine ? html`<div class="card"><h3>${recipient.firstName}'s wishlist</h3>${wishlistDl(recipient.wishlist)}</div>` : ''}` : ''}

      ${status !== 'open' && !recipient && ctx.myAssignment === null ? html`<div class="card warn">
        <h2>You're not in this draw</h2>
        <p>You may have joined after names were drawn. Ask the organizer to redraw.</p>
      </div>` : ''}

      ${status === 'revealed' ? html`<div class="card highlight center">
        <p class="muted">Your Secret Santa was…</p>
        <p class="who" style="font-size:1.8rem;font-weight:800;color:var(--primary)">${mySanta ? nameOf(ctx, mySanta) : '—'}</p>
      </div>
      ${resultsTable(ctx)}` : ''}
    </div>

    <div class="stack">
      <form class="card" data-form="wishlist">
        <h2>📝 My wishlist</h2>
        <p class="small muted">Only helpful hints. Your Secret Santa sees this, and so can everyone else.</p>
        <label for="wl-likes">Things I like</label>
        <textarea id="wl-likes" name="likes" maxlength="600" placeholder="Hobbies, favorite snacks, colors, teams…">${w.likes || ''}</textarea>
        <label for="wl-dislikes">Please avoid <span class="hint">(allergies, dislikes)</span></label>
        <textarea id="wl-dislikes" name="dislikes" maxlength="400">${w.dislikes || ''}</textarea>
        <label for="wl-sizes">Sizes <span class="hint">(optional)</span></label>
        <input id="wl-sizes" name="sizes" type="text" maxlength="200" value="${w.sizes || ''}" placeholder="e.g. Shirt M, socks 9–11">
        <label for="wl-link">Wishlist link <span class="hint">(optional)</span></label>
        <input id="wl-link" name="link" type="url" maxlength="500" value="${w.link || ''}" placeholder="https://…">
        <div class="form-actions"><button class="btn primary">Save wishlist</button></div>
      </form>
      <details class="card" id="rules-details"><summary><strong>How Secret Santa works</strong></summary>${rulesList('santa', ev)}</details>
      ${returnLinkCard(ctx)}
    </div>
  </div>`;
}

export function resultsTable(ctx) {
  const pairs = Object.entries(ctx.allAssignments || {})
    .map(([giver, to]) => ({ giver: nameOf(ctx, giver), to: nameOf(ctx, to) }))
    .sort((a, b) => a.to.localeCompare(b.to));
  if (!pairs.length) return '';
  return html`<div class="card">
    <div class="row spread"><h2>🎁 Who gave to whom</h2>
      <button class="btn small" data-action="copy-santa-results">Copy list</button></div>
    <div class="table-wrap"><table class="results">
      <thead><tr><th>Recipient</th><th>Secret Santa</th></tr></thead>
      <tbody>${pairs.map((p) => html`<tr><td>${p.to}</td><td>${p.giver}</td></tr>`)}</tbody>
    </table></div>
  </div>`;
}

export function santaOrganizerPanel(ctx) {
  const ev = ctx.event;
  const status = ev.santa?.status || 'open';
  const exclusions = ev.santa?.exclusions || [];
  const people = [...ctx.participants];
  const assigned = ctx.allAssignments || {};
  const missing = status !== 'open' ? people.filter((p) => !(p.id in assigned)) : [];
  const stale = status !== 'open' && Object.entries(assigned).some(([g, to]) => !ctx.byId.has(g) || !ctx.byId.has(to));
  const options = people.map((p) => html`<option value="${p.id}">${p.firstName} ${p.lastName}</option>`);

  return html`<div class="card">
    <div class="row spread"><h2>🎅 Secret Santa draw</h2>${statusPill(status)}</div>

    ${status === 'open' ? html`
      <p>${plural(people.length, 'person has', 'people have')} signed up. Drawing names closes sign-ups.</p>
      <div class="form-actions">
        <button class="btn primary" data-action="santa-draw" ${people.length < 2 ? 'disabled' : ''}>Draw names now</button>
      </div>` : ''}

    ${status !== 'open' ? html`
      ${missing.length || stale ? html`<div class="card warn small">
        ⚠️ The roster changed after the draw${missing.length ? html`: <strong>${missing.map((p) => `${p.firstName} ${p.lastName}`).join(', ')}</strong> ${missing.length === 1 ? 'is' : 'are'} not in it` : ''}.
        Redraw so everyone is included. (Everyone will get a new giftee.)
      </div>` : html`<p>Names are drawn for ${plural(Object.keys(assigned).length, 'person', 'people')}. Everyone can now see who they're buying for.</p>`}
      <div class="form-actions">
        ${status === 'drawn' ? html`<button class="btn primary" data-action="santa-reveal">🎉 Reveal Secret Santas to everyone</button>` : html`<button class="btn" data-action="santa-unreveal">Hide the reveal again</button>`}
        <button class="btn" data-action="santa-redraw">Redraw names</button>
        <button class="btn danger" data-action="santa-reset">Cancel draw</button>
      </div>
      <details id="santa-peek" class="small" style="margin-top:1rem">
        <summary>Show all pairings (spoilers, for troubleshooting only)</summary>
        ${resultsTable(ctx)}
      </details>` : ''}
  </div>

  <div class="card">
    <h2>🚫 Exclusions</h2>
    <p class="small muted">Separation of duties: pairs who should never draw each other, such as partners or a manager and their direct report. Applies in both directions on the next draw.</p>
    ${people.length >= 2 ? html`<form class="row" data-form="add-exclusion">
      <select name="a" id="ex-a" aria-label="First person" required><option value="">Choose…</option>${options}</select>
      <span>and</span>
      <select name="b" id="ex-b" aria-label="Second person" required><option value="">Choose…</option>${options}</select>
      <button class="btn">Add</button>
    </form>` : html`<p class="muted small">Add exclusions once people sign up.</p>`}
    ${exclusions.length ? html`<ul>${exclusions.map((x, i) => html`<li>${nameOf(ctx, x.a)} ↔ ${nameOf(ctx, x.b)}
      <button class="btn small" data-action="remove-exclusion" data-index="${i}" aria-label="Remove exclusion">✕</button></li>`)}</ul>` : ''}
  </div>`;
}
