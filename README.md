# 🎁 Monte's Elves Holiday Gift Exchange

A static website (made for GitHub Pages) that runs an office **Secret Santa** or **White Elephant** gift exchange for a remote team. People sign up with just a **first and last name**: no email, no password. It's built for 50+ people.

A switch at the top of the page toggles between the two rule sets. The organizer controls it, and each game keeps its own progress when you switch.

**To put it online, follow [SETUP.md](SETUP.md).** Until then it runs in demo mode in your browser.

## Features

**Everyone**
- Join from a shared link with first + last name. The browser remembers you, and a personal "return link" signs you in on other devices.
- All times are shown in each person's own time zone.
- Works on phones.

**🎅 Secret Santa**
- Wishlists: likes, things to avoid, sizes, and a wishlist link.
- The organizer draws names. Everyone gives one gift and gets one, nobody draws themselves, and the draw forms one big loop (no A↔B swaps).
- Exclusions, e.g. partners or a manager and their report, never draw each other.
- Your giftee's name is blurred until you click it, in case you're sharing your screen.
- On reveal day, everyone sees who their Secret Santa was, plus the full "who gave to whom" list.

**🐘 White Elephant** (played live on a video call)
- Everyone registers their gift: a public "wrapped" teaser, plus the real item, which stays hidden until opened. The real item can include an optional **photo** (JPG, PNG, WebP or GIF up to 10 MB; shrunk automatically in the browser to a small JPEG, with location data removed) and a **link to the product page**.
- The turn order is drawn at random.
- On each turn, a player opens a wrapped gift or steals an opened one.
- A player whose gift is stolen goes right away, and can't steal the same gift straight back.
- Gifts lock after N steals (default 3, adjustable, or no limit).
- An optional final round lets player #1 swap with any unlocked gift.
- Players act from their own device, or the organizer clicks for them. The organizer can also undo moves and reset the game.
- A live board for screen-sharing, with the turn order and a play-by-play.
- At the end, the board **declares the winner of each gift** and lets you copy the list. Delivery is arranged offline.

## Running it locally

It's plain HTML/CSS/JavaScript with no build step. Serve the folder with any static file server, for example:

```bash
ruby -run -e httpd . -p 8000
```

Then open <http://localhost:8000>. With `js/config.js` left as `null` you get demo mode. Each browser tab acts as a different person, and tabs update each other live. The Organizer tab has buttons to add 10 or 50 sample people.

## Tests

The rules logic (the Secret Santa draw and the White Elephant engine) has automated tests. Open `tests/index.html` from the local server above, or run them with Node:

```bash
node tests/run.mjs
```

## Project layout

```
index.html               the single page
css/style.css            styles (light and dark mode)
js/app.js                routing, live data, actions
js/config.js             ← paste your Firebase config here
js/logic/draw.js         Secret Santa draw (pure, tested)
js/logic/whiteElephant.js  White Elephant rules engine (pure, tested)
js/store/demo.js         in-browser demo storage
js/store/firebase.js     Firestore + anonymous sign-in
js/ui/views/*.js         page views
firestore.rules          database security rules (paste into Firebase)
tests/                   logic tests
```
