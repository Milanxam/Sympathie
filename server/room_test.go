package main

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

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

func addOnline(r *Room, id, name string) *Client {
	c := &Client{id: id, send: make(chan []byte, 8)}
	r.clients[c] = true
	r.conns[id] = c
	r.players[id] = &Player{ID: id, Name: name}
	r.rememberTurn(id)
	return c
}

func TestEnsureHostFallbackIsDeterministicAndOnline(t *testing.T) {
	for i := 0; i < 20; i++ {
		r := NewRoom("1234", func() {})
		addOnline(r, "aaaaaaa1", "A")
		addOnline(r, "bbbbbbb2", "B")
		addOnline(r, "ccccccc3", "C")
		r.hostID = "aaaaaaa1"
		delete(r.conns, "bbbbbbb2")
		delete(r.conns, "aaaaaaa1")
		r.forgetPlayer("aaaaaaa1")
		if r.hostID != "ccccccc3" {
			t.Fatalf("host = %q, want first online player in join order", r.hostID)
		}
	}
}

func TestNextRankerSkipsAwayPlayers(t *testing.T) {
	r := NewRoom("1234", func() {})
	addOnline(r, "aaaaaaa1", "A")
	addOnline(r, "bbbbbbb2", "B")
	addOnline(r, "ccccccc3", "C")
	r.rankerID = "aaaaaaa1"
	delete(r.conns, "bbbbbbb2")
	if got := r.nextRanker(); got != "ccccccc3" {
		t.Fatalf("chooser = %s, want the next online player", got)
	}
}

func TestClaimHostOnlyWhenHostIsAway(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "aaaaaaa1", "A")
	guest := addOnline(r, "bbbbbbb2", "B")
	r.hostID = host.id

	r.handle(envelope{client: guest, msg: Incoming{Type: "claimHost"}})
	if r.hostID != host.id {
		t.Fatal("host stolen while the host is online")
	}
	delete(r.conns, host.id)
	r.handle(envelope{client: guest, msg: Incoming{Type: "claimHost"}})
	if r.hostID != guest.id {
		t.Fatalf("host = %q", r.hostID)
	}
}

func TestSkipRoundNeedsHostAndAwayChooser(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "aaaaaaa1", "A")
	addOnline(r, "bbbbbbb2", "B")
	r.hostID = host.id
	r.phase = "prompt"
	r.rankerID = "bbbbbbb2"
	r.round = 1

	r.handle(envelope{client: host, msg: Incoming{Type: "skipRound"}})
	if r.rankerID != "bbbbbbb2" {
		t.Fatal("skipped while the chooser is online")
	}
	delete(r.conns, "bbbbbbb2")
	r.handle(envelope{client: host, msg: Incoming{Type: "skipRound"}})
	if r.rankerID != "aaaaaaa1" || r.round != 2 {
		t.Fatalf("ranker %s round %d", r.rankerID, r.round)
	}
}

func TestRankingBroadcastHidesOrders(t *testing.T) {
	r := NewRoom("1234", func() {})
	c := addOnline(r, "aaaaaaa1", "A")
	r.phase = "ranking"
	r.lockedIn["aaaaaaa1"] = []string{"c1", "c2"}
	r.broadcast()
	msg := string(<-c.send)
	if strings.Contains(msg, "c1") {
		t.Fatalf("locked order leaked during ranking: %s", msg)
	}
	if !strings.Contains(msg, `"aaaaaaa1":[]`) {
		t.Fatalf("locked marker missing: %s", msg)
	}
}

func TestLastGuesserDisconnectingFinishesRoundAfterGrace(t *testing.T) {
	old := finalizeGrace
	finalizeGrace = 10 * time.Millisecond
	defer func() { finalizeGrace = old }()

	r := NewRoom("1234", func() {})
	addOnline(r, "ranker01", "A")
	g := addOnline(r, "guesser1", "B")
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}

	r.detach(g)
	if r.phase != "ranking" {
		t.Fatal("finalized instantly instead of waiting out the grace")
	}
	select {
	case <-r.recheck:
	case <-time.After(time.Second):
		t.Fatal("no recheck scheduled")
	}
	r.maybeFinalize()
	if r.phase != "reveal" {
		t.Fatal("round stayed stuck")
	}
}

