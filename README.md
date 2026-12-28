# Piko

A real-time, multiplayer party game about how well you know each other. Players
join a shared room from their phones with a 4-digit code. Each round one player
is the **ranker**: they pick a prompt + a deck of 5 cards and secretly rank
them. Everyone else, on their own phones, **guesses the ranker's order**. You
score one point per position you guessed correctly. The ranker rotates every
round, so everyone gets a turn. Guess your friends — be *kindred*.

<p align="center">
  <img
    src="https://github.com/user-attachments/assets/eb9454ed-742f-4758-aaaa-934c91ef8194"
    alt="App screenshot 1"
    height="500"
  />
  &nbsp;&nbsp;
  <img
    src="https://github.com/user-attachments/assets/a9a36489-343e-4931-98eb-b6de28504be61"
    alt="App screenshot 2"
    height="500"
  />
</p
  
```
phases:  lobby → prompt → ranking → reveal → (prompt | gameOver)
```

## Architecture

- **Backend (Go + gorilla/websocket).** Actor-style: one goroutine per room owns
  that room's state, so game logic is plain sequential code with no mutexes. Only
  the hub uses a mutex, purely to map join codes → rooms. The server is the
  single source of truth and broadcasts the full game state after every change.
- **Frontend (React + Vite + Tailwind).** A pure renderer of the server `state`.
  It never computes scores; it just stores the latest `state` and
  `myId` and draws the screen for the current phase. Drag-to-reorder uses
  `framer-motion`.

