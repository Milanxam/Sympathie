package main

import (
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
	if _, _, err := parseBoardLink("https://www.pinterest.com/pin/12345/"); err == nil {
		t.Fatal("pin url accepted as a board")
	}
	if _, _, err := parseBoardLink("https://example.com/a/b"); err == nil {
		t.Fatal("other site accepted")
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
