package main

import (
	"encoding/json"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ---------------------------------------------------------------------------
// Actor-style room: one goroutine owns ALL of this room's state, so the game
// logic below is plain sequential code with no mutexes. The server is the
// single source of truth; after any state change it broadcasts the full game
// state to every client. Clients are dumb renderers and never compute scores
// or consensus themselves.
// ---------------------------------------------------------------------------

// A dropped socket (phone locked, app switched, brief network loss) does not
// remove the player. They keep their seat, score, and host role until they tap
// Leave. Reconnecting with the same player id takes the same seat.

// Countries keeps every Unicode country flag, so a deck may hold more than the
// earlier 200-card cap.
const maxDeckCards = 300

// ---- wire types ----

type Card struct {
	ID    string `json:"id"`
	Type  string `json:"type"` // "emoji" | "image"
	Emoji string `json:"emoji,omitempty"`
	Label string `json:"label,omitempty"`
	Src   string `json:"src,omitempty"` // image URL (not base64, ideally)
	C1    string `json:"c1,omitempty"`
	C2    string `json:"c2,omitempty"`
}

type Player struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Score     int    `json:"score"`
	Perfects  int    `json:"perfects"`
	Host      bool   `json:"host"`
	Connected bool   `json:"connected"`
}

// Deck is a named pool of cards the host builds in the lobby. Each round draws
// from the chosen deck. Shared via game state so any ranker can use it.
type Deck struct {
	ID       string `json:"id"`
	PresetID string `json:"presetId,omitempty"`
	Icon     string `json:"icon,omitempty"`
	Name     string `json:"name"`
	Prompt   string `json:"prompt,omitempty"`
	Cards    []Card `json:"cards"`
}

type Result struct {
	Answer     []string       `json:"answer"`     // the ranker's true order
	RoundScore map[string]int `json:"roundScore"` // points each player earned
}

// Bond is how often one player matched another's order. In classic mode the
// knower guessed the known player's ranking. In personal mode both directions
// are recorded with the same match count.
type Bond struct {
	Knower     string `json:"knower"`
	KnowerName string `json:"knowerName"`
	Known      string `json:"known"`
	KnownName  string `json:"knownName"`
	Matches    int    `json:"matches"`
	Spots      int    `json:"spots"`
	Rounds     int    `json:"rounds"`
	DeckID     string `json:"deckId,omitempty"`
	DeckName   string `json:"deckName,omitempty"`
}

// Callout is a player challenging one of the chooser's picks during the reveal;
// the chooser is asked to explain it.
type Callout struct {
	ID     string `json:"id"`
	CardID string `json:"cardId"`
	By     string `json:"by"`
	Owner  string `json:"owner,omitempty"` // whose ranking was called; empty in classic mode
	Done   bool   `json:"done"`
}

// GameState is exactly what the front-end renders.
type GameState struct {
	Phase        string              `json:"phase"`
	HostID       string              `json:"hostId"`
	RankerID     string              `json:"rankerId"` // whose order everyone guesses
	Round        int                 `json:"round"`
	Prompt       string              `json:"prompt"`
	Players      []Player            `json:"players"`
	Cards        []Card              `json:"cards"`
	Decks        []Deck              `json:"decks"`        // host-built deck library
	ActiveDeckID string              `json:"activeDeckId"` // default deck for rounds
	LockedIn     map[string][]string `json:"lockedIn"`
	Result       *Result             `json:"result"`
	Callouts     []Callout           `json:"callouts"`
	Bonds        []Bond              `json:"bonds"`
	DeckBonds    []Bond              `json:"deckBonds"`
	Mode         string              `json:"mode"` // "classic" | "personal"
	MaxPlayers   int                 `json:"maxPlayers"`
	Premium      bool                `json:"premium"`
}