> **All state lives in memory on a single instance.** A restart wipes active
> games and you can run only **one** instance. This is intentional for a casual,
> short-session game. Scaling horizontally would require sticky routing on the
> join code (so a room's connections all land on one instance) or moving room
> state into Redis with Pub/Sub — not built here.
>
> A dropped socket (locked phone, switched app) does **not** remove the player
> or move the host. The seat stays for 3 minutes, and the phone reconnects with
> the same player id. **Leave** removes them immediately. Uploaded photos stay
> in `uploads/`; the host's deck list is also remembered in that phone's
> `localStorage`.

```
.
├── server/          # Go backend (main, hub, room, client) + /upload, /healthz
├── web/             # React frontend (Vite)
├── Dockerfile       # multi-stage: build web → build Go → distroless runtime
├── Caddyfile        # TLS termination so the browser can use wss://
└── test-client.html # raw websocket client for poking at the room loop
```

## Local development

You need **Go 1.22+** and **Node 18+**.

### 1. Run the backend

```bash
cd server
go mod download
go run .
# Kindred server listening on :8080
```

This serves `/ws`, `POST /upload`, `/uploads/*`, and `GET /healthz` on
`http://localhost:8080`. (It also serves a built frontend from `./static` if one
is present, but in dev you use Vite instead.)

The server reads a gitignored `.env` in the repo root (or `server/.env`) on
startup. Put the Pinterest token there — never in source:

```bash
# .env  (see .env.example)
PINTEREST_ACCESS_TOKEN=your-token
```

Sanity-check the room loop without the React app by opening `test-client.html`
in a browser, or:

```bash
curl http://localhost:8080/healthz   # -> ok
```

### 2. Run the frontend

```bash
cd web
npm install
npm run dev
# Vite on http://localhost:5173
```

In dev the frontend connects the websocket directly to
`ws://localhost:8080/ws` and proxies `/upload`, `/uploads`, and `/pinterest` to
the Go server (see `web/vite.config.js`). Open `http://localhost:5173` in a
couple of browser tabs (or phones on the same network) to play.

To point the frontend at a different backend, set env vars before building/
running:

```bash
VITE_WS_BASE=wss://kindred.example.com   # websocket origin
VITE_HTTP_BASE=https://kindred.example.com  # /upload + image origin (optional)
```

## Build & deploy

### Single container (recommended)

The Dockerfile builds the frontend, compiles a static Go binary, and serves
both from one origin (so `wss://` and `/upload` share the host):

```bash
docker build -t kindred .
docker run -p 8080:8080 kindred
```

Now `http://localhost:8080` serves the full app.

### TLS with Caddy

Browsers require `wss://` (secure WebSockets) on HTTPS pages. Put Caddy in front
to terminate TLS — it auto-provisions Let's Encrypt certs and proxies WebSocket
upgrades transparently:

1. Point a domain at your host and edit `Caddyfile` (replace
   `kindred.example.com`).
2. Run the container (`docker run -p 8080:8080 kindred`).
3. Run Caddy: `caddy run --config ./Caddyfile`.

Visit `https://kindred.example.com` and the frontend will automatically use
`wss://kindred.example.com/ws`.

### Vercel + Render

Vercel serves the website. Render runs the Go server: live games, accounts,
login email, and uploaded pictures. A later change is a push to GitHub; with
auto-deploy on, both services rebuild from that push. `VITE_WS_BASE` and
`VITE_HTTP_BASE` are read at build time, so change them in Vercel and redeploy
the site when the Render address changes.

1. **Render.** Use the blueprint in `render.yaml`, or open the existing service
   and deploy this repo with root directory `server`. In Environment, set:
   - `ALLOWED_ORIGINS` = `https://<your-app>.vercel.app` (no `*`)
   - `PUBLIC_ORIGIN` = the same public site, used when Checkout has no browser origin
   - `RESEND_API_KEY` and `RESEND_FROM` so login codes are emailed
   - `PINTEREST_ACCESS_TOKEN` if keyword search should use that token
   - `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` before charging for Premium
     Point the Stripe webhook at `https://<render-host>/billing/webhook`.
     Checkout charges €2.99 a month or €24.90 a year for Piko Pro and
     turns automatic tax off, so those amounts are the full charge and
     Checkout does not collect VAT.
   - `PIKO_PROMO_CODES` to add Piko Pro promo codes. The browser never
     decides whether a code is real. A lifetime code marks the signed-in
     account as Pro with no Stripe subscription. A percent code lowers
     the amount Checkout charges. Put the value only in the host
     environment, not in the repo. Example shape, with placeholders rather
     than real codes:
     `<lifetime-code>:lifetime:5,<percent-code>:percent:50:50`.
     Restart the server after changing it. Local runs also accept the
     test-only codes `PIKOTESTLIFE` and `PIKOTEST50`. Those are not
     production secrets and they stay off on Render.
   - `OWNER_DASHBOARD_SECRET` to open the private owner dashboard at
     `/owner`. Leave it empty to keep the dashboard closed. Put the
     value only in the host environment, not in the repo. Restart the
     server after changing it. The dashboard lists stored reviews,
     accounts with created time and Pro status, and used promo codes.
   The free instance sleeps when idle and its disk is replaced on a new
   deploy, which clears accounts and pictures. To keep them, add a Render disk
   mounted at `/var/data` and set `DATA_DIR=/var/data`.
2. **Vercel.** Root directory `web`. Set `VITE_WS_BASE` and `VITE_HTTP_BASE`
   to the Render URL (`wss://` and `https://`, no trailing slash), then
   redeploy. See `web/.env.example`.
3. Open the Vercel URL. Host, join, saving a deck, and the login email all go
   to Render. The lobby QR code uses the Vercel address.

## WebSocket protocol

**Server → client**

```jsonc
{ "type": "hello", "you": "<clientId>", "hostId": "<id>" }
{ "type": "state", "state": { /* GameState */ } }
```

`GameState`:

```jsonc
{
  "phase": "lobby|prompt|ranking|reveal|gameOver",
  "hostId": "string",   // controls game flow (start / next / end)
  "rankerId": "string", // whose secret order everyone guesses this round
  "round": 0,
  "prompt": "string",
  "players": [{ "id", "name", "score", "host", "connected" }],
  "cards": [{ "id", "type", "emoji", "label", "src" }],
  "lockedIn": { "<playerId>": ["cardId", ...] },
  "result": { "answer": ["cardId", ...], "roundScore": { "<playerId>": 0 } }
}
```

`result.answer` is the ranker's true order. `lockedIn` reveals *who* has locked
in (for the "n/m locked" indicator) but the frontend does not show other
players' actual orders until `phase === "reveal"`.

**Client → server**

```jsonc
{ "type": "join", "name": "Sam" }
{ "type": "leave" }                                           // explicit exit; removes the seat now
{ "type": "startRound", "prompt": "...", "cards": [ ... ] }  // ranker only
{ "type": "lockIn", "order": ["cardId", ...] }
{ "type": "nextRound" }                                       // host only
{ "type": "endGame" }                                         // host only
```

The server rejects `startRound` from anyone but the current round's ranker, and
`nextRound`/`endGame` from non-hosts. "Start Game" (lobby), "Next Round", and
"Play Again" all use `nextRound`, which advances the round, rotates the ranker
(round-robin by player id), and moves the room into the `prompt` phase so the new
ranker can build their deck.

## Scoring

The ranker's locked order is the answer. Each guesser earns 1 point per position
where their guess matches the ranker's order (0–5). The ranker scores 0 on their
own round. Round scores add to running totals, and the ranker rotates each round
so everyone gets a turn as the subject.

## Languages

The UI ships in 20 languages. The first visit follows the browser or phone
language; the picker on the home screen can override it. To add a language,
append it in `web/src/locales/languages.js`, add `web/src/locales/<code>.js`,
and import that file from `web/src/locales/index.js`.

## Native apps

Capacitor wraps the same web app for iOS and Android. See `STORE.md` for the
store checklist. From `web/`:

```bash
npm run cap:sync
```

The native build talks to `https://sympathie.onrender.com`. Privacy, support,
and account-deletion pages live at `/privacy.html`, `/support.html`, and
`/delete-account.html`.

## Production hardening

- `ALLOWED_ORIGINS` must list the public site. On Render a `*` origin is ignored.
- Uploads, login, image import, and websocket connects are rate-limited per client IP.
  Behind Render the server reads the proxy client IP.
- Login codes lock after 5 failed attempts, including across a new code request
  while the old code is still valid.
- Account deletion cancels a stored Stripe subscription before the account is removed.
- Stripe webhooks at `/billing/webhook` keep Premium in sync after checkout,
  renewal, and cancellation. Set `STRIPE_WEBHOOK_SECRET` on the server.
- Checkout charges €2.99 a month and €24.90 a year for Piko Pro. Those
  amounts are the full charge. The session turns automatic tax off and
  does not send a tax code or tax behavior, so Checkout does not collect
  VAT. That matches a German Kleinunternehmer, who does not charge VAT.
- Promo codes are checked on the server. Add them with `PIKO_PROMO_CODES`
  on the host. Do not commit real codes.
- The owner dashboard at `/owner` stays closed until
  `OWNER_DASHBOARD_SECRET` is set on the server. It is not linked from
  the game.
- The join code is still 4 digits. Collision and guessing remain possible;
  rooms live only in memory on one instance.
