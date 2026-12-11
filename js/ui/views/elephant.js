import { html, safeUrl, plural } from '../html.js';
import { nameOf, factsList, rulesList, returnLinkCard } from './common.js';
import { legalMoves, isLocked, results } from '../../logic/whiteElephant.js';
import { safeImage, IMAGE_LIMITS } from '../image.js';

// Stable but meaningless display order for gifts, so a gift's position on the board
// doesn't give away who brought it (the turn order would).
function displayOrder(ctx, ids) {
  const h = (s) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
  return [...ids].sort((a, b) => h(ctx.eid + a) - h(ctx.eid + b));
}

export const giftTitle = (ctx, g) => ctx.details[g]?.title || 'a gift';

function photoField(ctx, d, locked) {
  const img = safeImage(ctx.pendingImage !== undefined ? ctx.pendingImage : d.image);
  return html`<label for="gf-image">Photo <span class="hint">(optional, shown when opened)</span></label>
    ${img ? html`<div class="img-preview"><img src="${img}" alt="Photo of your gift">
      ${locked ? '' : html`<button type="button" class="btn small" data-action="gift-image-remove">Remove photo</button>`}</div>` : ''}
    ${locked ? (img ? '' : html`<p class="small muted">No photo.</p>`) : html`
      <input id="gf-image" type="file" accept="${IMAGE_LIMITS.types.join(',')}" data-change="gift-image" ${ctx.imageBusy ? 'disabled' : ''}>
      <p class="small muted">${ctx.imageBusy ? '⏳ Shrinking your photo…' : 'JPG, PNG, WebP or GIF, up to 10 MB. It is shrunk automatically and any location data is removed.'}</p>`}`;
}

/** Small photo + product link for an opened gift. */
function giftMedia(ctx, g, { withLink = true } = {}) {
  const d = ctx.details[g] || {};
  const img = safeImage(d.image);
  const link = withLink ? safeUrl(d.link) : null;
  return html`${img ? html`<img class="gift-photo" src="${img}" alt="Photo of ${d.title || 'the gift'}" loading="lazy">` : ''}
    ${link ? html`<a class="small" href="${link}" target="_blank" rel="noopener noreferrer">Product page ↗</a>` : ''}`;
}

function giftNumberMap(ctx, ids) {
  return new Map(displayOrder(ctx, ids).map((g, i) => [g, i + 1]));
}

