package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Public Pinterest pages, not the official API. The access token was rejected,
// and keyword search plus public boards are what the site shows without a login.
// Results are only pins (i.pinimg.com). Nothing from another image catalog.

const (
	pinWebOrigin = "https://www.pinterest.com"
	pinWebUA     = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
	pinPageLimit = 50
)

type pinWeb struct {
	mu     sync.Mutex
	client *http.Client
	csrf   string
}

func newPinWeb() *pinWeb {
	jar, _ := cookiejar.New(nil)
	return &pinWeb{
		client: &http.Client{Timeout: 25 * time.Second, Jar: jar},
	}
}

var publicPins = newPinWeb()

type pinEnvelope struct {
	ResourceResponse struct {
		Bookmark string          `json:"bookmark"`
		Data     json.RawMessage `json:"data"`
		Error    *struct {
			Message string `json:"message"`
		} `json:"error"`
	} `json:"resource_response"`
}

type flexString string

func (f *flexString) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		return nil
	}
	if len(b) > 0 && (b[0] == '{' || b[0] == '[') {
		return nil
	}
	if len(b) > 0 && b[0] == '"' {
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		*f = flexString(s)
		return nil
	}
	*f = flexString(strings.Trim(string(b), " \t\r\n"))
	return nil
}

type webPin struct {
	ID        flexString `json:"id"`
	Title     flexString `json:"title"`
	GridTitle flexString `json:"grid_title"`
	Type      string     `json:"type"`
	Images    map[string]struct {
		URL string `json:"url"`
	} `json:"images"`
}

type webBoard struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	URL  string `json:"url"`
}

func handleImageSearch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" || len([]rune(q)) > 80 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_query"})
		return
	}
	if !searchLimit.allow(clientIP(r), 30, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	hits, err := publicPins.searchPins(r.Context(), q, pinPageLimit)
	if err != nil || len(hits) == 0 {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "pinterest_failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"source": "pinterest", "items": hits})
}

func handleImageBoard(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	link := strings.TrimSpace(r.URL.Query().Get("url"))
	if link == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_board"})
		return
	}
	if !searchLimit.allow(clientIP(r), 30, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	name, hits, err := publicPins.boardPins(r.Context(), link, pinPageLimit)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_board"})
		return
	}
	if len(hits) == 0 {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "board_empty"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"source": "pinterest",
		"name":   name,
		"items":  hits,
	})
}

func (p *pinWeb) searchPins(ctx context.Context, query string, limit int) ([]pinHit, error) {
	source := "/search/pins/?q=" + url.QueryEscape(query)
	var bookmark string
	var hits []pinHit
	seen := map[string]bool{}
	for page := 0; page < 4 && len(hits) < limit; page++ {
		opts := map[string]any{"query": query, "scope": "pins"}
		if bookmark != "" {
			opts["bookmarks"] = []string{bookmark}
		}
		env, err := p.resource(ctx, "BaseSearchResource", "www/search/pins.js", source, opts)
		if err != nil {
			if len(hits) > 0 {
				return hits, nil
			}
			return nil, err
		}
		added := appendPins(&hits, seen, decodeWebPins(env.ResourceResponse.Data), limit)
		next := env.ResourceResponse.Bookmark
		if added == 0 || next == "" || next == "-end-" || next == bookmark {
			break
		}
		bookmark = next
	}
	return hits, nil
}

func (p *pinWeb) boardPins(ctx context.Context, link string, limit int) (string, []pinHit, error) {
	user, slug, err := parseBoardLink(link)
	if err != nil {
		return "", nil, err
	}
	source := "/" + user + "/" + slug + "/"
	env, err := p.resource(ctx, "BoardResource", "www/"+user+"/"+slug+".js", source, map[string]any{
		"username":      user,
		"slug":          slug,
		"field_set_key": "detailed",
	})
	if err != nil {
		return "", nil, err
	}
	var board webBoard
	if json.Unmarshal(env.ResourceResponse.Data, &board) != nil || board.ID == "" {
		return "", nil, errPinImage
	}
	name := strings.TrimSpace(board.Name)
	if name == "" {
		name = slug
	}
	var bookmark string
	var hits []pinHit
	seen := map[string]bool{}
	for page := 0; page < 4 && len(hits) < limit; page++ {
		opts := map[string]any{
			"board_id":      board.ID,
			"board_url":     source,
			"page_size":     25,
			"field_set_key": "react_grid_pin",
		}
		if bookmark != "" {
			opts["bookmarks"] = []string{bookmark}
		}
		feed, err := p.resource(ctx, "BoardFeedResource", "www/board.js", source, opts)
		if err != nil {
			if len(hits) > 0 {
				break
			}
			return "", nil, err
		}
		added := appendPins(&hits, seen, decodeWebPins(feed.ResourceResponse.Data), limit)
		next := feed.ResourceResponse.Bookmark
		if added == 0 || next == "" || next == "-end-" || next == bookmark {
			break
		}
		bookmark = next
	}
	return clipRunes(name, 40), hits, nil
}

