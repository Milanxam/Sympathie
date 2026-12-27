package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Pinterest keyword search runs server-side so the access token never reaches
// the browser. Public catalog search (partner pins) is a closed beta; when it
// is not enabled for this app we fall back to searching the token's own pins.

const pinterestAPI = "https://api.pinterest.com/v5"

var (
	errPinImage = errors.New("image not allowed")
	errPinLarge = errors.New("image too large")
)

var apiClient = &http.Client{
	Timeout: 15 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 2 {
			return errors.New("too many redirects")
		}
		if req.URL.Scheme != "https" || !strings.EqualFold(req.URL.Host, "api.pinterest.com") {
			return errors.New("redirect off pinterest api")
		}
		return nil
	},
}

var imageClient = &http.Client{
	Timeout: 20 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 {
			return errors.New("too many redirects")
		}
		if !allowedPinURL(req.URL.String()) {
			return errors.New("redirect off pinimg")
		}
		return nil
	},
}

type pinImage struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type pinItem struct {
	ID            string          `json:"id"`
	Title         string          `json:"title"`
	Description   string          `json:"description"`
	AltText       string          `json:"alt_text"`
	AIDisclosures json.RawMessage `json:"ai_disclosures"`
	Media         struct {
		Images map[string]pinImage `json:"images"`
	} `json:"media"`
}

type pinPage struct {
	Items    []pinItem `json:"items"`
	Bookmark string    `json:"bookmark"`
}

type pinHit struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Image    string `json:"image"`
	Provider string `json:"provider"`
}

type ipLimiter struct {
	mu   sync.Mutex
	hits map[string][]time.Time
}

func newIPLimiter() *ipLimiter {
	return &ipLimiter{hits: make(map[string][]time.Time)}
}

func (l *ipLimiter) allow(ip string, max int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	cut := now.Add(-window)
	if len(l.hits) > 4096 {
		for key, times := range l.hits {
			if len(times) == 0 || !times[len(times)-1].After(cut) {
				delete(l.hits, key)
			}
		}
	}
	prev := l.hits[ip]
	kept := prev[:0]
	for _, t := range prev {
		if t.After(cut) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= max {
		l.hits[ip] = kept
		return false
	}
	l.hits[ip] = append(kept, now)
	return true
}

var (
	searchLimit = newIPLimiter()
	importLimit = newIPLimiter()
	imageLimit  = newIPLimiter()
)

func loadEnvFiles() {
	for _, p := range []string{".env", filepath.Join("..", ".env")} {
		loadEnvFile(p)
	}
}

func loadEnvFile(path string) {
	b, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if k == "" || os.Getenv(k) != "" {
			continue
		}
		_ = os.Setenv(k, v)
	}
}

func trustProxyHeaders() bool {
	if os.Getenv("RENDER") != "" {
		return true
	}
	return strings.TrimSpace(os.Getenv("TRUST_PROXY")) == "1"
}

func firstForwardedIP(raw string) string {
	for _, part := range strings.Split(raw, ",") {
		ip := strings.TrimSpace(part)
		if host, _, err := net.SplitHostPort(ip); err == nil {
			ip = host
		}
		ip = strings.Trim(ip, "[]")
		if parsed := net.ParseIP(ip); parsed != nil {
			return parsed.String()
		}
	}
	return ""
}

func clientIP(r *http.Request) string {
	// Render and similar hosts sit behind a proxy, so RemoteAddr is the proxy.
	// Trust forwarded headers only there; a direct client could otherwise spoof them.
	if trustProxyHeaders() {
		if ip := firstForwardedIP(r.Header.Get("CF-Connecting-IP")); ip != "" {
			return ip
		}
		if ip := firstForwardedIP(r.Header.Get("True-Client-IP")); ip != "" {
			return ip
		}
		if ip := firstForwardedIP(r.Header.Get("X-Forwarded-For")); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func handlePinterestSearch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" || len([]rune(q)) > 80 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_query"})
		return
	}
	token := strings.TrimSpace(os.Getenv("PINTEREST_ACCESS_TOKEN"))
	if token == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "pinterest_not_configured"})
		return
	}
	if !searchLimit.allow(clientIP(r), 30, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}

	hits, source, status, detail := searchPinterest(r.Context(), token, q)
	switch {
	case status == http.StatusUnauthorized:
		log.Printf("pinterest search unauthorized")
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "pinterest_auth", "detail": detail})
	case status >= 400:
		log.Printf("pinterest search failed: %d", status)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "pinterest_failed", "detail": detail})
	default:
		writeJSON(w, http.StatusOK, map[string]any{"source": source, "items": hits})
	}
}

