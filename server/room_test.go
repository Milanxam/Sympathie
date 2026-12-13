package main

import "testing"

func TestEnsureHostSurvivesDisconnectWhilePlayerRemains(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := &Client{id: "hosthost"}
	guest := &Client{id: "guestgst"}
	r.clients[host] = true
	r.conns[host.id] = host
	r.players[host.id] = &Player{ID: host.id, Name: "A"}
	r.hostID = host.id

	delete(r.clients, host)
	delete(r.conns, host.id)
	r.ensureHost(guest)
	if r.hostID != host.id {
		t.Fatalf("host changed to %q", r.hostID)
	}
}

func TestEnsureHostMovesOnWhenHostPlayerGone(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.hostID = "hosthost"
	guest := &Client{id: "guestgst"}
	r.clients[guest] = true
	r.conns[guest.id] = guest
	r.ensureHost(guest)
	if r.hostID != guest.id {
		t.Fatalf("host = %q", r.hostID)
	}
}

func TestMaybeFinalizeWaitsForEveryPresentPlayer(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "A"}
	r.players["guesser1"] = &Player{ID: "guesser1", Name: "B"}
	guesser := &Client{id: "guesser1", send: make(chan []byte, 1)}
	r.clients[guesser] = true
	r.conns[guesser.id] = guesser
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}
	r.lockedIn["ghost"] = []string{"c2", "c1"}

	r.maybeFinalize()
	if r.phase != "ranking" {
		t.Fatal("finalized while a present player had not locked in")
	}

	r.lockedIn["guesser1"] = []string{"c1", "c2"}
	r.maybeFinalize()
	if r.phase != "reveal" {
		t.Fatal("expected reveal")
	}
	if r.players["guesser1"].Score != 2 {
		t.Fatalf("score = %d", r.players["guesser1"].Score)
	}
}

func TestForgetPlayerKeepsRankerAnswer(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.hostID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "A"}
	r.players["guesser1"] = &Player{ID: "guesser1", Name: "B"}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}
	r.lockedIn["guesser1"] = []string{"c1", "c2"}
	guest := &Client{id: "guesser1"}
	r.clients[guest] = true
	r.conns[guest.id] = guest

	r.forgetPlayer("ranker01")
	if _, ok := r.players["ranker01"]; ok {
		t.Fatal("ranker still seated")
	}
	if got := r.lockedIn["ranker01"]; len(got) != 2 || got[0] != "c1" {
		t.Fatalf("answer = %#v", got)
	}
	if r.phase != "reveal" {
		t.Fatal("round should score once the remaining players are locked")
	}
	if r.hostID != "guesser1" {
		t.Fatalf("host = %q", r.hostID)
	}
}

func TestRankerCyclesInJoinOrder(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "lobby"
	for _, id := range []string{"bbbbbbb2", "ccccccc3"} {
		r.players[id] = &Player{ID: id, Name: id}
		r.rememberTurn(id)
	}
	r.advanceRound()
	if r.rankerID != "bbbbbbb2" {
		t.Fatalf("first chooser = %s", r.rankerID)
	}
	r.phase = "reveal"
	r.players["aaaaaaa1"] = &Player{ID: "aaaaaaa1", Name: "A"}
	r.rememberTurn("aaaaaaa1")
	r.advanceRound()
	if r.rankerID != "ccccccc3" {
		t.Fatalf("second chooser = %s, same person repeated", r.rankerID)
	}
	r.phase = "reveal"
	r.advanceRound()
	if r.rankerID != "aaaaaaa1" {
		t.Fatalf("third chooser = %s", r.rankerID)
	}
	r.phase = "reveal"
	r.advanceRound()
	if r.rankerID != "bbbbbbb2" {
		t.Fatalf("wrap chooser = %s", r.rankerID)
	}
}

func TestDisconnectKeepsSeatScoreAndHost(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := &Client{id: "hosthost", send: make(chan []byte, 1)}
	r.clients[host] = true
	r.conns[host.id] = host
	r.players[host.id] = &Player{ID: host.id, Name: "A", Score: 4}
	r.hostID = host.id

	if r.detach(host) {
		t.Fatal("room closed")
	}
	if r.players[host.id] == nil || r.players[host.id].Score != 4 {
		t.Fatal("seat or score was dropped")
	}
	if r.hostID != host.id {
		t.Fatalf("host = %q", r.hostID)
	}
}

