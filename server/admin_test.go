package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAdminStatsRequiresPassword(t *testing.T) {
	t.Setenv("ADMIN_PASSWORD", "dashboard-secret")
	req := httptest.NewRequest(http.MethodPost, "/admin/stats", strings.NewReader(`{"password":"wrong"}`))
	rec := httptest.NewRecorder()
	handleAdminStats(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status %d", rec.Code)
	}
}

func TestAdminStatsCountsAccountsAndRooms(t *testing.T) {
	t.Setenv("ADMIN_PASSWORD", "dashboard-secret")
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	prev := accounts
	accounts = st
	t.Cleanup(func() { accounts = prev })

	user, err := st.ensureUser("dash@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.setPremium(user.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.createSession(user.ID); err != nil {
		t.Fatal(err)
	}

	hub := NewHub()
	prevHub := liveHub
	liveHub = hub
	t.Cleanup(func() { liveHub = prevHub })
	room := hub.GetOrCreate("4242")
	host := &Client{id: "hosthost", send: make(chan []byte, 8)}
	room.register <- host
	room.inbound <- envelope{client: host, msg: Incoming{Type: "join", Name: "Maya"}}
	deadline := time.Now().Add(time.Second)
	for {
		live, ok := room.live()
		if ok && live.Players == 1 && live.Host {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("room did not record the host")
		}
		time.Sleep(10 * time.Millisecond)
	}

	req := httptest.NewRequest(http.MethodPost, "/admin/stats", strings.NewReader(`{"password":"dashboard-secret"}`))
	rec := httptest.NewRecorder()
	handleAdminStats(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var data struct {
		Accounts   int        `json:"accounts"`
		Paying     int        `json:"paying"`
		SignedIn   int        `json:"signedIn"`
		Rooms      int        `json:"rooms"`
		PlayersNow int        `json:"playersNow"`
		Hosts      int        `json:"hosts"`
		Sessions   []roomLive `json:"sessions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	if data.Accounts != 1 || data.Paying != 1 || data.SignedIn != 1 {
		t.Fatalf("account stats %+v", data)
	}
	if data.Rooms != 1 || data.PlayersNow != 1 || data.Hosts != 1 {
		t.Fatalf("room stats %+v", data)
	}
	room.shutdown()
}

func TestAdminHistoryRequiresPasswordAndReturnsSamples(t *testing.T) {
	t.Setenv("ADMIN_PASSWORD", "dashboard-secret")
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	prev := accounts
	accounts = st
	t.Cleanup(func() { accounts = prev })

	denied := httptest.NewRequest(http.MethodPost, "/admin/history", strings.NewReader(`{"password":"wrong","range":"day"}`))
	deniedRec := httptest.NewRecorder()
	handleAdminHistory(deniedRec, denied)
	if deniedRec.Code != http.StatusUnauthorized {
		t.Fatalf("status %d", deniedRec.Code)
	}

	now := time.Now().Unix()
	if err := st.saveStatSample(statSample{At: now - 120, Players: 2, Rooms: 1, Hosts: 1, AverageSize: 2, Accounts: 4, Paying: 1, SignedIn: 1}); err != nil {
		t.Fatal(err)
	}
	if err := st.saveStatSample(statSample{At: now - 60, Players: 4, Rooms: 2, Hosts: 2, AverageSize: 2, Accounts: 4, Paying: 1, SignedIn: 2}); err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest(http.MethodPost, "/admin/history", strings.NewReader(`{"password":"dashboard-secret","range":"day"}`))
	rec := httptest.NewRecorder()
	handleAdminHistory(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var data struct {
		Range  string       `json:"range"`
		Points []statSample `json:"points"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	if data.Range != "day" || len(data.Points) != 2 {
		t.Fatalf("history %+v", data)
	}
	if data.Points[1].Players != 4 || data.Points[1].Conversion != 0.25 {
		t.Fatalf("point %+v", data.Points[1])
	}
}

func TestAdminPageIsPrivateHTML(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	rec := httptest.NewRecorder()
	handleAdminPage(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), "Dashboard password") {
		t.Fatal("dashboard page missing password form")
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("dashboard page can be cached")
	}
}