func handlePinterestImport(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !importLimit.allow(clientIP(r), 60, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	var body struct {
		URL string `json:"url"`
	}
	dec := json.NewDecoder(io.LimitReader(r.Body, 4096))
	if err := dec.Decode(&body); err != nil || strings.TrimSpace(body.URL) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_url"})
		return
	}
	data, ext, err := downloadPinImage(r.Context(), body.URL)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "image_rejected"})
		return
	}
	saved, err := saveUpload(data, ext)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save_failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": saved})
}

func handlePinterestImage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !imageLimit.allow(clientIP(r), 180, time.Minute) {
		http.Error(w, "rate limited", http.StatusTooManyRequests)
		return
	}
	raw := r.URL.Query().Get("url")
	data, ext, err := downloadPinImage(r.Context(), raw)
	if err != nil {
		http.Error(w, "image not allowed", http.StatusBadRequest)
		return
	}
	ct := "image/jpeg"
	switch ext {
	case ".png":
		ct = "image/png"
	case ".gif":
		ct = "image/gif"
	case ".webp":
		ct = "image/webp"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, _ = w.Write(data)
}

func searchPinterest(ctx context.Context, token, query string) ([]pinHit, string, int, string) {
	items, status, msg := collectPinterest(ctx, token, partnerURL(query))
	if status == http.StatusOK {
		return hitsFrom(items), "catalog", http.StatusOK, ""
	}
	if status == http.StatusUnauthorized {
		return nil, "", http.StatusUnauthorized, msg
	}
	items, status2, msg2 := collectPinterest(ctx, token, userPinsURL(query))
	if status2 == http.StatusOK {
		return hitsFrom(items), "account", http.StatusOK, ""
	}
	if status2 == http.StatusUnauthorized {
		return nil, "", http.StatusUnauthorized, msg2
	}
	if msg2 == "" {
		msg2 = msg
	}
	code := status2
	if code < 400 {
		code = status
	}
	if code < 400 {
		code = http.StatusBadGateway
	}
	return nil, "", code, msg2
}

func partnerURL(query string) string {
	v := url.Values{}
	v.Set("term", query)
	v.Set("country_code", "US")
	v.Set("limit", "40")
	return pinterestAPI + "/search/partner/pins?" + v.Encode()
}

func userPinsURL(query string) string {
	v := url.Values{}
	v.Set("query", query)
	return pinterestAPI + "/search/pins?" + v.Encode()
}

func collectPinterest(ctx context.Context, token, rawURL string) ([]pinItem, int, string) {
	var all []pinItem
	next := rawURL
	for page := 0; page < 3 && next != "" && len(all) < 40; page++ {
		items, bookmark, status, msg := pinterestGET(ctx, token, next)
		if status != http.StatusOK {
			if len(all) > 0 {
				return all, http.StatusOK, ""
			}
			return nil, status, msg
		}
		all = append(all, items...)
		if bookmark == "" || len(items) == 0 {
			break
		}
		next = withBookmark(rawURL, bookmark)
	}
	return all, http.StatusOK, ""
}

func withBookmark(raw, bookmark string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	q := u.Query()
	q.Set("bookmark", bookmark)
	u.RawQuery = q.Encode()
	return u.String()
}

func pinterestGET(ctx context.Context, token, rawURL string) ([]pinItem, string, int, string) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, "", http.StatusInternalServerError, "bad request"
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	resp, err := apiClient.Do(req)
	if err != nil {
		return nil, "", http.StatusBadGateway, "pinterest unreachable"
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return nil, "", resp.StatusCode, pinErrorMessage(body)
	}
	var page pinPage
	if json.Unmarshal(body, &page) != nil {
		return nil, "", http.StatusBadGateway, "unexpected pinterest response"
	}
	return page.Items, page.Bookmark, http.StatusOK, ""
}