func TestSanitizeCards(t *testing.T) {
	good := []Card{{ID: "a"}, {ID: "b"}, {ID: "c"}, {ID: "d"}, {ID: "e", Type: "image", Src: "javascript:alert(1)"}}
	out, ok := sanitizeCards(good)
	if !ok || out[4].Src != "" || out[0].Type != "emoji" {
		t.Fatalf("ok=%v %#v", ok, out)
	}
	dup := []Card{{ID: "a"}, {ID: "a"}, {ID: "c"}, {ID: "d"}, {ID: "e"}}
	if _, ok := sanitizeCards(dup); ok {
		t.Fatal("duplicate ids accepted")
	}
	if _, ok := sanitizeCards(good[:4]); !ok {
		t.Fatal("four cards rejected")
	}
	if _, ok := sanitizeCards(good[:1]); ok {
		t.Fatal("one card accepted")
	}
	tooMany := make([]Card, 13)
	for i := range tooMany {
		tooMany[i] = Card{ID: "c" + strings.Repeat("x", i+1)}
	}
	if _, ok := sanitizeCards(tooMany); ok {
		t.Fatal("thirteen cards accepted")
	}
}

func TestPersonalModeChooserRotatesAndEveryoneScores(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "aaaaaaa1", "A")
	guest := addOnline(r, "bbbbbbb2", "B")
	r.hostID = host.id
	r.phase = "lobby"

	r.handle(envelope{client: guest, msg: Incoming{Type: "setMode", Mode: "personal"}})
	if r.mode != "classic" {
		t.Fatal("guest changed the mode")
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "setMode", Mode: "personal"}})
	if r.mode != "personal" {
		t.Fatal("host could not set personal mode")
	}

	r.advanceRound()
	if r.rankerID != host.id || r.phase != "prompt" {
		t.Fatalf("chooser %s phase %s", r.rankerID, r.phase)
	}
	r.handle(envelope{client: guest, msg: Incoming{Type: "startRound", Prompt: "Who?", Cards: []Card{{ID: "a"}, {ID: "b"}}}})
	if r.phase != "prompt" {
		t.Fatal("guest started a personal round")
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "startRound", Prompt: "Who?", Cards: []Card{{ID: "a"}, {ID: "b"}}}})
	if r.phase != "ranking" {
		t.Fatal("host could not start a two-card round")
	}

	r.handle(envelope{client: host, msg: Incoming{Type: "lockIn", Order: []string{"a", "b"}}})
	r.handle(envelope{client: guest, msg: Incoming{Type: "lockIn", Order: []string{"b", "a"}}})
	if r.phase != "reveal" {
		t.Fatal("personal round did not reveal")
	}
	if r.players[host.id].Score != 0 || r.players[guest.id].Score != 0 {
		t.Fatalf("opposite orders scored host=%d guest=%d", r.players[host.id].Score, r.players[guest.id].Score)
	}
	if r.result == nil || len(r.result.Answer) != 0 {
		t.Fatalf("personal result should not treat one order as the answer: %#v", r.result)
	}

	r.phase = "reveal"
	r.advanceRound()
	if r.rankerID != guest.id {
		t.Fatalf("personal chooser stayed on %s, want the next player", r.rankerID)
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "startRound", Prompt: "Again?", Cards: []Card{{ID: "a"}, {ID: "b"}}}})
	if r.phase != "prompt" {
		t.Fatal("host started a personal round after the chooser rotated")
	}
	r.handle(envelope{client: guest, msg: Incoming{Type: "startRound", Prompt: "Again?", Cards: []Card{{ID: "a"}, {ID: "b"}}}})
	if r.phase != "ranking" {
		t.Fatal("rotated chooser could not start the next personal round")
	}
}

func TestPersonalModeMatchingOrdersScoreTogether(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.mode = "personal"
	r.phase = "ranking"
	r.hostID = "aaaaaaa1"
	r.rankerID = "aaaaaaa1"
	addOnline(r, "aaaaaaa1", "A")
	addOnline(r, "bbbbbbb2", "B")
	addOnline(r, "ccccccc3", "C")
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["aaaaaaa1"] = []string{"c1", "c2"}
	r.lockedIn["bbbbbbb2"] = []string{"c1", "c2"}
	r.lockedIn["ccccccc3"] = []string{"c2", "c1"}
	r.maybeFinalize()
	if r.phase != "reveal" {
		t.Fatal("expected reveal")
	}
	if r.players["aaaaaaa1"].Score != 2 || r.players["bbbbbbb2"].Score != 2 || r.players["ccccccc3"].Score != 0 {
		t.Fatalf("scores A=%d B=%d C=%d", r.players["aaaaaaa1"].Score, r.players["bbbbbbb2"].Score, r.players["ccccccc3"].Score)
	}
}