// Incoming message from a client.
type Incoming struct {
	Type   string   `json:"type"`
	Name   string   `json:"name,omitempty"`
	Prompt string   `json:"prompt,omitempty"`
	Cards  []Card   `json:"cards,omitempty"`
	Order  []string `json:"order,omitempty"`
	Decks  []Deck   `json:"decks,omitempty"`
	DeckID string   `json:"deckId,omitempty"`
	CardID string   `json:"cardId,omitempty"`
	Owner  string   `json:"owner,omitempty"`
	CallID string   `json:"callId,omitempty"`
	Mode   string   `json:"mode,omitempty"`
	Token  string   `json:"token,omitempty"`
}

// envelope pairs a parsed message with its sender.
type envelope struct {
	client *Client
	msg    Incoming
}

type dropNotice struct {
	id  string
	gen int
}

type Room struct {
	code         string
	clients      map[*Client]bool
	conns        map[string]*Client // player id → active socket
	players      map[string]*Player // keyed by client id
	graceGen     map[string]int     // bumped to cancel a pending removal
	turnOrder    []string           // join order; the chooser walks this list
	hostID       string
	hostPremium  bool
	maxPlayers   int
	rankerID     string // the player whose order everyone else guesses this round
	round        int
	prompt       string
	cards        []Card
	decks        []Deck
	activeDeckID string
	lockedIn     map[string][]string
	result       *Result
	bonds         map[string]*Bond // knower + known, accumulated across rounds
	deckBonds     map[string]*Bond // same pairs, split by the deck used that round
	roundDeckID   string
	roundDeckName string
	knownNames   map[string]string
	callouts     []Callout
	calloutSeq   int
	phase        string
	mode         string // "classic" (guess the ranker) or "personal" (everyone ranks for themselves)
	closing      bool
	closed       chan struct{}
	shutOnce     sync.Once

	register   chan *Client
	unregister chan *Client
	inbound    chan envelope
	drop       chan dropNotice
	recheck    chan string
	stats      chan chan roomLive
	onEmpty    func()
}

// roomLive is a snapshot of one open room for the private dashboard.
type roomLive struct {
	Code        string `json:"code"`
	Phase       string `json:"phase"`
	Players     int    `json:"players"`
	Connected   int    `json:"connected"`
	Host        bool   `json:"host"`
	HostPremium bool   `json:"hostPremium"`
}

// maxCallouts bounds how many call-outs one round can collect.
const maxCallouts = 30

// finalizeGrace is how long an absent guesser is waited for before the round
// is scored without them.
var finalizeGrace = 20 * time.Second

// A results-screen disconnect keeps the seat, so an away player stays on the
// ranking until they tap Leave.

func NewRoom(code string, onEmpty func()) *Room {
	return &Room{
		code:       code,
		clients:    make(map[*Client]bool),
		conns:      make(map[string]*Client),
		players:    make(map[string]*Player),
		graceGen:   make(map[string]int),
		lockedIn:   make(map[string][]string),
		bonds:      make(map[string]*Bond),
		deckBonds:  make(map[string]*Bond),
		knownNames: make(map[string]string),
		phase:      "lobby",
		mode:       "classic",
		maxPlayers: freePlayerLimit,
		register:   make(chan *Client),
		unregister: make(chan *Client),
		inbound:    make(chan envelope, 64),
		drop:       make(chan dropNotice, 32),
		recheck:    make(chan string, 32),
		stats:      make(chan chan roomLive),
		closed:     make(chan struct{}),
		onEmpty:    onEmpty,
	}
}

func (r *Room) live() (roomLive, bool) {
	reply := make(chan roomLive, 1)
	timer := time.NewTimer(400 * time.Millisecond)
	defer timer.Stop()
	select {
	case r.stats <- reply:
	case <-r.closed:
		return roomLive{}, false
	case <-timer.C:
		return roomLive{}, false
	}
	select {
	case live := <-reply:
		return live, true
	case <-r.closed:
		return roomLive{}, false
	case <-timer.C:
		return roomLive{}, false
	}
}

func (r *Room) markClosed() {
	r.shutOnce.Do(func() { close(r.closed) })
}

