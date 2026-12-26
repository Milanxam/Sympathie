package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

var (
	liveHub    *Hub
	adminLimit = newIPLimiter()
)

func handleAdminPage(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/admin" && r.URL.Path != "/admin/" {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	_, _ = io.WriteString(w, adminHTML)
}

func handleAdminStats(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if !adminLimit.allow(clientIP(r), 30, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	want := strings.TrimSpace(os.Getenv("ADMIN_PASSWORD"))
	if want == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "admin_unconfigured"})
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body) != nil || !adminPasswordOK(want, body.Password) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	accountCount, paying, sessions := 0, 0, 0
	if accounts != nil {
		var err error
		accountCount, paying, sessions, err = accounts.accountStats()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
			return
		}
	}
	rooms := []roomLive{}
	if liveHub != nil {
		rooms = liveHub.snapshot()
	}
	players, connected, hosts := 0, 0, 0
	for _, room := range rooms {
		players += room.Players
		connected += room.Connected
		if room.Host {
			hosts++
		}
	}
	conversion := 0.0
	if accountCount > 0 {
		conversion = float64(paying) / float64(accountCount)
	}
	average := 0.0
	if len(rooms) > 0 {
		average = float64(players) / float64(len(rooms))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"playersNow":   players,
		"connectedNow": connected,
		"rooms":        len(rooms),
		"hosts":        hosts,
		"averageSize":  average,
		"accounts":     accountCount,
		"paying":       paying,
		"conversion":   conversion,
		"signedIn":     sessions,
		"sessions":     rooms,
		"generatedAt":  time.Now().Unix(),
	})
}

func adminPasswordOK(want, got string) bool {
	wantSum := sha256.Sum256([]byte(want))
	gotSum := sha256.Sum256([]byte(got))
	return subtle.ConstantTimeCompare(wantSum[:], gotSum[:]) == 1
}

const adminHTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Sympathie dashboard</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; font-family: Georgia, serif; background: #ece3d0; color: #1a3a4a; }
    main { max-width: 880px; margin: 0 auto; padding: 28px 18px 48px; }
    h1 { margin: 0 0 6px; font-size: 28px; }
    p { margin: 0 0 16px; }
    form, .card { background: #f7f1e4; border-radius: 16px; padding: 16px; }
    input, button { font: inherit; min-height: 44px; border-radius: 12px; }
    input { width: 100%; box-sizing: border-box; padding: 0 12px; border: 1px solid #d9cdb6; }
    button { margin-top: 10px; width: 100%; border: 0; background: #1a3a4a; color: #f7f1e4; font-weight: 700; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 16px 0; }
    .card strong { display: block; font-size: 28px; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: #f7f1e4; border-radius: 16px; overflow: hidden; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e4d8c4; }
    .muted { color: #5d6d74; font-size: 14px; }
    .error { color: #9b2c2c; }
    [hidden] { display: none; }
  </style>
</head>
<body>
  <main>
    <h1>Sympathie dashboard</h1>
    <p class="muted">Private live numbers. This page is not linked from the game.</p>
    <form id="login">
      <label for="password">Dashboard password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button type="submit">Open dashboard</button>
      <p id="error" class="error" hidden></p>
    </form>
    <section id="board" hidden>
      <div class="grid">
        <div class="card">Players now<strong id="players">0</strong></div>
        <div class="card">Open rooms<strong id="rooms">0</strong></div>
        <div class="card">Hosts<strong id="hosts">0</strong></div>
        <div class="card">Average room size<strong id="average">0</strong></div>
        <div class="card">Accounts<strong id="accounts">0</strong></div>
        <div class="card">Paying users<strong id="paying">0</strong></div>
        <div class="card">Conversion<strong id="conversion">0%</strong></div>
        <div class="card">Signed-in sessions<strong id="signedIn">0</strong></div>
      </div>
      <p class="muted" id="updated"></p>
      <table>
        <thead><tr><th>Room</th><th>Phase</th><th>Players</th><th>Connected</th><th>Host</th></tr></thead>
        <tbody id="sessions"></tbody>
      </table>
    </section>
  </main>
  <script>
    const login = document.getElementById("login");
    const board = document.getElementById("board");
    const error = document.getElementById("error");
    let password = sessionStorage.getItem("sympathie.admin") || "";
    async function load() {
      const res = await fetch("/admin/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        sessionStorage.removeItem("sympathie.admin");
        password = "";
        board.hidden = true;
        login.hidden = false;
        error.hidden = false;
        error.textContent = data.error === "admin_unconfigured" ? "Set ADMIN_PASSWORD on the server." : "That password did not work.";
        return;
      }
      login.hidden = true;
      board.hidden = false;
      document.getElementById("players").textContent = data.playersNow;
      document.getElementById("rooms").textContent = data.rooms;
      document.getElementById("hosts").textContent = data.hosts;
      document.getElementById("average").textContent = Number(data.averageSize || 0).toFixed(1);
      document.getElementById("accounts").textContent = data.accounts;
      document.getElementById("paying").textContent = data.paying;
      document.getElementById("conversion").textContent = (Number(data.conversion || 0) * 100).toFixed(1) + "%";
      document.getElementById("signedIn").textContent = data.signedIn;
      document.getElementById("updated").textContent = "Updated " + new Date().toLocaleTimeString();
      const body = document.getElementById("sessions");
      body.replaceChildren();
      for (const room of data.sessions || []) {
        const row = document.createElement("tr");
        for (const value of [room.code, room.phase, room.players, room.connected, room.host ? "yes" : "no"]) {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.appendChild(cell);
        }
        body.appendChild(row);
      }
      if (!(data.sessions || []).length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 5;
        cell.textContent = "No open rooms.";
        row.appendChild(cell);
        body.appendChild(row);
      }
    }
    login.addEventListener("submit", (event) => {
      event.preventDefault();
      password = document.getElementById("password").value;
      sessionStorage.setItem("sympathie.admin", password);
      load();
    });
    if (password) load();
    setInterval(() => { if (password) load(); }, 3000);
  </script>
</body>
</html>
`