func TestPerfectRoundCountsAndSyncAnswersOnlySender(t *testing.T) {
	r := NewRoom("1234", func() {})
	ranker := addOnline(r, "ranker01", "A")
	guest := addOnline(r, "guesser1", "B")
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}
	r.lockedIn["guesser1"] = []string{"c1", "c2"}
	r.maybeFinalize()
	if r.players["guesser1"].Perfects != 1 || r.players["ranker01"].Perfects != 0 {
		t.Fatalf("perfects: guesser %d ranker %d", r.players["guesser1"].Perfects, r.players["ranker01"].Perfects)
	}

	r.handle(envelope{client: guest, msg: Incoming{Type: "sync"}})
	if len(guest.send) != 1 || len(ranker.send) != 0 {
		t.Fatalf("sync went to guest=%d ranker=%d", len(guest.send), len(ranker.send))
	}
}

func TestCallOutRules(t *testing.T) {
	r := NewRoom("1234", func() {})
	ranker := addOnline(r, "ranker01", "A")
	guest := addOnline(r, "guesser1", "B")
	r.rankerID = "ranker01"
	r.hostID = "ranker01"
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}

	r.phase = "ranking"
	r.handle(envelope{client: guest, msg: Incoming{Type: "callOut", CardID: "c1"}})
	if len(r.callouts) != 0 {
		t.Fatal("call-out accepted before the reveal")
	}

	r.phase = "reveal"
	r.handle(envelope{client: ranker, msg: Incoming{Type: "callOut", CardID: "c1"}})
	r.handle(envelope{client: guest, msg: Incoming{Type: "callOut", CardID: "nope"}})
	if len(r.callouts) != 0 {
		t.Fatal("chooser or unknown card accepted")
	}

	r.handle(envelope{client: guest, msg: Incoming{Type: "callOut", CardID: "c1"}})
	r.handle(envelope{client: guest, msg: Incoming{Type: "callOut", CardID: "c1"}})
	r.handle(envelope{client: guest, msg: Incoming{Type: "callOut", CardID: "c2"}})
	if len(r.callouts) != 2 {
		t.Fatalf("callouts = %d, want 2 (duplicates ignored, several cards allowed)", len(r.callouts))
	}

	r.handle(envelope{client: guest, msg: Incoming{Type: "resolveCallout", CallID: r.callouts[0].ID}})
	if r.callouts[0].Done {
		t.Fatal("a guesser resolved a call-out")
	}
	r.handle(envelope{client: ranker, msg: Incoming{Type: "resolveCallout", CallID: r.callouts[0].ID}})
	if !r.callouts[0].Done || r.callouts[1].Done {
		t.Fatalf("resolve flags wrong: %+v", r.callouts)
	}

	r.advanceRound()
	if len(r.callouts) != 0 {
		t.Fatal("call-outs survived into the next round")
	}
}

func TestPersonalCallOutNeedsRankingOwner(t *testing.T) {
	r := NewRoom("1234", func() {})
	ada := addOnline(r, "aaaaaaa1", "A")
	bea := addOnline(r, "bbbbbbb2", "B")
	r.mode = "personal"
	r.hostID = ada.id
	r.rankerID = ada.id
	r.phase = "reveal"
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn[ada.id] = []string{"c1", "c2"}
	r.lockedIn[bea.id] = []string{"c2", "c1"}

	r.handle(envelope{client: bea, msg: Incoming{Type: "callOut", CardID: "c1"}})
	r.handle(envelope{client: bea, msg: Incoming{Type: "callOut", CardID: "c1", Owner: bea.id}})
	r.handle(envelope{client: bea, msg: Incoming{Type: "callOut", CardID: "nope", Owner: ada.id}})
	if len(r.callouts) != 0 {
		t.Fatal("personal call-out accepted without another player's ranking")
	}

	r.handle(envelope{client: bea, msg: Incoming{Type: "callOut", CardID: "c1", Owner: ada.id}})
	r.handle(envelope{client: bea, msg: Incoming{Type: "callOut", CardID: "c1", Owner: ada.id}})
	if len(r.callouts) != 1 || r.callouts[0].Owner != ada.id {
		t.Fatalf("callouts = %+v", r.callouts)
	}

	r.handle(envelope{client: bea, msg: Incoming{Type: "resolveCallout", CallID: r.callouts[0].ID}})
	if r.callouts[0].Done {
		t.Fatal("the caller resolved a personal call-out")
	}
	r.handle(envelope{client: ada, msg: Incoming{Type: "resolveCallout", CallID: r.callouts[0].ID}})
	if !r.callouts[0].Done {
		t.Fatal("ranking owner could not resolve the call-out")
	}
}