func (r *Room) isClosed() bool {
	select {
	case <-r.closed:
		return true
	default:
		return false
	}
}

func (r *Room) shutdown() {
	r.markClosed()
	if r.onEmpty != nil {
		r.onEmpty()
	}
}

func (r *Room) Run() {
	// Auto-close the room if it sits idle (no events) for a while.
	const idleTTL = 2 * time.Hour
	idle := time.NewTimer(idleTTL)
	defer idle.Stop()
	resetIdle := func() {
		if !idle.Stop() {
			select {
			case <-idle.C:
			default:
			}
		}
		idle.Reset(idleTTL)
	}

	for {
		resetIdle()
		select {
		case c := <-r.register:
			r.attach(c)

		case c := <-r.unregister:
			if r.detach(c) {
				r.shutdown()
				return
			}

		case e := <-r.inbound:
			r.handle(e)
			if r.closing {
				r.shutdown()
				return
			}

		case <-r.recheck:
			before := r.phase
			r.maybeFinalize()
			if r.phase != before {
				r.broadcast()
			}

		case d := <-r.drop:
			if r.graceGen[d.id] != d.gen || r.conns[d.id] != nil {
				continue
			}
			if _, ok := r.players[d.id]; !ok {
				continue
			}
			r.forgetPlayer(d.id)
			if len(r.clients) == 0 && len(r.players) == 0 {
				r.shutdown()
				return
			}
			r.broadcast()

		case reply := <-r.stats:
			reply <- roomLive{
				Code:        r.code,
				Phase:       r.phase,
				Players:     len(r.players),
				Connected:   len(r.conns),
				Host:        r.hostID != "",
				HostPremium: r.hostPremium,
			}

		case <-idle.C:
			// Safety net: if a room somehow lingers, close it out.
			r.shutdown()
			return
		}
	}
}

// attach binds a socket to its player id. A reconnect with the same id replaces
// the old socket and cancels the pending removal, so the host and seat stay put.
func (r *Room) attach(c *Client) {
	if prev := r.conns[c.id]; prev != nil && prev != c {
		prev.replaced = true
		delete(r.clients, prev)
		prev.closeSend()
	}
	r.clients[c] = true
	r.conns[c.id] = c
	r.graceGen[c.id]++ // invalidate a grace timer from the previous socket
	r.ensureHost(c)
	c.sendJSON(map[string]any{"type": "hello", "you": c.id, "hostId": r.hostID})
	r.broadcast()
}

// detach drops a socket. The player keeps their seat, score, and host role.
// Returns true when the room itself should close.
func (r *Room) detach(c *Client) bool {
	delete(r.clients, c)
	c.closeSend()
	if c.replaced || r.conns[c.id] != c {
		return len(r.clients) == 0 && len(r.players) == 0
	}
	delete(r.conns, c.id)
	if _, ok := r.players[c.id]; !ok && r.hostID == c.id {
		r.hostID = ""
		r.ensureHost(nil)
	}
	if len(r.clients) == 0 && len(r.players) == 0 {
		return true
	}
	if r.phase == "ranking" {
		// If this was the last guesser still owed, don't leave the table waiting
		// forever, but give a blip (locked phone) a moment to come back first.
		id := c.id
		time.AfterFunc(finalizeGrace, func() {
			select {
			case r.recheck <- id:
			case <-r.closed:
			}
		})
	}
	r.broadcast()
	return false
}

