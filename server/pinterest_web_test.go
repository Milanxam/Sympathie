package main

import "testing"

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