func TestFreeRoomRejectsSeventhPlayer(t *testing.T) {
	r := NewRoom("1234", func() {})
	for i := 0; i < freePlayerLimit; i++ {
		id := "player0" + string(rune('a'+i))
		client := &Client{id: id, send: make(chan []byte, 2)}
		r.players[id] = &Player{ID: id, Name: id}
		r.conns[id] = client
	}
	extra := &Client{id: "playerzz", send: make(chan []byte, 2)}
	r.handle(envelope{client: extra, msg: Incoming{Type: "join", Name: "Late"}})
	if _, ok := r.players[extra.id]; ok {
		t.Fatal("seventh player joined a free room")
	}
	select {
	case raw := <-extra.send:
		if !strings.Contains(string(raw), `"full"`) {
			t.Fatalf("expected full message, got %s", raw)
		}
	default:
		t.Fatal("no full message")
	}
}

func TestCustomDeckCardsClipToHostPlan(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := &Client{id: "hosthost"}
	r.hostID = host.id
	cards := make([]Card, 120)
	for i := range cards {
		cards[i] = Card{ID: fmt.Sprintf("card%04d", i), Type: "emoji", Label: "Card"}
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "setDecks", Decks: []Deck{
		{ID: "deckcustom", Name: "Custom", Cards: cards},
		{ID: "countries", PresetID: "countries", Name: "Countries", Cards: cards},
	}}})
	if len(r.decks) != 2 {
		t.Fatalf("kept %d decks", len(r.decks))
	}
	if len(r.decks[0].Cards) != freeCustomDeckCards {
		t.Fatalf("free custom deck kept %d cards, want %d", len(r.decks[0].Cards), freeCustomDeckCards)
	}
	if len(r.decks[1].Cards) != 120 {
		t.Fatalf("built-in deck was clipped to %d", len(r.decks[1].Cards))
	}
	r.hostPremium = true
	proCards := make([]Card, 260)
	for i := range proCards {
		proCards[i] = Card{ID: fmt.Sprintf("pro%04d", i), Type: "emoji", Label: "Card"}
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "setDecks", Decks: []Deck{
		{ID: "deckcustom", Name: "Custom", Cards: proCards},
		{ID: "countries", PresetID: "countries", Name: "Countries", Cards: proCards},
	}}})
	wantCustom := premiumCustomDeckCards
	if !premiumEnabled {
		wantCustom = freeCustomDeckCards
	}
	if len(r.decks[0].Cards) != wantCustom {
		t.Fatalf("pro custom deck kept %d cards, want %d", len(r.decks[0].Cards), wantCustom)
	}
	if len(r.decks[1].Cards) != 260 {
		t.Fatalf("built-in deck was clipped to %d", len(r.decks[1].Cards))
	}
}

func TestPremiumDeckStaysOutUntilHostUnlocks(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := &Client{id: "hosthost"}
	r.hostID = host.id
	r.handle(envelope{client: host, msg: Incoming{Type: "setDecks", Decks: []Deck{
		{ID: "animals", Name: "Animals", Cards: []Card{{ID: "c1", Type: "emoji", Emoji: "🐶", Label: "Dog"}}},
		{ID: "deckprem", PresetID: "night-out", Name: "Night out", Cards: []Card{{ID: "c2", Type: "emoji", Emoji: "🌙", Label: "Night"}}},
	}}})
	if len(r.decks) != 1 || r.decks[0].ID != "animals" {
		t.Fatalf("premium deck was kept: %+v", r.decks)
	}
	r.hostPremium = true
	r.handle(envelope{client: host, msg: Incoming{Type: "setDecks", Decks: []Deck{
		{ID: "deckprem", PresetID: "night-out", Name: "Night out", Cards: []Card{{ID: "c2", Type: "emoji", Emoji: "🌙", Label: "Night"}}},
	}}})
	if len(r.decks) != 1 || r.decks[0].PresetID != "night-out" {
		t.Fatalf("premium deck missing after unlock: %+v", r.decks)
	}
}

