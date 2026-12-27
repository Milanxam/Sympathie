package main

import (
	"crypto/rand"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// ---------------------------------------------------------------------------
// Architectural note (intentional design):
//
//   ALL game state lives in memory on this single server instance. A restart
//   wipes every active game, and you can only run ONE instance. This is fine
//   for a casual, short-session party game.
//
//   TODO: Horizontal scaling would require sticky routing on the join code
//   (so every connection for a room lands on the same instance), or moving
//   room state into Redis with Pub/Sub. Do NOT build that now.
// ---------------------------------------------------------------------------

func allowedOrigins() []string {
	raw := strings.TrimSpace(os.Getenv("ALLOWED_ORIGINS"))
	if raw == "" {
		return nil
	}
	var out []string
	for _, part := range strings.Split(raw, ",") {
		if o := strings.TrimSpace(part); o != "" {
			out = append(out, o)
		}
	}
	return out
}

func originAllowed(origin string, allowed []string) bool {
	if origin == "" || localBrowserOrigin(origin) {
		return true
	}
	if len(allowed) == 0 {
		// Local dev accepts the Vite origin. On Render, the Vercel address has
		// to be listed or any website could open a socket to the game.
		return os.Getenv("RENDER") == ""
	}
	for _, o := range allowed {
		// A wildcard is fine for a private test host. On Render it would let
		// any website open the game, so production ignores "*".
		if o == "*" && os.Getenv("RENDER") == "" {
			return true
		}
		if strings.EqualFold(o, origin) {
			return true
		}
	}
	return false
}

func localBrowserOrigin(origin string) bool {
	u := strings.ToLower(strings.TrimSpace(origin))
	return strings.HasPrefix(u, "http://localhost:") ||
		strings.HasPrefix(u, "http://127.0.0.1:") ||
		strings.HasPrefix(u, "http://[::1]:") ||
		u == "https://localhost" ||
		u == "http://localhost" ||
		strings.HasPrefix(u, "capacitor://") ||
		strings.HasPrefix(u, "ionic://")
}

func newUpgrader(allowed []string) websocket.Upgrader {
	return websocket.Upgrader{
		ReadBufferSize:  1024,
		WriteBufferSize: 1024,
		CheckOrigin: func(r *http.Request) bool {
			return originAllowed(r.Header.Get("Origin"), allowed)
		},
	}
}

func withCORS(allowed []string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && originAllowed(origin, allowed) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next(w, r)
	}
}

var uploadsDir = "uploads"

var (
	uploadLimit = newIPLimiter()
	wsLimit     = newIPLimiter()
)