// ensureHost keeps the current host while that player still exists, including
// while their socket is down. A connected-but-not-yet-joined socket also holds
// the role so a second phone can't steal it before "join" lands.
func (r *Room) ensureHost(prefer *Client) {
	if r.hostID != "" {
		if _, ok := r.players[r.hostID]; ok {
			return
		}
		if r.conns[r.hostID] != nil {
			return
		}
	}
	if prefer != nil {
		r.hostID = prefer.id
		return
	}
	for _, id := range r.turnOrder {
		if _, ok := r.players[id]; ok && r.conns[id] != nil {
			r.hostID = id
			return
		}
	}
	ids := make([]string, 0, len(r.clients))
	for c := range r.clients {
		ids = append(ids, c.id)
	}
	sort.Strings(ids)
	if len(ids) > 0 {
		r.hostID = ids[0]
		return
	}
	for _, id := range r.turnOrder {
		if _, ok := r.players[id]; ok {
			r.hostID = id
			return
		}
	}
	ids = ids[:0]
	for id := range r.players {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	if len(ids) > 0 {
		r.hostID = ids[0]
		return
	}
	r.hostID = ""
}

func (r *Room) trimDecks() {
	for i := range r.decks {
		limit := deckCardCap(r.hostPremium, r.decks[i].PresetID, r.decks[i].ID)
		if len(r.decks[i].Cards) > limit {
			r.decks[i].Cards = r.decks[i].Cards[:limit]
		}
	}
}

func (r *Room) handle(e envelope) {
	isHost := e.client.id == r.hostID
	switch e.msg.Type {

	case "identify":
		if !isHost || accounts == nil || strings.TrimSpace(e.msg.Token) == "" {
			return
		}
		user, err := accounts.userByToken(strings.TrimSpace(e.msg.Token))
		if err != nil {
			return
		}
		r.hostPremium = refreshPremium(user)
		r.maxPlayers = playerLimit(r.hostPremium)
		r.trimDecks()

	case "join":
		name := sanitizeName(e.msg.Name)
		if p, ok := r.players[e.client.id]; ok {
			if name != "" {
				p.Name = name
			}
		} else {
			if r.maxPlayers > 0 && len(r.players) >= r.maxPlayers {
				e.client.sendJSON(map[string]any{"type": "full", "limit": r.maxPlayers})
				return
			}
			if name == "" {
				name = "Player"
			}
			r.players[e.client.id] = &Player{ID: e.client.id, Name: name}
		}
		if p := r.players[e.client.id]; p != nil {
			r.knownNames[p.ID] = p.Name
		}
		r.rememberTurn(e.client.id)

	case "leave":
		id := e.client.id
		if r.conns[id] == e.client {
			delete(r.conns, id)
		}
		delete(r.clients, e.client)
		e.client.replaced = true
		e.client.closeSend()
		r.forgetPlayer(id)
		if len(r.clients) == 0 && len(r.players) == 0 {
			r.closing = true
			return
		}

	case "setDecks": // host only — update the shared deck library
		if !isHost || len(e.msg.Decks) > 40 {
			return
		}
		decks := make([]Deck, 0, len(e.msg.Decks))
		for _, d := range e.msg.Decks {
			if !r.hostPremium && deckIsPremium(d) {
				continue
			}
			d.PresetID = clipRunes(strings.TrimSpace(d.PresetID), 40)
			if limit := deckCardCap(r.hostPremium, d.PresetID, d.ID); len(d.Cards) > limit {
				d.Cards = d.Cards[:limit]
			}
			d.Name = clipRunes(strings.TrimSpace(d.Name), 40)
			d.Icon = clipRunes(strings.TrimSpace(d.Icon), 8)
			d.Prompt = clipRunes(strings.TrimSpace(d.Prompt), 160)
			decks = append(decks, d)
		}
		r.decks = decks
		r.activeDeckID = e.msg.DeckID

	case "setMode": // host only, and only in the lobby
		if !isHost || r.phase != "lobby" {
			return
		}
		if e.msg.Mode == "personal" {
			r.mode = "personal"
		} else {
			r.mode = "classic"
		}

	case "startRound": // chooser only, and only while they are choosing a deck
		if r.phase != "prompt" || e.client.id != r.chooserID() {
			return
		}
		prompt := strings.TrimSpace(e.msg.Prompt)
		cards, ok := sanitizeCards(e.msg.Cards)
		if prompt == "" || !ok {
			return
		}
		r.prompt = clipRunes(prompt, 200)
		r.cards = cards
		r.rememberRoundDeck(e.msg.DeckID)
		r.lockedIn = make(map[string][]string)
		r.result = nil
		r.callouts = nil
		r.phase = "ranking"

	case "lockIn":
		if _, ok := r.players[e.client.id]; !ok || r.phase != "ranking" {
			return
		}
		if !sameCardOrder(e.msg.Order, r.cards) {
			return
		}
		r.lockedIn[e.client.id] = e.msg.Order
		r.maybeFinalize()

	case "nextRound": // host only — advance to the next round and rotate ranker
		if !isHost {
			return
		}
		if r.phase != "lobby" && r.phase != "reveal" && r.phase != "gameOver" {
			return
		}
		r.advanceRound()

	case "sync": // heartbeat from a client: answer with the state, to them alone
		if !r.clients[e.client] {
			return
		}
		if data := r.snapshot(); data != nil {
			select {
			case e.client.send <- data:
			default:
			}
		}
		return

	case "callOut": // challenge one pick during the reveal
		if r.players[e.client.id] == nil || r.phase != "reveal" {
			return
		}
		owner := r.rankerID
		if r.personal() {
			owner = strings.TrimSpace(e.msg.Owner)
			if owner == "" || owner == e.client.id || r.players[owner] == nil {
				return
			}
			order := r.lockedIn[owner]
			found := false
			for _, id := range order {
				if id == e.msg.CardID {
					found = true
					break
				}
			}
			if !found {
				return
			}
		} else if e.client.id == r.rankerID {
			return
		}
		if !r.hasCard(e.msg.CardID) || len(r.callouts) >= maxCallouts {
			return
		}
		for _, c := range r.callouts {
			sameOwner := c.Owner == owner || (!r.personal() && c.Owner == "")
			if c.By == e.client.id && c.CardID == e.msg.CardID && sameOwner {
				return
			}
		}
		r.calloutSeq++
		r.callouts = append(r.callouts, Callout{
			ID:     "co" + strconv.Itoa(r.calloutSeq),
			CardID: e.msg.CardID,
			By:     e.client.id,
			Owner:  owner,
		})

	case "resolveCallout": // the ranking owner (or the host) marks an explanation as given
		for i := range r.callouts {
			if r.callouts[i].ID != e.msg.CallID {
				continue
			}
			owner := r.callouts[i].Owner
			if owner == "" {
				owner = r.rankerID
			}
			if e.client.id != owner && !isHost {
				return
			}
			r.callouts[i].Done = true
		}
	case "skipRound": // host only — the chooser is away and the table is stuck
		chooser := r.chooserID()
		if !isHost || (r.phase != "prompt" && r.phase != "ranking") || r.conns[chooser] != nil {
			return
		}
		r.advanceRound()

	case "claimHost": // any seated player, but only while the host is away
		if _, ok := r.players[e.client.id]; !ok || isHost || r.conns[r.hostID] != nil {
			return
		}
		r.hostID = e.client.id

	case "endGame":
		if !isHost || r.phase == "lobby" {
			return
		}
		r.phase = "gameOver"
	}
	r.broadcast()
}

// forgetPlayer removes a seat for good (explicit leave, or grace expired).
// The caller must already have cleared conns for this id when the socket is gone.
func (r *Room) forgetPlayer(id string) {
	r.graceGen[id]++
	wasRanker := !r.personal() && id == r.rankerID && r.phase == "ranking"
	answer := append([]string(nil), r.lockedIn[id]...)
	delete(r.players, id)
	if wasRanker && len(answer) > 0 {
		// Keep the secret order so the round can still be scored.
		r.lockedIn[id] = answer
	} else {
		delete(r.lockedIn, id)
	}
	r.ensureHost(nil)
	r.maybeFinalize()
}

func sanitizeName(name string) string {
	name = strings.TrimSpace(name)
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, name)
	return clipRunes(name, 16)
}

