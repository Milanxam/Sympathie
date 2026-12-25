package main

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	ratingBodyLimit = 512
	ratingNoteLimit = 50
)

var (
	ratingLimit     = newIPLimiter()
	ratingSeenLimit = newIPLimiter()
	ratingBlockRE   = regexp.MustCompile(`(?is)<(script|style)[^>]*>.*?</(script|style)>`)
	ratingTagRE     = regexp.MustCompile(`(?is)<[^>]*>`)
	ratingUnsafeRE  = regexp.MustCompile(`(?i)(javascript:|data:text/html|on\w+\s*=)`)
)

// Ratings are stored as JSON in SQLite. Players can POST a score. There is no
// public list: only the server disk can read the rows.
func handleRating(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if accounts == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	if !ratingLimit.allow(clientIP(r), 8, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	if r.ContentLength > ratingBodyLimit {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "too_large"})
		return
	}

	raw, err := io.ReadAll(io.LimitReader(r.Body, ratingBodyLimit+1))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	if len(raw) > ratingBodyLimit {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "too_large"})
		return
	}

	var payload map[string]json.RawMessage
	if json.Unmarshal(raw, &payload) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	for key := range payload {
		if key != "stars" && key != "note" && key != "source" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
			return
		}
	}

	stars, ok := parseRatingStars(payload["stars"])
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_stars"})
		return
	}
	note, ok := parseRatingNote(payload["note"])
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_note"})
		return
	}
	source, ok := parseRatingSource(payload["source"])
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}

	entry := map[string]any{
		"stars":  stars,
		"note":   note,
		"source": source,
	}
	entryJSON, err := json.Marshal(entry)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	id, err := accounts.saveRating(string(entryJSON))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": id})
}

// Signed-in players record that the first-game prompt was shown. Guests keep
// that flag on the device. There is no read endpoint for other players.
func handleRatingSeen(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if accounts == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	if !ratingSeenLimit.allow(clientIP(r), 12, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	if err := accounts.markRatingPromptShown(user.ID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ratingPromptShown": true})
}

func parseRatingStars(raw json.RawMessage) (int, bool) {
	if len(raw) == 0 || raw[0] == '"' {
		return 0, false
	}
	var n json.Number
	if json.Unmarshal(raw, &n) != nil {
		return 0, false
	}
	if strings.ContainsAny(n.String(), ".eE") {
		return 0, false
	}
	stars, err := n.Int64()
	if err != nil || stars < 1 || stars > 5 {
		return 0, false
	}
	return int(stars), true
}

func parseRatingNote(raw json.RawMessage) (string, bool) {
	if len(raw) == 0 || string(raw) == "null" {
		return "", true
	}
	var note string
	if json.Unmarshal(raw, &note) != nil {
		return "", false
	}
	if !utf8.ValidString(note) {
		return "", false
	}
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > ratingNoteLimit {
		return "", false
	}
	note = sanitizeRatingNote(note)
	if utf8.RuneCountInString(note) > ratingNoteLimit {
		note = string([]rune(note)[:ratingNoteLimit])
	}
	return note, true
}

func sanitizeRatingNote(note string) string {
	note = ratingBlockRE.ReplaceAllString(note, "")
	note = ratingTagRE.ReplaceAllString(note, "")
	note = strings.ReplaceAll(note, "<", "")
	note = strings.ReplaceAll(note, ">", "")
	note = ratingUnsafeRE.ReplaceAllString(note, "")
	var b strings.Builder
	b.Grow(len(note))
	for _, r := range note {
		if r == '\u0000' || (unicode.IsControl(r) && r != '\t') {
			continue
		}
		if r == '\t' {
			b.WriteByte(' ')
			continue
		}
		b.WriteRune(r)
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func parseRatingSource(raw json.RawMessage) (string, bool) {
	if len(raw) == 0 || string(raw) == "null" {
		return "footer", true
	}
	var source string
	if json.Unmarshal(raw, &source) != nil {
		return "", false
	}
	source = strings.TrimSpace(source)
	if source == "" {
		return "footer", true
	}
	if source != "leave" && source != "footer" {
		return "", false
	}
	return source, true
}