func main() {
	loadEnvFiles()
	if err := openAccountStore(); err != nil {
		log.Fatal("accounts database:", err)
	}
	if dir := strings.TrimSpace(os.Getenv("DATA_DIR")); dir != "" {
		uploadsDir = filepath.Join(dir, "uploads")
	}
	allowed := allowedOrigins()
	upgrader := newUpgrader(allowed)

	hub := NewHub()
	go hub.Run()

	// ----- WebSocket endpoint ------------------------------------------------
	http.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		// client connects to /ws?code=ABCD&name=Sam
		if !wsLimit.allow(clientIP(r), 120, time.Minute) {
			http.Error(w, "too many connections", http.StatusTooManyRequests)
			return
		}
		code := normalizeCode(r.URL.Query().Get("code"))
		name := r.URL.Query().Get("name")
		if code == "" {
			http.Error(w, "missing or invalid code", http.StatusBadRequest)
			return
		}
		pid := r.URL.Query().Get("pid")
		if !validPlayerID(pid) {
			pid = randID()
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Println("upgrade error:", err)
			return
		}

		client := &Client{
			id:   pid,
			name: name,
			conn: conn,
			send: make(chan []byte, 32),
		}
		hub.Connect(code, client)

		go client.writePump()
		go client.readPump()
	})

	// ----- Image upload ------------------------------------------------------
	// Accepts a multipart image and saves it to ./uploads/<randID>.<ext>.
	// Returns JSON {"url":"/uploads/<file>"}. Images travel as URLs, never as
	// base64 over the websocket.
	http.HandleFunc("/upload", withCORS(allowed, handleUpload))
	http.HandleFunc("/pinterest/search", withCORS(allowed, handlePinterestSearch))
	http.HandleFunc("/pinterest/import", withCORS(allowed, handlePinterestImport))
	http.HandleFunc("/pinterest/img", withCORS(allowed, handlePinterestImage))
	http.HandleFunc("/images/search", withCORS(allowed, handleImageSearch))
	http.HandleFunc("/images/board", withCORS(allowed, handleImageBoard))
	http.HandleFunc("/images/import", withCORS(allowed, handleImageImport))
	http.HandleFunc("/auth/request", withCORS(allowed, handleAuthRequest))
	http.HandleFunc("/auth/verify", withCORS(allowed, handleAuthVerify))
	http.HandleFunc("/auth/me", withCORS(allowed, handleAuthMe))
	http.HandleFunc("/auth/logout", withCORS(allowed, handleAuthLogout))
	http.HandleFunc("/auth/delete", withCORS(allowed, handleAuthDelete))
	http.HandleFunc("/library", withCORS(allowed, handleLibrary))
	http.HandleFunc("/library/", withCORS(allowed, handleLibrary))
	http.HandleFunc("/billing/checkout", withCORS(allowed, handleBillingCheckout))
	http.HandleFunc("/billing/promo", withCORS(allowed, handleBillingPromo))
	http.HandleFunc("/billing/confirm", withCORS(allowed, handleBillingConfirm))
	http.HandleFunc("/billing/portal", withCORS(allowed, handleBillingPortal))
	http.HandleFunc("/billing/webhook", handleBillingWebhook)
	http.HandleFunc("/rating", withCORS(allowed, handleRating))
	http.HandleFunc("/rating/seen", withCORS(allowed, handleRatingSeen))
	http.HandleFunc("/owner/login", withCORS(allowed, handleOwnerLogin))
	http.HandleFunc("/owner/data", withCORS(allowed, handleOwnerData))
	http.HandleFunc("/owner/logout", withCORS(allowed, handleOwnerLogout))

	// Serve uploaded images statically.
	if err := os.MkdirAll(uploadsDir, 0o755); err != nil {
		log.Fatal("could not create uploads dir:", err)
	}
	http.HandleFunc("/uploads/", withCORS(allowed, handleUploadedFile))

	// ----- Health check ------------------------------------------------------
	// CORS so the Vercel frontend can probe/wake this free-tier instance.
	http.HandleFunc("/healthz", withCORS(allowed, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	}))
	// The web app reads this so one server constant hides or shows Premium.
	http.HandleFunc("/features", withCORS(allowed, func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"premiumEnabled": premiumEnabled})
	}))

	// ----- Static frontend ---------------------------------------------------
	// In production the built React app is copied into ./static and served from
	// the same origin (so wss:// and /upload share the host). For local dev you
	// instead run Vite separately and point it at ws://localhost:8080/ws.
	http.Handle("/", spaHandler("./static"))

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	addr := ":" + port
	if strings.TrimSpace(os.Getenv("PINTEREST_ACCESS_TOKEN")) != "" {
		log.Println("Pinterest token is set")
	}
	if os.Getenv("RENDER") != "" && len(allowed) == 0 {
		log.Println("ALLOWED_ORIGINS is empty; only this machine can open the game")
	}
	if os.Getenv("RENDER") != "" && strings.TrimSpace(os.Getenv("RESEND_API_KEY")) == "" && strings.TrimSpace(os.Getenv("SMTP_HOST")) == "" {
		log.Println("no mailer configured; login codes will not be emailed")
	}
	log.Println("Kindred server listening on", addr)
	server := &http.Server{
		Addr:              addr,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       2 * time.Minute,
		IdleTimeout:       2 * time.Minute,
		// No WriteTimeout: websocket connections stay open for the whole game.
	}
	log.Fatal(server.ListenAndServe())
}