func TestClassicRoundRecordsDeckSynergy(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "prompt"
	r.rankerID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "Michaela"}
	r.players["guesser1"] = &Player{ID: "guesser1", Name: "Max"}
	r.decks = []Deck{{ID: "animals", Name: "Animals", Cards: []Card{{ID: "c1"}, {ID: "c2"}}}}
	ranker := &Client{id: "ranker01", send: make(chan []byte, 4)}
	guesser := &Client{id: "guesser1", send: make(chan []byte, 4)}
	r.clients[ranker] = true
	r.clients[guesser] = true
	r.conns[ranker.id] = ranker
	r.conns[guesser.id] = guesser

	r.handle(envelope{client: ranker, msg: Incoming{
		Type: "startRound", Prompt: "Favorite?", DeckID: "animals",
		Cards: []Card{{ID: "c1"}, {ID: "c2"}},
	}})
	r.handle(envelope{client: ranker, msg: Incoming{Type: "lockIn", Order: []string{"c1", "c2"}}})
	r.handle(envelope{client: guesser, msg: Incoming{Type: "lockIn", Order: []string{"c1", "c2"}}})

	deckBonds := r.deckBondList()
	if len(deckBonds) != 1 {
		t.Fatalf("deck bonds = %#v", deckBonds)
	}
	if deckBonds[0].DeckName != "Animals" || deckBonds[0].KnowerName != "Max" || deckBonds[0].KnownName != "Michaela" {
		t.Fatalf("deck bond = %#v", deckBonds[0])
	}
	if !strings.Contains(string(r.snapshot()), `"deckName":"Animals"`) {
		t.Fatal("snapshot missing deck synergy")
	}
}

func TestClassicRoundRecordsWhoKnewTheRanker(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "Michaela"}
	r.players["guesser1"] = &Player{ID: "guesser1", Name: "Max"}
	ranker := &Client{id: "ranker01", send: make(chan []byte, 1)}
	guesser := &Client{id: "guesser1", send: make(chan []byte, 1)}
	r.clients[ranker] = true
	r.clients[guesser] = true
	r.conns[ranker.id] = ranker
	r.conns[guesser.id] = guesser
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}
	r.lockedIn["guesser1"] = []string{"c1", "c2"}

	r.maybeFinalize()
	bonds := r.bondList()
	if len(bonds) != 1 {
		t.Fatalf("bonds = %#v", bonds)
	}
	if bonds[0].KnowerName != "Max" || bonds[0].KnownName != "Michaela" || bonds[0].Matches != 2 || bonds[0].Spots != 2 {
		t.Fatalf("bond = %#v", bonds[0])
	}
}

func TestLeaveRemovesPlayerFromSnapshot(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "hosthost", "Max")
	guest := addOnline(r, "guestgst", "Chris")
	r.phase = "gameOver"
	r.handle(envelope{client: guest, msg: Incoming{Type: "leave"}})
	if _, ok := r.players[guest.id]; ok {
		t.Fatal("leaver still seated")
	}
	if !strings.Contains(string(r.snapshot()), `"name":"Max"`) {
		t.Fatal("remaining player missing from snapshot")
	}
	if strings.Contains(string(r.snapshot()), `"name":"Chris"`) {
		t.Fatal("leaver still in ranking snapshot")
	}
	_ = host
}

func TestLeaveDropsBondsFromResults(t *testing.T) {
	r := NewRoom("1234", func() {})
	r.phase = "ranking"
	r.rankerID = "ranker01"
	r.players["ranker01"] = &Player{ID: "ranker01", Name: "Michaela"}
	r.players["guesser1"] = &Player{ID: "guesser1", Name: "Max"}
	r.players["guesser2"] = &Player{ID: "guesser2", Name: "Chris"}
	r.knownNames["ranker01"] = "Michaela"
	r.knownNames["guesser1"] = "Max"
	r.knownNames["guesser2"] = "Chris"
	ranker := &Client{id: "ranker01", send: make(chan []byte, 2)}
	guesser := &Client{id: "guesser1", send: make(chan []byte, 2)}
	leaver := &Client{id: "guesser2", send: make(chan []byte, 2)}
	r.clients[ranker] = true
	r.clients[guesser] = true
	r.clients[leaver] = true
	r.conns[ranker.id] = ranker
	r.conns[guesser.id] = guesser
	r.conns[leaver.id] = leaver
	r.cards = []Card{{ID: "c1"}, {ID: "c2"}}
	r.lockedIn["ranker01"] = []string{"c1", "c2"}
	r.lockedIn["guesser1"] = []string{"c1", "c2"}
	r.lockedIn["guesser2"] = []string{"c2", "c1"}
	r.maybeFinalize()
	if len(r.bondList()) != 2 {
		t.Fatalf("bonds before leave = %#v", r.bondList())
	}
	r.phase = "gameOver"
	r.handle(envelope{client: leaver, msg: Incoming{Type: "leave"}})
	bonds := r.bondList()
	if len(bonds) != 1 {
		t.Fatalf("bonds after leave = %#v", bonds)
	}
	if bonds[0].KnowerName != "Max" || bonds[0].KnownName != "Michaela" {
		t.Fatalf("remaining bond = %#v", bonds[0])
	}
	if strings.Contains(string(r.snapshot()), `"knowerName":"Chris"`) || strings.Contains(string(r.snapshot()), `"knownName":"Chris"`) {
		t.Fatal("leaver still in result bonds")
	}
}