// sanitizeCards validates the cards a chooser proposes: 2 to 12 unique ids,
// known types, bounded text, and image sources that are plain http(s) or local paths.
// Classic rounds use 2 to 5 cards; the lobby-people deck may use every seated player.
func sanitizeCards(in []Card) ([]Card, bool) {
	if len(in) < 2 || len(in) > 12 {
		return nil, false
	}
	out := make([]Card, 0, len(in))
	seen := make(map[string]bool, len(in))
	for _, c := range in {
		c.ID = clipRunes(strings.TrimSpace(c.ID), 80)
		if c.ID == "" || seen[c.ID] {
			return nil, false
		}
		seen[c.ID] = true
		if c.Type != "image" {
			c.Type = "emoji"
		}
		c.Emoji = clipRunes(strings.TrimSpace(c.Emoji), 16)
		c.Label = clipRunes(strings.TrimSpace(c.Label), 80)
		c.C1 = clipRunes(c.C1, 32)
		c.C2 = clipRunes(c.C2, 32)
		if c.Src != "" {
			lower := strings.ToLower(c.Src)
			okSrc := strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://") ||
				(strings.HasPrefix(c.Src, "/") && !strings.HasPrefix(c.Src, "//"))
			if !okSrc || len(c.Src) > 600 {
				c.Src = ""
			}
		}
		out = append(out, c)
	}
	return out, true
}

