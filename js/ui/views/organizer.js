import { html, toLocalInput, plural } from '../html.js';
import { linkBox } from './common.js';
import { santaOrganizerPanel } from './santa.js';
import { elephantOrganizerPanel } from './elephant.js';

export function organizerView(ctx) {
  const ev = ctx.event;
  const giftIds = new Set(ctx.gifts.map((g) => g.id));
  const elephant = ev.mode === 'elephant';
  const q = (ctx.rosterFilter || '').toLowerCase();
  const roster = ctx.participants.filter((p) => !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q));

  return html`<div class="grid-2">
    <div class="stack">
      <div class="card">
        <h2>📣 Share with your team</h2>
        <p class="small">Post this link in your team chat. Anyone with it can sign up.</p>
        ${linkBox(ctx.links.join, { id: 'join-link' })}
        ${ctx.adminKey ? html`<p class="small" style="margin-top:1rem"><strong>Your private organizer link.</strong> Think of it as admin credentials: use it to manage this exchange from another device, and apply least privilege (share it only with a co-organizer).</p>
        ${linkBox(ctx.links.admin, { id: 'admin-link' })}` : ''}
      </div>

      ${elephant ? elephantOrganizerPanel(ctx) : santaOrganizerPanel(ctx)}

      <form class="card" data-form="settings">
        <h2>⚙️ Settings</h2>
        <label for="st-name">Exchange name</label>
        <input id="st-name" name="name" type="text" maxlength="80" required value="${ev.name}">
        <div class="form-row">
          <div><label for="st-budget">Gift budget</label><input id="st-budget" name="budget" type="text" maxlength="40" value="${ev.budget || ''}"></div>
          <div><label>&nbsp;</label><label class="check"><input type="checkbox" id="st-open" name="signupsOpen" ${ev.signupsOpen ? 'checked' : ''}> Sign-ups open</label></div>
        </div>
        <h3 style="margin-top:1rem">🎅 Secret Santa</h3>
        <div class="form-row">
          <div><label for="st-deadline">Send gifts by</label><input id="st-deadline" name="deadline" type="date" value="${ev.santa?.deadline || ''}"></div>
          <div><label for="st-reveal">Reveal day &amp; time</label><input id="st-reveal" name="revealAt" type="datetime-local" value="${toLocalInput(ev.santa?.revealAt)}"></div>
        </div>
        <h3 style="margin-top:1rem">🐘 White Elephant</h3>
        <div class="form-row">
          <div><label for="st-game">Game day &amp; time</label><input id="st-game" name="gameAt" type="datetime-local" value="${toLocalInput(ev.elephant?.gameAt)}"></div>
          <div><label for="st-limit">Lock a gift after <span class="hint">(steals, 0 = never)</span></label>
            <input id="st-limit" name="stealLimit" type="number" min="0" max="10" value="${ev.elephant?.stealLimit ?? 3}" ${ctx.game ? 'disabled' : ''}></div>
        </div>
        <label class="check"><input type="checkbox" id="st-final" name="finalSwap" ${ev.elephant?.finalSwap !== false ? 'checked' : ''} ${ctx.game ? 'disabled' : ''}> Final round: player #1 may swap at the end</label>
        ${ctx.game ? html`<p class="small muted">Game rules can't change while a game is running. Reset the game to change them.</p>` : ''}
        <p class="small muted">Times are entered in your time zone and shown to everyone in theirs.</p>
        <div class="form-actions"><button class="btn primary">Save settings</button></div>
      </form>

      ${ctx.isDemo ? html`<div class="card warn">
        <h2>🧪 Demo tools</h2>
        <p class="small">Fill the exchange with sample people to try it out. Sample people come with wishlists and gifts.</p>
        <div class="row">
          <button class="btn small" data-action="demo-seed" data-count="10">Add 10 sample people</button>
          <button class="btn small" data-action="demo-seed" data-count="50">Add 50 sample people</button>
          <button class="btn small danger" data-action="demo-reset">Erase all demo data</button>
        </div>
      </div>` : ''}
    </div>

    <div class="stack">
      <div class="card">
        <div class="row spread">
          <h2>👥 Roster (${ctx.participants.length})</h2>
          <input id="roster-filter" type="search" placeholder="Search…" value="${ctx.rosterFilter || ''}" data-input="roster-filter" style="max-width:200px" aria-label="Search roster">
        </div>
        <form class="row" data-form="admin-add" style="margin:.5rem 0 1rem">
          <input id="aa-first" name="firstName" type="text" placeholder="First name" maxlength="40" required style="flex:1;min-width:110px" aria-label="First name">
          <input id="aa-last" name="lastName" type="text" placeholder="Last name" maxlength="40" required style="flex:1;min-width:110px" aria-label="Last name">
          <button class="btn">Add person</button>
        </form>
        ${roster.length ? html`<div class="table-wrap"><table>
          <thead><tr><th>Name</th><th>${elephant ? 'Gift' : 'Wishlist'}</th><th></th></tr></thead>
          <tbody>${roster.map((p) => {
            const w = p.wishlist || {};
            const hasWish = !!(w.likes || w.dislikes || w.sizes || w.link);
            return html`<tr>
              <td>${p.firstName} ${p.lastName}${p.id === ctx.myPid ? html` <span class="pill green">you</span>` : ''}</td>
              <td>${elephant ? (giftIds.has(p.id) ? '🎁 yes' : html`<span class="muted">not yet</span>`) : (hasWish ? '✓' : html`<span class="muted">empty</span>`)}</td>
              <td><div class="row-actions">
                <button class="btn small" data-action="rename" data-pid="${p.id}">Rename</button>
                <button class="btn small" data-action="new-link" data-pid="${p.id}" title="Make a new personal return link (the old one stops working)">New link</button>
                <button class="btn small danger" data-action="remove" data-pid="${p.id}">Remove</button>
              </div></td></tr>`;
          })}</tbody></table></div>`
        : html`<p class="muted">${q ? 'No matches.' : 'Nobody has signed up yet.'}</p>`}
        <p class="small muted">Lost link? Use <strong>New link</strong> and send it to them privately. ${plural(ctx.participants.length, 'person', 'people')} total.</p>
      </div>
    </div>
  </div>`;
}
