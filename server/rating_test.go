package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func withRatingStore(t *testing.T) *Store {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "ratings.db"))
	if err != nil {
		t.Fatal(err)
	}
	prev := accounts
	prevLimit := ratingLimit
	accounts = st
	ratingLimit = newIPLimiter()
	t.Cleanup(func() {
		accounts = prev
		ratingLimit = prevLimit
		st.Close()
	})
	return st
}

func postRating(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/rating", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	handleRating(rec, req)
	return rec
}

func TestRatingStoresSanitizedJSON(t *testing.T) {
	st := withRatingStore(t)
	rec := postRating(t, `{"stars":4,"note":"  Great <b>fun</b> <script>alert(1)</script>  ","source":"leave"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var row string
	if err := st.db.QueryRow(`SELECT entry_json FROM ratings`).Scan(&row); err != nil {
		t.Fatal(err)
	}
	var entry map[string]any
	if err := json.Unmarshal([]byte(row), &entry); err != nil {
		t.Fatal(err)
	}
	if entry["stars"] != float64(4) {
		t.Fatalf("stars = %#v", entry["stars"])
	}
	if entry["note"] != "Great fun" {
		t.Fatalf("note = %#v", entry["note"])
	}
	if strings.Contains(row, "<") || strings.Contains(strings.ToLower(row), "script") {
		t.Fatalf("stored raw markup: %s", row)
	}
	if entry["source"] != "leave" {
		t.Fatalf("source = %#v", entry["source"])
	}
}

func TestRatingRejectsBadStarsAndNotes(t *testing.T) {
	withRatingStore(t)
	cases := []string{
		`{"stars":0,"note":"ok"}`,
		`{"stars":6,"note":"ok"}`,
		`{"stars":2.5,"note":"ok"}`,
		`{"stars":"5","note":"ok"}`,
		`{"note":"ok"}`,
		`{"stars":3,"note":"` + strings.Repeat("a", 51) + `"}`,
		`{"stars":3,"note":12}`,
		`{"stars":3,"extra":true}`,
	}
	for _, body := range cases {
		rec := postRating(t, body)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s => %d %s", body, rec.Code, rec.Body.String())
		}
	}
}

func TestRatingRejectsOversizedBodyAndGet(t *testing.T) {
	withRatingStore(t)
	big := `{"stars":3,"note":"` + strings.Repeat("x", 600) + `"}`
	rec := postRating(t, big)
	if rec.Code != http.StatusRequestEntityTooLarge && rec.Code != http.StatusBadRequest {
		t.Fatalf("oversized status %d", rec.Code)
	}

	req := httptest.NewRequest(http.MethodGet, "/rating", nil)
	get := httptest.NewRecorder()
	handleRating(get, req)
	if get.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET status %d", get.Code)
	}
}

func TestSanitizeRatingNoteStripsMarkup(t *testing.T) {
	got := sanitizeRatingNote(`Hi <img src=x onerror=alert(1)> there`)
	if strings.Contains(got, "<") || strings.Contains(got, ">") || strings.Contains(strings.ToLower(got), "onerror") {
		t.Fatalf("unsafe note %q", got)
	}
}

func TestRatingSeenPersistsOnAccount(t *testing.T) {
	st := withRatingStore(t)
	user, err := st.ensureUser("rate@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if st.ratingPromptShown(user.ID) {
		t.Fatal("new account should not have seen the first-game prompt")
	}
	token, err := st.createSession(user.ID)
	if err != nil {
		t.Fatal(err)
	}

	me := httptest.NewRequest(http.MethodGet, "/auth/me", nil)
	me.Header.Set("Authorization", "Bearer "+token)
	meRec := httptest.NewRecorder()
	handleAuthMe(meRec, me)
	if meRec.Code != http.StatusOK || !strings.Contains(meRec.Body.String(), `"ratingPromptShown":false`) {
		t.Fatalf("me before %d %s", meRec.Code, meRec.Body.String())
	}

	anon := httptest.NewRequest(http.MethodPost, "/rating/seen", strings.NewReader("{}"))
	anonRec := httptest.NewRecorder()
	handleRatingSeen(anonRec, anon)
	if anonRec.Code != http.StatusUnauthorized {
		t.Fatalf("guest seen status %d", anonRec.Code)
	}

	seen := httptest.NewRequest(http.MethodPost, "/rating/seen", strings.NewReader("{}"))
	seen.Header.Set("Authorization", "Bearer "+token)
	seenRec := httptest.NewRecorder()
	handleRatingSeen(seenRec, seen)
	if seenRec.Code != http.StatusOK {
		t.Fatalf("seen status %d %s", seenRec.Code, seenRec.Body.String())
	}
	if !st.ratingPromptShown(user.ID) {
		t.Fatal("account flag was not stored")
	}

	me2 := httptest.NewRequest(http.MethodGet, "/auth/me", nil)
	me2.Header.Set("Authorization", "Bearer "+token)
	me2Rec := httptest.NewRecorder()
	handleAuthMe(me2Rec, me2)
	if me2Rec.Code != http.StatusOK || !strings.Contains(me2Rec.Body.String(), `"ratingPromptShown":true`) {
		t.Fatalf("me after %d %s", me2Rec.Code, me2Rec.Body.String())
	}

	get := httptest.NewRequest(http.MethodGet, "/rating/seen", nil)
	getRec := httptest.NewRecorder()
	handleRatingSeen(getRec, get)
	if getRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET seen status %d", getRec.Code)
	}
}

func TestRatingJSONRoundTrip(t *testing.T) {
	st := withRatingStore(t)
	id, err := st.saveRating(`{"stars":5,"note":"Nice","source":"footer"}`)
	if err != nil || id == "" {
		t.Fatalf("save %v id %q", err, id)
	}
	var n int
	if err := st.db.QueryRow(`SELECT COUNT(*) FROM ratings`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("count %d err %v", n, err)
	}
}