func clipRunes(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

func sameCardOrder(order []string, cards []Card) bool {
	if len(order) != len(cards) || len(order) == 0 {
		return false
	}
	seen := make(map[string]bool, len(order))
	for _, id := range order {
		if id == "" || seen[id] {
			return false
		}
		seen[id] = true
	}
	for _, c := range cards {
		if !seen[c.ID] {
			return false
		}
	}
	return true
}

// hasCard reports whether id is one of this round's cards.
func (r *Room) hasCard(id string) bool {
	for _, c := range r.cards {
		if c.ID == id {
			return true
		}
	}
	return false
}

// rememberTurn appends a player to the chooser cycle the first time they join.
func (r *Room) rememberTurn(id string) {
	if id == "" {
		return
	}
	for _, existing := range r.turnOrder {
		if existing == id {
			return
		}
	}
	r.turnOrder = append(r.turnOrder, id)
}

// nextRanker walks the join order and returns the next seated player after the
// current chooser. A player who is away is skipped. With two or more people
// still seated, the same person is not chosen twice in a row.
func (r *Room) nextRanker() string {
	for id := range r.players {
		r.rememberTurn(id)
	}
	present := make([]string, 0, len(r.players))
	for _, id := range r.turnOrder {
		if _, ok := r.players[id]; ok {
			present = append(present, id)
		}
	}
	if len(present) == 0 {
		return ""
	}
	start := -1
	for i, id := range r.turnOrder {
		if id == r.rankerID {
			start = i
			break
		}
	}
	// First pass only considers people who are online, so the round is never
	// handed to a phone that is away; the second pass accepts anyone seated.
	for _, onlineOnly := range []bool{true, false} {
		for step := 1; step <= len(r.turnOrder); step++ {
			cand := r.turnOrder[(start+step+len(r.turnOrder))%len(r.turnOrder)]
			if _, ok := r.players[cand]; !ok {
				continue
			}
			if onlineOnly && r.conns[cand] == nil {
				continue
			}
			if cand == r.rankerID && len(present) > 1 {
				continue
			}
			return cand
		}
	}
	return present[0]
}

func (r *Room) personal() bool {
	return r.mode == "personal"
}

// chooserID is who sets the prompt this round. Both classic and compare mode
// rotate that role through the join order.
func (r *Room) chooserID() string {
	return r.rankerID
}

// advanceRound moves into the next round's prompt phase. The chooser is the
// next person in the join order, in classic mode and in compare mode.
func (r *Room) advanceRound() {
	next := r.nextRanker()
	if next == "" {
		return
	}
	r.round++
	r.rankerID = next
	r.prompt = ""
	r.cards = nil
	r.roundDeckID = ""
	r.roundDeckName = ""
	r.lockedIn = make(map[string][]string)
	r.result = nil
	r.callouts = nil
	r.phase = "prompt"
}

func matchCount(a, b []string) int {
	n := len(a)
	if len(b) < n {
		n = len(b)
	}
	s := 0
	for i := 0; i < n; i++ {
		if a[i] == b[i] {
			s++
		}
	}
	return s
}

// maybeFinalize scores the round once every present player has locked in.
// Classic: the ranker's locked order is the answer; every guesser earns one
// point per matching position. Personal: every player ranked for themselves,
// and each earns the matching positions they share with every other locked
// order, so closer rankings score higher and the reveal can compare them.
func (r *Room) maybeFinalize() {
	if r.phase != "ranking" || len(r.players) == 0 {
		return
	}
	chooser := r.chooserID()
	for pid := range r.players {
		if _, ok := r.lockedIn[pid]; ok {
			continue
		}
		// Someone who lost their connection does not block the round, and they
		// keep the points they already earned. In classic mode the chooser
		// still has to lock in; in personal mode every connected player does.
		if r.conns[pid] == nil && (r.personal() || pid != chooser) {
			continue
		}
		return
	}

	if r.personal() {
		r.finalizePersonal()
		return
	}

	answer := r.lockedIn[r.rankerID] // may be empty if the ranker left without locking
	n := len(answer)

	roundScore := map[string]int{}
	for pid, p := range r.players {
		if pid == r.rankerID {
			roundScore[pid] = 0
			continue
		}
		order := r.lockedIn[pid]
		s := 0
		for i := 0; i < n && i < len(order); i++ {
			if order[i] == answer[i] {
				s++
			}
		}
		roundScore[pid] = s
		p.Score += s
		if n > 0 && s == n {
			p.Perfects++
		}
		if n > 0 && len(order) > 0 {
			r.recordBond(pid, r.rankerID, s, n)
			r.recordDeckBond(pid, r.rankerID, s, n)
		}
	}

	r.result = &Result{Answer: answer, RoundScore: roundScore}
	r.callouts = nil
	r.phase = "reveal"
}

func (r *Room) finalizePersonal() {
	roundScore := map[string]int{}
	ids := make([]string, 0, len(r.players))
	for pid := range r.players {
		ids = append(ids, pid)
		roundScore[pid] = 0
	}
	for i, a := range ids {
		orderA := r.lockedIn[a]
		if len(orderA) == 0 {
			continue
		}
		for _, b := range ids[i+1:] {
			orderB := r.lockedIn[b]
			if len(orderB) == 0 {
				continue
			}
			s := matchCount(orderA, orderB)
			roundScore[a] += s
			roundScore[b] += s
			spots := len(orderA)
			if len(orderB) < spots {
				spots = len(orderB)
			}
			r.recordBond(a, b, s, spots)
			r.recordBond(b, a, s, spots)
			r.recordDeckBond(a, b, s, spots)
			r.recordDeckBond(b, a, s, spots)
		}
	}
	for pid, p := range r.players {
		p.Score += roundScore[pid]
	}
	r.result = &Result{Answer: []string{}, RoundScore: roundScore}
	r.callouts = nil
	r.phase = "reveal"
}

func (r *Room) playerName(id string) string {
	if p := r.players[id]; p != nil && p.Name != "" {
		return p.Name
	}
	if name := r.knownNames[id]; name != "" {
		return name
	}
	return "Player"
}

// rememberRoundDeck records which deck this round used, so the final stories
// can say who was in sync on Animals, Food, or another deck.
func (r *Room) rememberRoundDeck(deckID string) {
	deckID = strings.TrimSpace(deckID)
	if name := r.deckName(deckID); name != "" {
		r.roundDeckID = deckID
		r.roundDeckName = name
		return
	}
	if name := r.deckName(r.activeDeckID); name != "" {
		r.roundDeckID = r.activeDeckID
		r.roundDeckName = name
		return
	}
	r.roundDeckID = ""
	r.roundDeckName = ""
}

func (r *Room) deckName(id string) string {
	if id == "" {
		return ""
	}
	for _, deck := range r.decks {
		if deck.ID == id {
			return deck.Name
		}
	}
	return ""
}

// recordBond adds one round of matching spots between two players.
func (r *Room) recordBond(knower, known string, matches, spots int) {
	r.addBond(r.bonds, knower+"\x00"+known, knower, known, matches, spots, "", "")
}

func (r *Room) recordDeckBond(knower, known string, matches, spots int) {
	if r.roundDeckName == "" {
		return
	}
	key := knower + "\x00" + known + "\x00" + r.roundDeckID
	r.addBond(r.deckBonds, key, knower, known, matches, spots, r.roundDeckID, r.roundDeckName)
}

func (r *Room) addBond(store map[string]*Bond, key, knower, known string, matches, spots int, deckID, deckName string) {
	if knower == "" || known == "" || knower == known || spots <= 0 {
		return
	}
	bond := store[key]
	if bond == nil {
		bond = &Bond{Knower: knower, Known: known, DeckID: deckID, DeckName: deckName}
		store[key] = bond
	}
	bond.KnowerName = r.playerName(knower)
	bond.KnownName = r.playerName(known)
	bond.Matches += matches
	bond.Spots += spots
	bond.Rounds++
}

func (r *Room) bondList() []Bond {
	return bondValues(r.bonds, r.playerName)
}

func (r *Room) deckBondList() []Bond {
	return bondValues(r.deckBonds, r.playerName)
}

func bondValues(store map[string]*Bond, nameOf func(string) string) []Bond {
	out := make([]Bond, 0, len(store))
	for _, bond := range store {
		cp := *bond
		cp.KnowerName = nameOf(bond.Knower)
		cp.KnownName = nameOf(bond.Known)
		out = append(out, cp)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].DeckID != out[j].DeckID {
			return out[i].DeckID < out[j].DeckID
		}
		if out[i].Knower != out[j].Knower {
			return out[i].Knower < out[j].Knower
		}
		return out[i].Known < out[j].Known
	})
	return out
}

