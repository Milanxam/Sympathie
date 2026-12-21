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
	if !adminRequestOK(w, r) {
		return
	}
	snapshot, err := liveSnapshot()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	if accounts != nil {
		_ = accounts.saveStatSample(snapshot.sample(time.Now().Unix()))
	}
	writeJSON(w, http.StatusOK, snapshot.payload())
}

func handleAdminHistory(w http.ResponseWriter, r *http.Request) {
	if !adminRequestOK(w, r) {
		return
	}
	var body struct {
		Range string `json:"range"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body)
	span := 24 * time.Hour
	bucket := int64(60)
	if body.Range == "week" {
		span = 7 * 24 * time.Hour
		bucket = 60 * 60
	}
	points := []statSample{}
	if accounts != nil {
		samples, err := accounts.statSamples(time.Now().Add(-span).Unix())
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
			return
		}
		points = bucketSamples(samples, bucket)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"range":  map[bool]string{true: "week", false: "day"}[body.Range == "week"],
		"points": points,
	})
}

func adminRequestOK(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return false
	}
	w.Header().Set("Cache-Control", "no-store")
	if !adminLimit.allow(clientIP(r), 60, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return false
	}
	want := strings.TrimSpace(os.Getenv("ADMIN_PASSWORD"))
	if want == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "admin_unconfigured"})
		return false
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, 2048))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return false
	}
	r.Body = io.NopCloser(strings.NewReader(string(raw)))
	var body struct {
		Password string `json:"password"`
	}
	if json.Unmarshal(raw, &body) != nil || !adminPasswordOK(want, body.Password) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return false
	}
	return true
}

func adminPasswordOK(want, got string) bool {
	wantSum := sha256.Sum256([]byte(want))
	gotSum := sha256.Sum256([]byte(got))
	return subtle.ConstantTimeCompare(wantSum[:], gotSum[:]) == 1
}

type liveStats struct {
	Players    int
	Connected  int
	Rooms      []roomLive
	Hosts      int
	Accounts   int
	Paying     int
	SignedIn   int
	Average    float64
	Conversion float64
}

func liveSnapshot() (liveStats, error) {
	var out liveStats
	if accounts != nil {
		accountsCount, paying, sessions, err := accounts.accountStats()
		if err != nil {
			return out, err
		}
		out.Accounts = accountsCount
		out.Paying = paying
		out.SignedIn = sessions
	}
	if liveHub != nil {
		out.Rooms = liveHub.snapshot()
	}
	for _, room := range out.Rooms {
		out.Players += room.Players
		out.Connected += room.Connected
		if room.Host {
			out.Hosts++
		}
	}
	if len(out.Rooms) > 0 {
		out.Average = float64(out.Players) / float64(len(out.Rooms))
	}
	if out.Accounts > 0 {
		out.Conversion = float64(out.Paying) / float64(out.Accounts)
	}
	return out, nil
}

func (s liveStats) sample(at int64) statSample {
	return statSample{
		At:          at,
		Players:     float64(s.Players),
		Connected:   float64(s.Connected),
		Rooms:       float64(len(s.Rooms)),
		Hosts:       float64(s.Hosts),
		AverageSize: s.Average,
		Accounts:    float64(s.Accounts),
		Paying:      float64(s.Paying),
		SignedIn:    float64(s.SignedIn),
		Conversion:  s.Conversion,
	}
}

func (s liveStats) payload() map[string]any {
	return map[string]any{
		"playersNow":   s.Players,
		"connectedNow": s.Connected,
		"rooms":        len(s.Rooms),
		"hosts":        s.Hosts,
		"averageSize":  s.Average,
		"accounts":     s.Accounts,
		"paying":       s.Paying,
		"conversion":   s.Conversion,
		"signedIn":     s.SignedIn,
		"sessions":     s.Rooms,
		"generatedAt":  time.Now().Unix(),
	}
}

func bucketSamples(samples []statSample, bucket int64) []statSample {
	if bucket <= 60 || len(samples) == 0 {
		return samples
	}
	out := []statSample{}
	var current statSample
	var count float64
	flush := func() {
		if count == 0 {
			return
		}
		current.Players /= count
		current.Connected /= count
		current.Rooms /= count
		current.Hosts /= count
		current.AverageSize /= count
		current.Accounts /= count
		current.Paying /= count
		current.SignedIn /= count
		if current.Accounts > 0 {
			current.Conversion = current.Paying / current.Accounts
		}
		out = append(out, current)
	}
	for _, sample := range samples {
		slot := sample.At - sample.At%bucket
		if count == 0 || current.At != slot {
			flush()
			current = statSample{At: slot}
			count = 0
		}
		current.Players += sample.Players
		current.Connected += sample.Connected
		current.Rooms += sample.Rooms
		current.Hosts += sample.Hosts
		current.AverageSize += sample.AverageSize
		current.Accounts += sample.Accounts
		current.Paying += sample.Paying
		current.SignedIn += sample.SignedIn
		count++
	}
	flush()
	return out
}

func sampleStatsLoop() {
	recordStatSample()
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		recordStatSample()
	}
}

func recordStatSample() {
	if accounts == nil {
		return
	}
	snapshot, err := liveSnapshot()
	if err != nil {
		return
	}
	_ = accounts.saveStatSample(snapshot.sample(time.Now().Unix()))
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
    main { max-width: 980px; margin: 0 auto; padding: 28px 18px 48px; }
    h1 { margin: 0 0 6px; font-size: 28px; }
    h2 { margin: 22px 0 8px; font-size: 18px; }
    p { margin: 0 0 16px; }
    form, .card, .chart { background: #f7f1e4; border-radius: 16px; padding: 16px; }
    input, button { font: inherit; min-height: 44px; border-radius: 12px; }
    input { width: 100%; box-sizing: border-box; padding: 0 12px; border: 1px solid #d9cdb6; }
    button { margin-top: 10px; width: 100%; border: 0; background: #1a3a4a; color: #f7f1e4; font-weight: 700; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 16px 0; }
    .card strong { display: block; font-size: 28px; margin-top: 4px; }
    .ranges { display: flex; gap: 8px; margin: 8px 0 12px; }
    .ranges button { width: auto; margin: 0; padding: 0 14px; background: #e7dcc6; color: #1a3a4a; }
    .ranges button[aria-pressed="true"] { background: #1a3a4a; color: #f7f1e4; }
    .charts { display: grid; gap: 12px; }
    svg { width: 100%; height: 180px; display: block; }
    .legend { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; font-size: 13px; }
    .legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 99px; margin-right: 6px; background: var(--swatch); }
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
    <p class="muted">Private live numbers from this game server. This page is not linked from the game.</p>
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
      <div class="ranges">
        <button type="button" id="day" aria-pressed="true">Last day</button>
        <button type="button" id="week" aria-pressed="false">Last week</button>
      </div>
      <p class="muted" id="trendNote">Trends are saved on this server once a minute.</p>
      <div class="charts">
        <div class="chart"><strong>Players and rooms</strong><svg id="playChart" viewBox="0 0 640 180" role="img" aria-label="Players and rooms over time"></svg><div class="legend"><span style="--swatch:#1a3a4a">Players</span><span style="--swatch:#c9842a">Rooms</span></div></div>
        <div class="chart"><strong>Hosts and room size</strong><svg id="hostChart" viewBox="0 0 640 180" role="img" aria-label="Hosts and average room size over time"></svg><div class="legend"><span style="--swatch:#1a3a4a">Hosts</span><span style="--swatch:#2f7d6d">Average room size</span></div></div>
        <div class="chart"><strong>Accounts and paying users</strong><svg id="accountChart" viewBox="0 0 640 180" role="img" aria-label="Accounts and paying users over time"></svg><div class="legend"><span style="--swatch:#1a3a4a">Accounts</span><span style="--swatch:#8a4b2f">Paying users</span></div></div>
        <div class="chart"><strong>Conversion</strong><svg id="conversionChart" viewBox="0 0 640 180" role="img" aria-label="Conversion over time"></svg><div class="legend"><span style="--swatch:#1a3a4a">Paying share of accounts</span></div></div>
      </div>
      <h2>Open rooms</h2>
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
    let range = "day";
    function showError(text) {
      sessionStorage.removeItem("sympathie.admin");
      password = "";
      board.hidden = true;
      login.hidden = false;
      error.hidden = false;
      error.textContent = text;
    }
    async function post(path, extra) {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ password }, extra || {})),
      });
      const data = await res.json().catch(() => ({}));
      return { res, data };
    }
    function draw(svg, points, series) {
      svg.replaceChildren();
      const width = 640, height = 180, left = 36, right = 12, top = 12, bottom = 24;
      if (!points.length) {
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", "20");
        text.setAttribute("y", "96");
        text.setAttribute("fill", "#5d6d74");
        text.textContent = "No saved points yet.";
        svg.appendChild(text);
        return;
      }
      let max = 1;
      for (const point of points) {
        for (const item of series) max = Math.max(max, Number(point[item.key] || 0));
      }
      const x = (index) => left + (points.length === 1 ? 0 : index * (width - left - right) / (points.length - 1));
      const y = (value) => top + (1 - value / max) * (height - top - bottom);
      const axis = document.createElementNS("http://www.w3.org/2000/svg", "text");
      axis.setAttribute("x", "4");
      axis.setAttribute("y", "16");
      axis.setAttribute("fill", "#5d6d74");
      axis.setAttribute("font-size", "11");
      axis.textContent = series.some((item) => item.percent) ? Math.round(max * 100) + "%" : String(Math.round(max));
      svg.appendChild(axis);
      for (const item of series) {
        const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        line.setAttribute("fill", "none");
        line.setAttribute("stroke", item.color);
        line.setAttribute("stroke-width", "2.5");
        line.setAttribute("points", points.map((point, index) => x(index) + "," + y(Number(point[item.key] || 0))).join(" "));
        svg.appendChild(line);
      }
      const start = document.createElementNS("http://www.w3.org/2000/svg", "text");
      start.setAttribute("x", String(left));
      start.setAttribute("y", "174");
      start.setAttribute("fill", "#5d6d74");
      start.setAttribute("font-size", "11");
      start.textContent = new Date(points[0].at * 1000).toLocaleString();
      svg.appendChild(start);
      const end = document.createElementNS("http://www.w3.org/2000/svg", "text");
      end.setAttribute("x", String(width - right));
      end.setAttribute("y", "174");
      end.setAttribute("text-anchor", "end");
      end.setAttribute("fill", "#5d6d74");
      end.setAttribute("font-size", "11");
      end.textContent = new Date(points[points.length - 1].at * 1000).toLocaleString();
      svg.appendChild(end);
    }
    async function loadHistory() {
      const { res, data } = await post("/admin/history", { range });
      if (!res.ok) return;
      const points = data.points || [];
      document.getElementById("trendNote").textContent = points.length
        ? "Saved points: " + points.length + ". The server keeps about a week of history."
        : "Trends appear after the server has saved its first minute.";
      draw(document.getElementById("playChart"), points, [
        { key: "players", color: "#1a3a4a" },
        { key: "rooms", color: "#c9842a" },
      ]);
      draw(document.getElementById("hostChart"), points, [
        { key: "hosts", color: "#1a3a4a" },
        { key: "averageSize", color: "#2f7d6d" },
      ]);
      draw(document.getElementById("accountChart"), points, [
        { key: "accounts", color: "#1a3a4a" },
        { key: "paying", color: "#8a4b2f" },
      ]);
      draw(document.getElementById("conversionChart"), points, [
        { key: "conversion", color: "#1a3a4a", percent: true },
      ]);
    }
    async function load() {
      let result;
      try {
        result = await post("/admin/stats");
      } catch {
        showError("The game server did not answer. Try again in a moment.");
        return;
      }
      const { res, data } = result;
      if (!res.ok) {
        showError(data.error === "admin_unconfigured" ? "Set ADMIN_PASSWORD on the server." : "That password did not work.");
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
      loadHistory();
    }
    function setRange(next) {
      range = next;
      document.getElementById("day").setAttribute("aria-pressed", next === "day" ? "true" : "false");
      document.getElementById("week").setAttribute("aria-pressed", next === "week" ? "true" : "false");
      if (password) loadHistory();
    }
    document.getElementById("day").addEventListener("click", () => setRange("day"));
    document.getElementById("week").addEventListener("click", () => setRange("week"));
    login.addEventListener("submit", (event) => {
      event.preventDefault();
      password = document.getElementById("password").value;
      sessionStorage.setItem("sympathie.admin", password);
      load();
    });
    if (password) load();
    setInterval(() => { if (password) load(); }, 5000);
  </script>
</body>
</html>
`
