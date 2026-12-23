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
	for _, src := range []string{"11", "15", "16", "18"} {
		if !isAIPin(webPin{MediaSource: []byte(src)}) {
			t.Fatalf("labelled AI pin kept for source %s", src)
		}
	}
	if isAIPin(webPin{MediaSource: []byte("null")}) || isAIPin(webPin{MediaSource: []byte("0")}) || isAIPin(webPin{}) {
		t.Fatal("unlabelled pin dropped")
	}
	if !isAIPin(webPin{MediaLabel: []byte(`"AI modified"`)}) {
		t.Fatal("AI modified label kept")
	}
	if !isAIPin(webPin{AIDisclosures: []byte(`{"values":["AI_MODIFIED"]}`)}) {
		t.Fatal("official AI disclosure kept")
	}
	if isAIPin(webPin{AIDisclosures: []byte(`[]`)}) || isAIPin(webPin{AIDisclosures: []byte(`{"values":[]}`)}) {
		t.Fatal("empty disclosure dropped")
	}
	if !isAIPin(webPin{Description: "Stunning AI generated car art"}) || !isAIPin(webPin{Title: "midjourney dragon"}) {
		t.Fatal("self-declared AI pin kept")
	}
	if !isAIPin(webPin{Description: "AI Assisted Designs by Shelley Bates"}) {
		t.Fatal("AI Assisted Designs pin kept")
	}
	if !isAIPin(webPin{Title: "AI-assisted kitchen"}) || !isAIPin(webPin{Description: "designed with AI"}) {
		t.Fatal("similar AI-made wording kept")
	}
	if isAIPin(webPin{Title: "Thai street food", Description: "Bangkok market stall"}) {
		t.Fatal("false positive on a word containing ai")
	}
	if isAIPin(webPin{Title: "Ai Tenshi Kaiwai"}) {
		t.Fatal("bare ai word dropped an ordinary pin")
	}
	if isAIPin(webPin{Title: "kitchen interior", Description: "wooden cabinets and white counters"}) {
		t.Fatal("ordinary kitchen photo dropped")
	}
}

func TestCollectPinsDropsLabelledAI(t *testing.T) {
	pins := []webPin{
		{
			ID:     "photo",
			Title:  "Thai street food",
			Type:   "pin",
			Images: map[string]webImage{"736x": {URL: "https://i.pinimg.com/736x/aa/bb/cc/aabbcc.jpg", Width: 736}},
		},
		{
			ID:          "labelled",
			Title:       "kitchen",
			Type:        "pin",
			MediaSource: []byte("11"),
			Images:      map[string]webImage{"736x": {URL: "https://i.pinimg.com/736x/dd/ee/ff/ddeeff.jpg", Width: 736}},
		},
		{
			ID:     "named",
			Title:  "Ai Tenshi Kaiwai",
			Type:   "pin",
			Images: map[string]webImage{"736x": {URL: "https://i.pinimg.com/736x/11/22/33/112233.jpg", Width: 736}},
		},
		{
			ID:          "assisted",
			Title:       "kitchen interior",
			Description: "AI Assisted Designs by Shelley Bates",
			Type:        "pin",
			Images:      map[string]webImage{"736x": {URL: "https://i.pinimg.com/736x/4a/ce/97/4ace97.jpg", Width: 736}},
		},
	}
	var pool []pinCandidate
	added := collectPins(&pool, map[string]bool{}, pins, 10)
	if added != 2 || len(pool) != 2 {
		t.Fatalf("kept %d pins, want the two unlabelled photos", added)
	}
	if pool[0].hit.ID != "photo" || pool[1].hit.ID != "named" {
		t.Fatalf("got ids %s %s", pool[0].hit.ID, pool[1].hit.ID)
	}
}

func TestHitsFromDropsDeclaredAI(t *testing.T) {
	img := pinImage{URL: "https://i.pinimg.com/736x/aa/bb/cc/photo.jpg", Width: 736}
	items := []pinItem{
		{ID: "keep", Title: "Thai street food", Media: struct {
			Images map[string]pinImage `json:"images"`
		}{Images: map[string]pinImage{"736x": img}}},
		{ID: "drop", Title: "midjourney dragon", Media: struct {
			Images map[string]pinImage `json:"images"`
		}{Images: map[string]pinImage{"736x": {URL: "https://i.pinimg.com/736x/dd/ee/ff/ai.jpg", Width: 736}}}},
		{ID: "assisted", Title: "kitchen", Description: "AI Assisted Designs by Shelley Bates", Media: struct {
			Images map[string]pinImage `json:"images"`
		}{Images: map[string]pinImage{"736x": {URL: "https://i.pinimg.com/736x/4a/ce/97/4ace97.jpg", Width: 736}}}},
		{ID: "disclosed", Title: "portrait", AIDisclosures: []byte(`{"values":["AI_MODIFIED"]}`), Media: struct {
			Images map[string]pinImage `json:"images"`
		}{Images: map[string]pinImage{"736x": {URL: "https://i.pinimg.com/736x/44/55/66/445566.jpg", Width: 736}}}},
	}
	got := hitsFrom(items)
	if len(got) != 1 || got[0].ID != "keep" {
		t.Fatalf("got %#v", got)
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
