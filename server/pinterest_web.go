package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Public Pinterest pages, not the official API. The access token was rejected,
// and keyword search plus public boards are what the site shows without a login.
// Results are only pins (i.pinimg.com). Nothing from another image catalog.

const (
	pinWebOrigin   = "https://www.pinterest.com"
	pinWebUA       = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
	pinPageLimit   = 80
	pinLimitMin    = 10
	pinFreeLimit   = 100
	pinLimitMax    = 200
	pinSearchPages = 12
	pinPoolSize    = 220
	pinBoardPages  = 8
)

// Mobile share → Copy link hands out pin.it short URLs; expand them before parsing.
var (
	pinURLRe        = regexp.MustCompile(`(?i)https?://(?:(?:www|api)\.)?(?:pin\.it/[^\s<>"']+|[\w.-]*pinterest\.[^\s<>"']+)`)
	pinBareRe       = regexp.MustCompile(`(?i)(?:(?:www\.)?pin\.it/[A-Za-z0-9_-]+|(?:[\w-]+\.)?pinterest\.[a-z.]{2,}/[^\s<>"']+)`)
	pinExpandClient = &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return http.ErrUseLastResponse
			}
			host := strings.ToLower(req.URL.Hostname())
			if host != "pin.it" && !strings.HasSuffix(host, ".pin.it") && !strings.Contains(host, "pinterest.") {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}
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