func pinErrorMessage(body []byte) string {
	trim := strings.TrimSpace(string(body))
	if trim == "" || strings.HasPrefix(trim, "<") {
		return ""
	}
	var parsed struct {
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &parsed) == nil && parsed.Message != "" {
		trim = parsed.Message
	}
	trim = strings.Join(strings.Fields(trim), " ")
	if len(trim) > 180 {
		trim = trim[:180]
	}
	return trim
}

func hitsFrom(items []pinItem) []pinHit {
	out := make([]pinHit, 0, len(items))
	for _, p := range items {
		if aiDisclosureMarked(p.AIDisclosures) || declaredAIText(p.Title+" "+p.AltText+" "+p.Description) {
			continue
		}
		img := bestPinImage(p.Media.Images)
		if img == "" {
			continue
		}
		id := p.ID
		if id == "" {
			id = "pin" + randID()
		}
		title := pinTitle(p)
		out = append(out, pinHit{ID: id, Title: title, Image: img, Provider: "pinterest"})
		if len(out) == 40 {
			break
		}
	}
	if out == nil {
		out = []pinHit{}
	}
	return out
}

func pinTitle(p pinItem) string {
	for _, s := range []string{p.Title, p.AltText, p.Description} {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		r := []rune(s)
		if len(r) > 80 {
			return string(r[:80])
		}
		return s
	}
	return ""
}

// bestPinImage picks a mid-size CDN url. Remote urls that are not on pinimg
// are dropped so the browser and the importer never fetch arbitrary hosts.
func bestPinImage(images map[string]pinImage) string {
	bestURL := ""
	bestScore := -1 << 30
	for _, img := range images {
		if !allowedPinURL(img.URL) {
			continue
		}
		w := img.Width
		if w <= 0 {
			w = 400
		}
		score := 1000 - absInt(w-600)
		if w < 150 {
			score -= 500
		}
		if score > bestScore {
			bestScore = score
			bestURL = img.URL
		}
	}
	return bestURL
}

func absInt(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func allowedPinURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.User != nil || u.Host == "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if host == "i.pinimg.com" {
		return true
	}
	return strings.HasSuffix(host, ".pinimg.com")
}

func downloadPinImage(ctx context.Context, raw string) ([]byte, string, error) {
	if !allowedPinURL(raw) {
		return nil, "", errPinImage
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, "", errPinImage
	}
	req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
	req.Header.Set("User-Agent", "Sympathie/1.0")
	resp, err := imageClient.Do(req)
	if err != nil {
		return nil, "", errPinImage
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, "", errPinImage
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20+1))
	if err != nil {
		return nil, "", errPinImage
	}
	if len(data) == 0 || len(data) > 8<<20 {
		return nil, "", errPinLarge
	}
	ext := extForType(http.DetectContentType(data))
	if ext == "" {
		if u, err := url.Parse(raw); err == nil {
			ext = strings.ToLower(filepath.Ext(u.Path))
		}
	}
	if ext == "" || !allowedImageExt[ext] || bytes.HasPrefix(bytes.TrimSpace(data), []byte("<")) {
		return nil, "", errPinImage
	}
	return data, ext, nil
}

func extForType(ct string) string {
	ct = strings.ToLower(strings.TrimSpace(strings.Split(ct, ";")[0]))
	switch ct {
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/gif":
		return ".gif"
	case "image/webp":
		return ".webp"
	default:
		return ""
	}
}

func saveUpload(data []byte, ext string) (string, error) {
	fitted, fittedExt, err := fitUpload(data, ext)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(uploadsDir, 0o755); err != nil {
		return "", err
	}
	name := randID() + fittedExt
	if err := os.WriteFile(filepath.Join(uploadsDir, name), fitted, 0o644); err != nil {
		return "", err
	}
	return "/uploads/" + name, nil
}