func TestDisconnectedGuesserDoesNotBlockOrLoseScore(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "A"}
	r.players["awayaway"] = &Player{ID: "awayaway", Name: "B", Score: 3}
	ranker := &Client{id: "ranker01", send: make(chan []byte, 1)}
	r.clients[ranker] = true
	r.conns[ranker.id] = ranker
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}

	r.maybeFinalize()
	if r.phase != "reveal" {
		t.Fatal("round waited on a disconnected player")
	}
	if r.players["awayaway"].Score != 3 {
		t.Fatalf("score = %d", r.players["awayaway"].Score)
	}
}

func TestSameCardOrder(t *testing.T) {
	cards := []Card{{ID: "a"}, {ID: "b"}}
	if !sameCardOrder([]string{"b", "a"}, cards) {
		t.Fatal("expected permutation to be valid")
	}
	if sameCardOrder([]string{"a", "a"}, cards) {
		t.Fatal("duplicate id accepted")
	}
	if sameCardOrder([]string{"a"}, cards) {
		t.Fatal("short order accepted")
	}
}

func TestOriginAllowed(t *testing.T) {
	if !originAllowed("http://127.0.0.1:5173", nil) {
		t.Fatal("local dev origin refused")
	}
	if !originAllowed("https://sympathie.vercel.app", []string{"https://sympathie.vercel.app"}) {
		t.Fatal("listed origin refused")
	}
	if originAllowed("https://evil.example", []string{"https://sympathie.vercel.app"}) {
		t.Fatal("unlisted origin allowed")
	}
}

func TestUploadNameOK(t *testing.T) {
	if !uploadNameOK("abcd1234.jpg") {
		t.Fatal("expected a saved upload name")
	}
	if uploadNameOK("../abcd1234.jpg") || uploadNameOK("abcd1234.txt") || uploadNameOK("short.jpg") {
		t.Fatal("unsafe upload name accepted")
	}
}

func TestValidPlayerID(t *testing.T) {
	if !validPlayerID("abcd1234") {
		t.Fatal("expected valid")
	}
	if validPlayerID("short") || validPlayerID("HasUpper1") || validPlayerID("abc-1234") {
		t.Fatal("expected invalid")
	}
}

func TestAllowedPinURL(t *testing.T) {
	ok := []string{
		"https://i.pinimg.com/736x/aa/bb/cc.jpg",
		"https://i2.pinimg.com/x/y.jpg",
	}
	bad := []string{
		"http://i.pinimg.com/a.jpg",
		"https://evil.example/a.jpg",
		"https://pinimg.com.evil.com/a.jpg",
		"https://user:pass@i.pinimg.com/a.jpg",
		"https://notpinimg.com/a.jpg",
	}
	for _, u := range ok {
		if !allowedPinURL(u) {
			t.Errorf("rejected %s", u)
		}
	}
	for _, u := range bad {
		if allowedPinURL(u) {
			t.Errorf("allowed %s", u)
		}
	}
}

func TestBestPinImagePrefersMidSize(t *testing.T) {
	got := bestPinImage(map[string]pinImage{
		"tiny":  {URL: "https://i.pinimg.com/tiny.jpg", Width: 75},
		"mid":   {URL: "https://i.pinimg.com/mid.jpg", Width: 564},
		"huge":  {URL: "https://i.pinimg.com/huge.jpg", Width: 2000},
		"other": {URL: "https://evil.example/x.jpg", Width: 600},
	})
	if got != "https://i.pinimg.com/mid.jpg" {
		t.Fatalf("got %s", got)
	}
}

func TestSanitizeName(t *testing.T) {
	if got := sanitizeName("  Ada Lovelace  "); got != "Ada Lovelace" {
		t.Fatalf("got %q", got)
	}
	if got := sanitizeName("abcdefghijklmnopqrstuvwxyz"); len([]rune(got)) != 16 {
		t.Fatalf("len %d %q", len([]rune(got)), got)
	}
	if got := sanitizeName("a\nb"); got != "ab" {
		t.Fatalf("got %q", got)
	}
}