type webImage struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type webPin struct {
	ID            flexString          `json:"id"`
	Title         flexString          `json:"title"`
	GridTitle     flexString          `json:"grid_title"`
	Description   flexString          `json:"description"`
	AutoAlt       flexString          `json:"auto_alt_text"`
	SEOAlt        flexString          `json:"seo_alt_text"`
	DominantColor flexString          `json:"dominant_color"`
	MediaSource   json.RawMessage     `json:"digital_media_source_type"`
	MediaLabel    json.RawMessage     `json:"digital_media_source_type_label"`
	AIDisclosures json.RawMessage     `json:"ai_disclosures"`
	Type          string              `json:"type"`
	Images        map[string]webImage `json:"images"`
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
	limit := cappedPinLimit(r)
	hits, err := publicPins.searchPins(r.Context(), q, limit)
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
	limit := cappedPinLimit(r)
	name, hits, err := publicPins.boardPins(r.Context(), link, limit)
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

func parsePinLimit(r *http.Request) int {
	raw := strings.TrimSpace(r.URL.Query().Get("limit"))
	if raw == "" {
		return pinPageLimit
	}
	n := 0
	for _, c := range raw {
		if c < '0' || c > '9' {
			return pinPageLimit
		}
		n = n*10 + int(c-'0')
		if n > pinLimitMax {
			return pinLimitMax
		}
	}
	if n < pinLimitMin {
		return pinLimitMin
	}
	return n
}

// cappedPinLimit lets a free or signed-out player fetch up to 100 pictures.
// 101 to 200 needs an active premium subscription.
func cappedPinLimit(r *http.Request) int {
	n := parsePinLimit(r)
	if n <= pinFreeLimit {
		return n
	}
	user, ok := accountFromRequest(r)
	if ok && refreshPremium(user) {
		return n
	}
	return pinFreeLimit
}

func (p *pinWeb) searchPins(ctx context.Context, query string, limit int) ([]pinHit, error) {
	source := "/search/pins/?q=" + url.QueryEscape(query)
	var bookmark string
	var pool []pinCandidate
	seen := map[string]bool{}
	need := limit + 40
	if need < 80 {
		need = 80
	}
	if need > pinPoolSize {
		need = pinPoolSize
	}
	for page := 0; page < pinSearchPages && len(pool) < need; page++ {
		opts := map[string]any{"query": query, "scope": "pins"}
		if bookmark != "" {
			opts["bookmarks"] = []string{bookmark}
		}
		env, err := p.resource(ctx, "BaseSearchResource", "www/search/pins.js", source, opts)
		if err != nil {
			if len(pool) > 0 {
				break
			}
			return nil, err
		}
		added := collectPins(&pool, seen, decodeWebPins(env.ResourceResponse.Data), need)
		next := env.ResourceResponse.Bookmark
		if added == 0 || next == "" || next == "-end-" || next == bookmark {
			break
		}
		bookmark = next
	}
	return diversify(pool, query, limit), nil
}
func (p *pinWeb) boardPins(ctx context.Context, link string, limit int) (string, []pinHit, error) {
	expanded, err := expandPinShareURL(ctx, link)
	if err != nil {
		return "", nil, err
	}
	user, slug, err := parseBoardLink(expanded)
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
	for page := 0; page < pinBoardPages && len(hits) < limit; page++ {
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

// pinCandidate is a usable pin plus what is needed to pick a varied set.
type pinCandidate struct {
	hit    pinHit
	tokens []string
	color  string
}

// Pinterest search pins carry digital_media_source_type when the site has marked
// the image as generated or modified with AI. The official API uses
// ai_disclosures for the creator's own AI_MODIFIED / SYNTHETIC_PERFORMER mark.
// A bare "ai" in a title is not enough: ordinary pins use that word.
// "AI assisted" is an AI-made claim even when Pinterest left the pin unlabelled.
var aiMarker = regexp.MustCompile(`(?i)\bai[ -]?(generated|assisted|art|image|created|made|designed|rendered|enhanced)\b|\b(generated|assisted|made|created|designed|rendered|enhanced) (by|with|using) ai\b|\bmidjourney\b|\bstable diffusion\b|\bdall[- ]?e\b|\bgen(?:erative)?[ -]?ai\b`)

func labeledMediaSource(raw json.RawMessage) bool {
	src := strings.TrimSpace(string(raw))
	if src == "" || src == "null" || src == "0" || src == `"0"` || src == `""` {
		return false
	}
	return true
}

func aiDisclosureMarked(raw json.RawMessage) bool {
	trim := strings.TrimSpace(string(raw))
	if trim == "" || trim == "null" || trim == "[]" || trim == "{}" {
		return false
	}
	var values []string
	if json.Unmarshal(raw, &values) != nil {
		var wrapped struct {
			Values []string `json:"values"`
		}
		if json.Unmarshal(raw, &wrapped) != nil {
			return false
		}
		values = wrapped.Values
	}
	for _, v := range values {
		switch strings.ToUpper(strings.TrimSpace(v)) {
		case "AI_MODIFIED", "SYNTHETIC_PERFORMER":
			return true
		}
	}
	return false
}

func declaredAIText(text string) bool {
	return aiMarker.MatchString(text)
}

// isAIPin drops pins Pinterest labels as AI generated or modified, and pins
// whose own text says the picture is AI-made, including "AI assisted".
// Unlabelled photos stay, even if they look synthetic. An AI picture with no
// Pinterest mark and no AI wording cannot be detected from the search result.
func isAIPin(pin webPin) bool {
	if labeledMediaSource(pin.MediaSource) || labeledMediaSource(pin.MediaLabel) || aiDisclosureMarked(pin.AIDisclosures) {
		return true
	}
	text := string(pin.Title) + " " + string(pin.GridTitle) + " " + string(pin.Description) + " " + string(pin.AutoAlt) + " " + string(pin.SEOAlt)
	return declaredAIText(text)
}

func collectPins(dst *[]pinCandidate, seen map[string]bool, pins []webPin, limit int) int {
	added := 0
	for _, pin := range pins {
		if len(*dst) >= limit {
			break
		}
		switch pin.Type {
		case "story", "module", "board", "user":
			continue
		}
		if isAIPin(pin) {
			continue
		}
		if orig, ok := pin.Images["orig"]; ok && orig.Width > 0 && orig.Width < 300 {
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
		text := title + " " + string(pin.GridTitle) + " " + string(pin.AutoAlt) + " " + string(pin.SEOAlt)
		*dst = append(*dst, pinCandidate{
			hit:    pinHit{ID: id, Title: clipRunes(title, 80), Image: img, Provider: "pinterest"},
			tokens: pinTokens(text),
			color:  strings.ToLower(string(pin.DominantColor)),
		})
		added++
	}
	return added
}

func appendPins(dst *[]pinHit, seen map[string]bool, pins []webPin, limit int) int {
	var pool []pinCandidate
	added := collectPins(&pool, seen, pins, limit-len(*dst))
	for _, c := range pool {
		*dst = append(*dst, c.hit)
	}
	return added
}

var pinStop = map[string]bool{}

func init() {
	for _, w := range strings.Fields(`this that with from your their there about which would could these those into over under after before while where what when then than very more most some such only also just like have been were will being them they what image images photo photos picture pictures pin pins explore view uploaded user background wallpaper wallpapers aesthetic ideas idea best beautiful stunning amazing sitting standing front next top near large small little white black blue green red yellow pink purple orange brown gray grey dark light words word with that its`) {
		pinStop[w] = true
	}
}

func pinTokens(text string) []string {
	var out []string
	seen := map[string]bool{}
	for _, w := range strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		if len([]rune(w)) < 4 || pinStop[w] || seen[w] {
			continue
		}
		seen[w] = true
		out = append(out, w)
	}
	return out
}

// diversify picks a varied set from the pool: it keeps taking the pin whose
// subject words have been used least so far, so a search for "car" returns many
// different cars instead of one model over and over. Original order breaks ties.
func diversify(pool []pinCandidate, query string, limit int) []pinHit {
	used := map[string]int{}
	for _, w := range pinTokens(query) {
		used[w] = -1 << 20
	}
	colors := map[string]int{}
	remaining := append([]pinCandidate(nil), pool...)
	out := make([]pinHit, 0, limit)
	for len(out) < limit && len(remaining) > 0 {
		best, bestScore := 0, 1<<30
		for i, c := range remaining {
			score := i/10 + colors[c.color]*2
			for _, tok := range c.tokens {
				if n := used[tok]; n > 0 {
					score += n * 4
				}
			}
			if score < bestScore {
				best, bestScore = i, score
			}
		}
		pick := remaining[best]
		remaining = append(remaining[:best], remaining[best+1:]...)
		for _, tok := range pick.tokens {
			used[tok]++
		}
		colors[pick.color]++
		out = append(out, pick.hit)
	}
	return out
}
func webPinImage(images map[string]webImage) string {
	for _, key := range []string{"736x", "564x", "474x", "orig"} {
		if img, ok := images[key]; ok && allowedPinURL(img.URL) {
			return img.URL
		}
	}
	return ""
}

func extractPinterestURL(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if m := pinURLRe.FindString(raw); m != "" {
		return trimURLJunk(m)
	}
	if m := pinBareRe.FindString(raw); m != "" {
		return trimURLJunk(m)
	}
	return trimURLJunk(raw)
}

func trimURLJunk(s string) string {
	return strings.TrimRight(s, ".,);]!?'\"")
}

func isPinShortHost(host string) bool {
	host = strings.ToLower(host)
	return host == "pin.it" || strings.HasSuffix(host, ".pin.it")
}

func expandPinShareURL(ctx context.Context, raw string) (string, error) {
	link := extractPinterestURL(raw)
	if link == "" {
		return "", errPinImage
	}
	if !strings.Contains(link, "://") {
		link = "https://" + link
	}
	u, err := url.Parse(link)
	if err != nil || u.Host == "" {
		return "", errPinImage
	}
	if !isPinShortHost(u.Hostname()) {
		return link, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return "", errPinImage
	}
	req.Header.Set("User-Agent", pinWebUA)
	req.Header.Set("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8")
	res, err := pinExpandClient.Do(req)
	if err != nil {
		return "", errPinImage
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 8192))
	if res.Request == nil || res.Request.URL == nil {
		return "", errPinImage
	}
	final := res.Request.URL.String()
	host := strings.ToLower(res.Request.URL.Hostname())
	if isPinShortHost(host) || !strings.Contains(host, "pinterest.") {
		return "", errPinImage
	}
	// Short links for a single pin still expand to /pin/... — callers reject those.
	return final, nil
}

func parseBoardLink(raw string) (user, slug string, err error) {
	raw = extractPinterestURL(raw)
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
	if isPinShortHost(host) {
		// Unexpanded short link — boardPins should call expandPinShareURL first.
		return "", "", errPinImage
	}
	if !strings.Contains(host, "pinterest.") {
		return "", "", errPinImage
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) < 2 || parts[0] == "" || parts[1] == "" {
		return "", "", errPinImage
	}
	switch strings.ToLower(parts[0]) {
	case "pin", "search", "ideas", "today", "shopping", "url_shortener":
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