func TestResultsDisconnectKeepsSeat(t *testing.T) {
	r := NewRoom("1234", func() {})
	addOnline(r, "hosthost", "Max")
	guest := addOnline(r, "guestgst", "Chris")
	r.phase = "gameOver"
	if r.detach(guest) {
		t.Fatal("room closed")
	}
	if r.players[guest.id] == nil {
		t.Fatal("away player left the results ranking")
	}
	select {
	case d := <-r.drop:
		t.Fatalf("results disconnect scheduled a drop for %s", d.id)
	case <-time.After(30 * time.Millisecond):
	}
	if _, ok := r.players[guest.id]; !ok {
		t.Fatal("disconnected player left the results ranking")
	}
	snap := string(r.snapshot())
	if !strings.Contains(snap, `"name":"Chris"`) {
		t.Fatal("away player missing from ranking snapshot")
	}
	if !strings.Contains(snap, `"connected":false`) {
		t.Fatal("away player was not marked disconnected")
	}
}

func TestReturnToLobbyKeepsRoomAndClearsScores(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "hosthost", "Ada")
	guest := addOnline(r, "guestgst", "Bea")
	r.hostID = host.id
	r.mode = "personal"
	r.decks = []Deck{{ID: "animals", Name: "Animals", Cards: []Card{{ID: "c1"}}}}
	r.activeDeckID = "animals"
	r.players[host.id].Score = 8
	r.players[guest.id].Score = 5
	r.players[host.id].Perfects = 1
	r.round = 2
	r.rankerID = guest.id
	r.phase = "gameOver"
	r.bonds["x"] = &Bond{Knower: host.id, Known: guest.id, Matches: 3, Spots: 5, Rounds: 1}
	r.handle(envelope{client: guest, msg: Incoming{Type: "returnToLobby"}})
	if r.phase != "lobby" {
		t.Fatalf("phase = %s", r.phase)
	}
	if r.players[host.id] == nil || r.players[guest.id] == nil {
		t.Fatal("players left the room")
	}
	if r.players[host.id].Score != 0 || r.players[guest.id].Score != 0 || r.players[host.id].Perfects != 0 {
		t.Fatal("scores were kept")
	}
	if r.round != 0 || len(r.bonds) != 0 {
		t.Fatal("round history was kept")
	}
	if r.mode != "personal" || r.activeDeckID != "animals" || len(r.decks) != 1 {
		t.Fatal("lobby lost the mode or deck")
	}
	r.handle(envelope{client: host, msg: Incoming{Type: "setMode", Mode: "classic"}})
	if r.mode != "classic" {
		t.Fatal("mode could not change after returning to the lobby")
	}
}

func TestPlayAgainFromResultsStartsAFreshGame(t *testing.T) {
	r := NewRoom("1234", func() {})
	host := addOnline(r, "hosthost", "Ada")
	guest := addOnline(r, "guestgst", "Bea")
	r.hostID = host.id
	r.players[host.id].Score = 6
	r.players[guest.id].Score = 4
	r.round = 3
	r.phase = "gameOver"
	r.handle(envelope{client: host, msg: Incoming{Type: "nextRound"}})
	if r.phase != "prompt" || r.round != 1 {
		t.Fatalf("phase %s round %d", r.phase, r.round)
	}
	if r.players[host.id].Score != 0 || r.players[guest.id].Score != 0 {
		t.Fatal("play again kept the old scores")
	}
	_ = guest
}
