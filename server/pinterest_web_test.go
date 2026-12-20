package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseBoardLink(t *testing.T) {
	user, slug, err := parseBoardLink("https://www.pinterest.com/simplystacie/pizza/")
	if err != nil || user != "simplystacie" || slug != "pizza" {
		t.Fatalf("got %s %s %v", user, slug, err)
	}
	user, slug, err = parseBoardLink("pinterest.com/simplystacie/pizza")
	if err != nil || user != "simplystacie" || slug != "pizza" {
		t.Fatalf("bare host: %s %s %v", user, slug, err)
	}
	user, slug, err = parseBoardLink("https://www.pinterest.com/simplystacie/pizza/?invite_code=abc")
	if err != nil || user != "simplystacie" || slug != "pizza" {
		t.Fatalf("invite query: %s %s %v", user, slug, err)
	}
	user, slug, err = parseBoardLink("Check this board https://www.pinterest.de/simplystacie/pizza/ thanks")
	if err != nil || user != "simplystacie" || slug != "pizza" {
		t.Fatalf("pasted prose: %s %s %v", user, slug, err)
	}
	user, slug, err = parseBoardLink("https://www.pinterest.com/simplystacie/pizza/section-one/")
	if err != nil || user != "simplystacie" || slug != "pizza" {
		t.Fatalf("section url: %s %s %v", user, slug, err)
	}
	if _, _, err := parseBoardLink("https://www.pinterest.com/pin/12345/"); err == nil {
		t.Fatal("pin url accepted as a board")
	}
	if _, _, err := parseBoardLink("https://pin.it/AbC12dE"); err == nil {
		t.Fatal("unexpanded pin.it accepted as a board")
	}
	if _, _, err := parseBoardLink("https://example.com/a/b"); err == nil {
		t.Fatal("other site accepted")
	}
}

func TestExtractPinterestURL(t *testing.T) {
	got := extractPinterestURL("Look: https://pin.it/AbC12dE!")
	if got != "https://pin.it/AbC12dE" {
		t.Fatalf("short link extract: %q", got)
	}
	got = extractPinterestURL("board https://www.pinterest.com/u/b/")
	if !strings.Contains(got, "pinterest.com/u/b") {
		t.Fatalf("board extract: %q", got)
	}
}

func TestParsePinLimit(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/images/search?q=a", nil)
	if parsePinLimit(req) != pinPageLimit {
		t.Fatalf("default want %d got %d", pinPageLimit, parsePinLimit(req))
	}
	req = httptest.NewRequest(http.MethodGet, "/images/search?q=a&limit=80", nil)
	if parsePinLimit(req) != 80 {
		t.Fatal("80")
	}
	req = httptest.NewRequest(http.MethodGet, "/images/search?q=a&limit=5", nil)
	if parsePinLimit(req) != pinLimitMin {
		t.Fatalf("min clamp want %d", pinLimitMin)
	}
	req = httptest.NewRequest(http.MethodGet, "/images/search?q=a&limit=999", nil)
	if parsePinLimit(req) != pinLimitMax {
		t.Fatalf("max clamp want %d", pinLimitMax)
	}
	req = httptest.NewRequest(http.MethodGet, "/images/search?q=a&limit=180", nil)
	if cappedPinLimit(req) != pinFreeLimit {
		t.Fatalf("free cap want %d got %d", pinFreeLimit, cappedPinLimit(req))
	}
}

func TestIsAIPin(t *testing.T) {
	if !isAIPin(webPin{MediaSource: []byte("16")}) {
		t.Fatal("labelled AI pin kept")
	}
	if isAIPin(webPin{MediaSource: []byte("null")}) {
		t.Fatal("unlabelled pin dropped")
	}
	if !isAIPin(webPin{Description: "Stunning AI generated car art"}) || !isAIPin(webPin{Title: "midjourney dragon"}) {
		t.Fatal("self-declared AI pin kept")
	}
	if isAIPin(webPin{Title: "Thai street food", Description: "Bangkok market stall"}) {
		t.Fatal("false positive on a word containing ai")
	}
}

func TestDiversifySpreadsSubjects(t *testing.T) {
	var pool []pinCandidate
	for i := 0; i < 20; i++ {
		pool = append(pool, pinCandidate{hit: pinHit{ID: "bug" + string(rune('a'+i))}, tokens: []string{"bugatti"}})
	}
	for i, name := range []string{"porsche", "mustang", "tesla", "jeep", "mini"} {
		pool = append(pool, pinCandidate{hit: pinHit{ID: name}, tokens: []string{name}})
		_ = i
	}
	got := diversify(pool, "car", 8)
	bugattis := 0
	for _, h := range got {
		if strings.HasPrefix(h.ID, "bug") {
			bugattis++
		}
	}
	if len(got) != 8 || bugattis > 3 {
		t.Fatalf("got %d pins with %d bugattis", len(got), bugattis)
	}
}