// handleUpload stores a single multipart image file under ./uploads.
func handleUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !uploadLimit.allow(clientIP(r), 30, time.Minute) {
		http.Error(w, "too many uploads", http.StatusTooManyRequests)
		return
	}
	// Limit to ~8 MB per uploaded image.
	r.Body = http.MaxBytesReader(w, r.Body, 8<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		http.Error(w, "file too large", http.StatusBadRequest)
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "missing file field", http.StatusBadRequest)
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(header.Filename))
	if !allowedImageExt[ext] {
		http.Error(w, "unsupported image type", http.StatusBadRequest)
		return
	}

	data, err := io.ReadAll(io.LimitReader(file, 8<<20+1))
	if err != nil || len(data) == 0 || len(data) > 8<<20 {
		http.Error(w, "could not read file", http.StatusBadRequest)
		return
	}
	detected := extForType(http.DetectContentType(data))
	if detected == "" || !allowedImageExt[detected] {
		http.Error(w, "unsupported image type", http.StatusBadRequest)
		return
	}
	urlPath, err := saveUpload(data, detected)
	if err != nil {
		http.Error(w, "could not save file", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"url": urlPath})
}

func handleUploadedFile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	name := path.Base(r.URL.Path)
	if !uploadNameOK(name) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=604800, immutable")
	if width := parseThumbWidth(r.URL.Query().Get("w")); width > 0 {
		thumb, err := ensureThumb(name, width)
		if err == nil {
			w.Header().Set("Content-Type", "image/jpeg")
			http.ServeFile(w, r, thumb)
			return
		}
	}
	http.ServeFile(w, r, filepath.Join(uploadsDir, name))
}

func uploadNameOK(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	base := strings.TrimSuffix(name, ext)
	return allowedImageExt[ext] && validPlayerID(base) && len(base) == 8
}

var allowedImageExt = map[string]bool{
	".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true,
}

// spaHandler serves static files from dir, falling back to index.html for
// client-side routes. If dir does not exist (e.g. local dev) it returns 404.
// Request paths are cleaned as URL paths and rejected if they escape dir
// (filepath.Join treats an absolute element as the new root).
func spaHandler(dir string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := os.Stat(dir); os.IsNotExist(err) {
			http.NotFound(w, r)
			return
		}
		root, err := filepath.Abs(dir)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		rel := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		full := filepath.Join(root, filepath.FromSlash(rel))
		abs, err := filepath.Abs(full)
		if err != nil || (abs != root && !strings.HasPrefix(abs, root+string(filepath.Separator))) {
			http.NotFound(w, r)
			return
		}
		if info, err := os.Stat(abs); err == nil && !info.IsDir() {
			http.ServeFile(w, r, abs)
			return
		}
		http.ServeFile(w, r, filepath.Join(root, "index.html"))
	})
}

// validPlayerID reports whether id is a client-generated stable player id.
func validPlayerID(id string) bool {
	if len(id) < 8 || len(id) > 32 {
		return false
	}
	for _, c := range id {
		if (c < 'a' || c > 'z') && (c < '0' || c > '9') {
			return false
		}
	}
	return true
}

// validLibraryID accepts a stored deck id or the host's own client deck id.
// Client ids look like deck_<time>_<n>, so they can include underscores and
// be longer than a player id.
func validLibraryID(id string) bool {
	if len(id) < 1 || len(id) > 64 {
		return false
	}
	for _, c := range id {
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9', c == '_', c == '-':
		default:
			return false
		}
	}
	return true
}

// normalizeCode validates a 4-digit numeric join code. Returns "" if the code
// is not exactly four ASCII digits.
func normalizeCode(code string) string {
	code = strings.TrimSpace(code)
	if len(code) != 4 {
		return ""
	}
	for _, c := range code {
		if c < '0' || c > '9' {
			return ""
		}
	}
	return code
}

// randID generates a short unique id for players/messages/files.
func randID() string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789"
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = chars[int(b[i])%len(chars)]
	}
	return string(b)
}