export function elephantMeView(ctx) {
  const ev = ctx.event;
  const me = ctx.byId.get(ctx.myPid);
  const myGift = ctx.gifts.find((g) => g.id === ctx.myPid);
  const d = ctx.details[ctx.myPid] || {};
  const st = ctx.gameState;
  const inGame = st?.config.order.includes(ctx.myPid);
  const holding = st?.giftOf[ctx.myPid];

  let status;
  if (!ctx.game) {
    status = myGift
      ? html`<div class="card highlight"><h2>✅ Your gift is registered</h2><p>You're all set for the game. You can still edit it below until the organizer starts the game.</p></div>`
      : html`<div class="card warn"><h2>🎁 Register your gift</h2><p>Tell us about the gift you're bringing so it can go on the board. Only people who register a gift can play.</p></div>`;
  } else if (st?.phase === 'done') {
    status = holding
      ? html`<div class="card highlight center"><p class="muted">🎉 The game is over. You won…</p>
          <p style="font-size:1.6rem;font-weight:800;color:var(--primary)">${giftTitle(ctx, holding)}</p>
          <div class="won-media">${giftMedia(ctx, holding)}</div>
          <p>brought by <strong>${nameOf(ctx, holding)}</strong>. Arrange delivery with them offline.</p>
          <p><a class="btn" href="#/e/${ctx.eid}/board">See all winners</a></p></div>`
      : html`<div class="card"><h2>The game is over</h2><p><a href="#/e/${ctx.eid}/board">See who won each gift</a>.</p></div>`;
  } else if (!inGame) {
    status = html`<div class="card"><h2>The game is on!</h2><p>You didn't register a gift before it started, so you're watching this one. <a href="#/e/${ctx.eid}/board">Watch the game board</a>.</p></div>`;
  } else if (st.active === ctx.myPid) {
    status = html`<div class="turn-banner mine">🎉 It's your turn!
      <div class="sub">${st.phase === 'finalSwap' ? 'Final round: swap for any unlocked gift, or keep yours.' : 'Open a wrapped gift or steal an opened one.'}</div>
      <p style="margin-top:.75rem"><a class="btn primary big" href="#/e/${ctx.eid}/board">Go to the game board</a></p></div>`;
  } else {
    status = html`<div class="card"><h2>🎲 The game is on</h2>
      <p>${holding ? html`You're holding <strong>${giftTitle(ctx, holding)}</strong>${isLocked(st, holding) ? ' 🔒 (locked, it\'s yours!)' : ''}.` : 'You haven\'t got a gift yet.'}
      It's <strong>${nameOf(ctx, st.active)}</strong>'s turn.</p>
      <p><a class="btn primary" href="#/e/${ctx.eid}/board">Open the game board</a></p></div>`;
  }

  const locked = !!ctx.game;
  return html`<div class="grid-2">
    <div class="stack">
      <div class="card"><h2>Hi ${me?.firstName}! 👋</h2>${factsList(ev)}</div>
      ${status}
    </div>
    <div class="stack">
      <form class="card" data-form="gift">
        <h2>🎁 The gift I'm bringing</h2>
        ${locked ? html`<p class="small muted">The game has started, so gifts are locked in.</p>` : ''}
        <fieldset ${locked ? 'disabled' : ''} style="border:0;padding:0;margin:0">
          <label for="gf-teaser">Wrapped teaser <span class="hint">(everyone sees this before it's opened)</span></label>
          <input id="gf-teaser" name="teaser" type="text" maxlength="140" required value="${myGift?.teaser || ''}" placeholder="e.g. Something to keep you cozy">
          <label for="gf-title">What it really is <span class="hint">(encrypted until opened 🔐)</span></label>
          <input id="gf-title" name="title" type="text" maxlength="100" required value="${d.title || ''}" placeholder="e.g. Fleece throw blanket">
          <label for="gf-details">More details <span class="hint">(optional, shown when opened)</span></label>
          <textarea id="gf-details" name="details" maxlength="500">${d.details || ''}</textarea>
          ${photoField(ctx, d, locked)}
          <label for="gf-link">Product page link <span class="hint">(optional, if there is one; shown when opened)</span></label>
          <input id="gf-link" name="link" type="url" maxlength="500" value="${d.link || ''}" placeholder="https://www.example.com/product">
          ${locked ? '' : html`<div class="form-actions"><button class="btn primary">${myGift ? 'Update my gift' : 'Register my gift'}</button>
            ${ctx.pendingImage !== undefined ? html`<span class="small" style="color:var(--gold)">Photo change not saved yet</span>` : ''}</div>`}
        </fieldset>
        ${ev.budget ? html`<p class="small muted">Budget: ${ev.budget}. Delivery is arranged offline after the game.</p>` : ''}
      </form>
      ${returnLinkCard(ctx, { collapsible: false })}
      <details class="card" id="rules-details"><summary><strong>How White Elephant works</strong></summary>${rulesList('elephant', ev)}</details>
    </div>
  </div>`;
}

function logLine(ctx, e) {
  const n = (p) => nameOf(ctx, p);
  const t = (g) => html`“${giftTitle(ctx, g)}”`;
  switch (e.type) {
    case 'open': return html`<strong>${n(e.by)}</strong> opened ${t(e.gift)}`;
    case 'steal': return html`<strong>${n(e.by)}</strong> stole ${t(e.gift)} from ${n(e.from)}${e.locked ? ' 🔒 now locked' : ''}`;
    case 'swap': return html`<strong>${n(e.by)}</strong> swapped ${t(e.gave)} for ${t(e.gift)} with ${n(e.from)}`;
    case 'keep': return html`<strong>${n(e.by)}</strong> kept ${t(e.gift)}`;
    default: return '';
  }
}