// snapshot encodes the full public game state.
func (r *Room) snapshot() []byte {
	players := make([]Player, 0, len(r.players))
	for _, p := range r.players {
		cp := *p
		cp.Host = cp.ID == r.hostID
		cp.Connected = r.conns[cp.ID] != nil
		players = append(players, cp)
	}
	// stable order so the UI doesn't jump around
	sort.Slice(players, func(i, j int) bool { return players[i].ID < players[j].ID })

	// While guessing is open, only who has locked in is public; the orders
	// themselves (above all the chooser's secret answer) stay on the server.
	locked := r.lockedIn
	if r.phase == "ranking" {
		locked = make(map[string][]string, len(r.lockedIn))
		for id := range r.lockedIn {
			locked[id] = []string{}
		}
	}

	callouts := r.callouts
	if callouts == nil {
		callouts = []Callout{}
	}

	mode := r.mode
	if mode != "personal" {
		mode = "classic"
	}
	state := GameState{
		Phase: r.phase, HostID: r.hostID, RankerID: r.chooserID(), Round: r.round,
		Prompt: r.prompt, Players: players, Cards: r.cards,
		Decks: r.decks, ActiveDeckID: r.activeDeckID,
		LockedIn: locked, Result: r.result, Callouts: callouts, Bonds: r.bondList(), DeckBonds: r.deckBondList(), Mode: mode,
		MaxPlayers: r.maxPlayers, Premium: r.hostPremium,
	}
	data, err := json.Marshal(map[string]any{"type": "state", "state": state})
	if err != nil {
		return nil
	}
	return data
}

// broadcast sends the current state to every client.
func (r *Room) broadcast() {
	data := r.snapshot()
	if data == nil {
		return
	}
	for c := range r.clients {
		select {
		case c.send <- data:
		default:
			// Slow socket: drop the connection, keep the seat. readPump will
			// unregister and start the normal disconnect grace.
			delete(r.clients, c)
			c.closeSend()
		}
	}
}