func (p *pinWeb) resource(ctx context.Context, name, handler, source string, options map[string]any) (pinEnvelope, error) {
	var zero pinEnvelope
	body, err := p.fetch(ctx, name, handler, source, options)
	if err != nil {
		return zero, err
	}
	var env pinEnvelope
	if json.Unmarshal(body, &env) != nil {
		return zero, errPinImage
	}
	if env.ResourceResponse.Error != nil {
		return zero, errPinImage
	}
	return env, nil
}

func (p *pinWeb) fetch(ctx context.Context, name, handler, source string, options map[string]any) ([]byte, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.bootstrap(ctx); err != nil {
		return nil, err
	}
	body, status, err := p.do(ctx, name, handler, source, options)
	if err != nil {
		return nil, err
	}
	if status == http.StatusForbidden || status == http.StatusUnauthorized {
		p.csrf = ""
		if err := p.bootstrap(ctx); err != nil {
			return nil, err
		}
		body, status, err = p.do(ctx, name, handler, source, options)
		if err != nil {
			return nil, err
		}
	}
	if status != http.StatusOK {
		return nil, errPinImage
	}
	return body, nil
}

func (p *pinWeb) bootstrap(ctx context.Context) error {
	if p.csrf != "" {
		return nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, pinWebOrigin+"/", nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", pinWebUA)
	resp, err := p.client.Do(req)
	if err != nil {
		return err
	}
	io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<20))
	resp.Body.Close()
	home, _ := url.Parse(pinWebOrigin + "/")
	for _, c := range p.client.Jar.Cookies(home) {
		if c.Name == "csrftoken" && c.Value != "" {
			p.csrf = c.Value
			return nil
		}
	}
	return errPinImage
}

func (p *pinWeb) do(ctx context.Context, name, handler, source string, options map[string]any) ([]byte, int, error) {
	payload, err := json.Marshal(map[string]any{"options": options, "context": map[string]any{}})
	if err != nil {
		return nil, 0, err
	}
	raw := pinWebOrigin + "/resource/" + name + "/get/?source_url=" + url.QueryEscape(source) + "&data=" + url.QueryEscape(string(payload))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", pinWebUA)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	req.Header.Set("X-Pinterest-AppState", "active")
	req.Header.Set("X-Pinterest-PWS-Handler", handler)
	req.Header.Set("X-CSRFToken", p.csrf)
	req.Header.Set("Referer", pinWebOrigin+source)
	resp, err := p.client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, resp.StatusCode, err
	}
	return body, resp.StatusCode, nil
}

func decodeWebPins(raw json.RawMessage) []webPin {
	var list []webPin
	if json.Unmarshal(raw, &list) == nil && len(list) > 0 {
		return list
	}
	var wrapped struct {
		Results []webPin `json:"results"`
	}
	_ = json.Unmarshal(raw, &wrapped)
	return wrapped.Results
}

func appendPins(dst *[]pinHit, seen map[string]bool, pins []webPin, limit int) int {
	added := 0
	for _, pin := range pins {
		if len(*dst) >= limit {
			break
		}
		switch pin.Type {
		case "story", "module", "board", "user":
			continue
		}
		img := webPinImage(pin.Images)
		if img == "" || seen[img] {
			continue
		}
		seen[img] = true
		title := strings.TrimSpace(string(pin.Title))
		if title == "" {
			title = strings.TrimSpace(string(pin.GridTitle))
		}
		id := string(pin.ID)
		if id == "" {
			id = "pin" + randID()
		}
		*dst = append(*dst, pinHit{
			ID: id, Title: clipRunes(title, 80), Image: img, Provider: "pinterest",
		})
		added++
	}
	return added
}

func webPinImage(images map[string]struct {
	URL string `json:"url"`
}) string {
	for _, key := range []string{"736x", "564x", "474x", "orig"} {
		if img, ok := images[key]; ok && allowedPinURL(img.URL) {
			return img.URL
		}
	}
	return ""
}

func parseBoardLink(raw string) (user, slug string, err error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", errPinImage
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, parseErr := url.Parse(raw)
	if parseErr != nil {
		return "", "", errPinImage
	}
	host := strings.ToLower(u.Hostname())
	if host != "pin.it" && !strings.Contains(host, "pinterest.") {
		return "", "", errPinImage
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) < 2 || parts[0] == "" || parts[1] == "" {
		return "", "", errPinImage
	}
	switch strings.ToLower(parts[0]) {
	case "pin", "search", "ideas", "today", "shopping":
		return "", "", errPinImage
	}
	if !boardToken(parts[0]) || !boardToken(parts[1]) {
		return "", "", errPinImage
	}
	return parts[0], parts[1], nil
}

func boardToken(s string) bool {
	if len(s) < 1 || len(s) > 80 {
		return false
	}
	for _, r := range s {
		if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') && (r < '0' || r > '9') && r != '-' && r != '_' {
			return false
		}
	}
	return true
}