export function boardView(ctx) {
  const st = ctx.gameState;
  if (ctx.gameError) {
    return html`<div class="card danger"><h2>Game data problem</h2><p>${ctx.gameError}</p>
      ${ctx.isAdmin ? html`<button class="btn" data-action="we-undo">Undo the last move</button>` : ''}</div>`;
  }
  if (!ctx.game || !st) {
    const ids = ctx.gifts.map((g) => g.id).filter((id) => ctx.byId.has(id));
    const nums = giftNumberMap(ctx, ids);
    const teaser = new Map(ctx.gifts.map((g) => [g.id, g.teaser]));
    return html`<div class="card">
      <h2>🎲 The game hasn't started yet</h2>
      <p>${plural(ids.length, 'gift is', 'gifts are')} on the table. ${ctx.isAdmin ? html`Start the game from the <a href="#/e/${ctx.eid}/organizer">Organizer</a> tab when everyone's on the call.` : 'The organizer will start the game on the video call.'}</p>
    </div>
    <div class="gifts">${displayOrder(ctx, ids).map((g) => html`<div class="gift wrapped"><span class="ribbon"></span>
      <span class="num">#${nums.get(g)}</span><span class="teaser">${teaser.get(g)}</span></div>`)}</div>`;
  }

  const order = st.config.order;
  const nums = giftNumberMap(ctx, order);
  const teaser = new Map(ctx.gifts.map((g) => [g.id, g.teaser]));
  const canAct = st.phase !== 'done' && (ctx.isAdmin || ctx.myPid === st.active);
  const mineToAct = st.phase !== 'done' && ctx.myPid === st.active;
  const moves = legalMoves(st);
  const opened = new Set(st.opened);

  let banner;
  if (st.phase === 'done') {
    banner = html`<div class="turn-banner">🎉 Game over! Final access review: here's who won each gift.</div>`;
  } else {
    const who = nameOf(ctx, st.active);
    const chained = st.phase === 'playing' && st.active !== order[st.turn];
    const sub = st.phase === 'finalSwap'
      ? `Final round: ${mineToAct ? 'you' : who} may swap for any unlocked gift, or keep the current one.`
      : chained ? `${mineToAct ? 'Your' : `${who}'s`} gift was just stolen, so ${mineToAct ? 'you pick' : 'they pick'} again (no stealing it straight back).`
        : 'Open a wrapped gift or steal an opened one.';
    banner = html`<div class="turn-banner ${mineToAct ? 'mine' : ''}">
      ${st.phase === 'finalSwap' ? 'Final round · ' : html`Turn ${st.turn + 1} of ${order.length} · `}${mineToAct ? "🎉 It's your turn!" : html`${who} is up`}
      <div class="sub">${sub}${canAct && !mineToAct ? ' You can click on their behalf as the organizer.' : ''}${canAct ? ' Click a gift below.' : ''}</div>
      ${canAct && st.phase === 'finalSwap' ? html`<div class="form-actions"><button class="btn primary" data-action="we-keep">Keep “${giftTitle(ctx, st.giftOf[st.active])}”</button></div>` : ''}
    </div>`;
  }

  const giftCard = (g) => {
    const num = nums.get(g);
    if (!opened.has(g)) {
      const clickable = canAct && st.phase === 'playing' && moves.open.includes(g);
      const inner = html`<span class="ribbon"></span><span class="num">#${num}${g === ctx.myPid ? ' · yours' : ''}</span>
        <span class="teaser">${teaser.get(g) || 'Wrapped gift'}</span>`;
      return clickable
        ? html`<button type="button" class="gift wrapped" data-action="we-open" data-gift="${g}" aria-label="Open gift #${num}: ${teaser.get(g)}">${inner}</button>`
        : html`<div class="gift wrapped">${inner}</div>`;
    }
    const d = ctx.details[g] || {};
    const holder = st.holderOf[g];
    const locked = isLocked(st, g);
    const blocked = st.blocked === g && st.phase === 'playing';
    const steals = st.steals[g] || 0;
    const limit = st.config.stealLimit;
    const action = st.phase === 'playing' ? (moves.steal.includes(g) ? 'we-steal' : null) : st.phase === 'finalSwap' ? (moves.swap.includes(g) ? 'we-swap' : null) : null;
    const clickable = canAct && action;
    const cls = `gift opened ${locked ? 'locked' : ''} ${blocked ? 'blocked' : ''} ${holder === ctx.myPid ? 'mine' : ''} ${clickable ? 'can-act' : ''}`;
    return html`<div class="${cls}">
      <span class="num">#${num}</span>
      ${giftMedia(ctx, g, { withLink: false })}
      <span class="title">${d.title || '…'}</span>
      ${d.details ? html`<span class="small">${d.details}</span>` : ''}
      ${safeUrl(d.link) ? html`<a class="small" href="${safeUrl(d.link)}" target="_blank" rel="noopener noreferrer">Product page ↗</a>` : ''}
      <span class="steals">${locked ? '🔒 Locked' : limit > 0 ? `Stolen ${steals}/${limit}` : `Stolen ${plural(steals, 'time')}`}${blocked ? ' · can’t steal back now' : ''}</span>
      <span class="holder">${holder === ctx.myPid ? html`<strong>You</strong> have it` : html`Held by <strong>${nameOf(ctx, holder)}</strong>`}</span>
      ${clickable ? html`<button type="button" class="btn small ${action === 'we-steal' ? 'danger' : 'primary'}" data-action="${action}" data-gift="${g}"
        aria-label="${action === 'we-steal' ? 'Steal' : 'Swap for'} ${d.title || 'gift'} from ${nameOf(ctx, holder)}">${action === 'we-steal' ? '🫳 Steal' : '🔁 Swap'}</button>` : ''}
    </div>`;
  };

  const watching = ctx.myPid && !order.includes(ctx.myPid) && st.phase !== 'done';
  return html`
    ${banner}
    ${watching ? html`<div class="card warn small">👀 <strong>You're watching this game.</strong> Only people who registered a gift before it started get a turn.</div>` : ''}
    ${st.phase === 'done' ? elephantResults(ctx) : ''}
    <div class="board-layout">
      <section aria-label="Gifts">
        <div class="gifts">${displayOrder(ctx, order).map(giftCard)}</div>
      </section>
      <aside class="stack">
        ${ctx.isAdmin ? html`<div class="card"><h3>Organizer controls</h3>
          <div class="row">
            <button class="btn small" data-action="we-undo" ${st.log.length ? '' : 'disabled'}>↶ Undo last move</button>
            ${st.phase === 'playing' ? html`<button class="btn small" data-action="we-open-random">Open a random gift for them</button>` : ''}
          </div></div>` : ''}
        <div class="card"><h3>Turn order</h3>
          <ol class="order">${order.map((p, i) => {
            const cls = st.phase !== 'done' && p === st.active ? 'now' : i < st.turn ? 'done' : '';
            return html`<li class="${cls}"><span class="n">${i + 1}.</span><span>${nameOf(ctx, p)}${p === ctx.myPid ? ' (you)' : ''}</span></li>`;
          })}</ol></div>
        <div class="card"><h3>What's happened</h3>
          ${st.log.length ? html`<ul class="log">${[...st.log].reverse().map((e) => html`<li>${logLine(ctx, e)}</li>`)}</ul>` : html`<p class="muted small">Nothing yet.</p>`}
        </div>
      </aside>
    </div>`;
}

export function elephantResults(ctx) {
  const st = ctx.gameState;
  const rows = results(st).sort((a, b) => nameOf(ctx, a.winner).localeCompare(nameOf(ctx, b.winner)));
  return html`<div class="card highlight">
    <div class="row spread"><h2>🏆 Winners</h2><button class="btn small" data-action="copy-elephant-results">Copy list</button></div>
    <div class="table-wrap"><table class="results">
      <thead><tr><th>Winner</th><th>Gift</th><th>Brought by</th></tr></thead>
      <tbody>${rows.map((r) => {
        const img = safeImage(ctx.details[r.gift]?.image);
        const link = safeUrl(ctx.details[r.gift]?.link);
        return html`<tr><td class="winner">${nameOf(ctx, r.winner)}</td>
          <td><div class="result-gift">${img ? html`<img class="thumb" src="${img}" alt="" loading="lazy">` : ''}
            <span>${giftTitle(ctx, r.gift)}${link ? html` <a href="${link}" target="_blank" rel="noopener noreferrer" aria-label="Product page for ${giftTitle(ctx, r.gift)}">↗</a>` : ''}</span></div></td>
          <td>${nameOf(ctx, r.from)}</td></tr>`;
      })}</tbody>
    </table></div>
    <p class="small muted">Each gift's giver arranges delivery with its winner offline.</p>
  </div>`;
}

export function elephantOrganizerPanel(ctx) {
  const st = ctx.gameState;
  const giftIds = new Set(ctx.gifts.filter((g) => g.teaser).map((g) => g.id));
  const ready = ctx.participants.filter((p) => giftIds.has(p.id));
  const notReady = ctx.participants.filter((p) => !giftIds.has(p.id));
  return html`<div class="card">
    <h2>🐘 White Elephant game</h2>
    ${!ctx.game ? html`
      <p><strong>${ready.length}</strong> of ${ctx.participants.length} people have registered a gift.</p>
      ${notReady.length ? html`<details id="we-missing" class="small"><summary>Still need a gift from ${plural(notReady.length, 'person', 'people')}</summary>
        <p>${notReady.map((p) => `${p.firstName} ${p.lastName}`).join(', ')}</p></details>` : ''}
      <p class="small muted">Starting draws a random turn order and locks in the gifts. People without a registered gift will watch.</p>
      <div class="form-actions">
        <button class="btn primary" data-action="we-start" ${ready.length < 2 ? 'disabled' : ''}>Start the game with ${plural(ready.length, 'player')}</button>
      </div>`
    : html`
      <p>${st?.phase === 'done' ? '🎉 The game is over.' : st?.phase === 'finalSwap' ? 'Final round in progress.' : `Turn ${(st?.turn ?? 0) + 1} of ${st?.config.order.length}.`}</p>
      <div class="form-actions">
        <a class="btn primary" href="#/e/${ctx.eid}/board">Open the game board</a>
        <button class="btn" data-action="we-undo" ${st?.log.length ? '' : 'disabled'}>↶ Undo last move</button>
        <button class="btn danger" data-action="we-reset">Reset game</button>
      </div>`}
  </div>`;
}
