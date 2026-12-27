package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const ownerSessionTTL = 12 * time.Hour

var (
	ownerLimit    = newIPLimiter()
	ownerSessions = newOwnerSessionStore()
)

type ownerSessionStore struct {
	mu    sync.Mutex
	items map[string]int64
}

func newOwnerSessionStore() *ownerSessionStore {
	return &ownerSessionStore{items: map[string]int64{}}
}

func (s *ownerSessionStore) put(token string, expires int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().Unix()
	for key, exp := range s.items {
		if exp <= now {
			delete(s.items, key)
		}
	}
	s.items[token] = expires
}

func (s *ownerSessionStore) valid(token string) bool {
	if token == "" {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	exp, ok := s.items[token]
	if !ok {
		return false
	}
	if time.Now().Unix() > exp {
		delete(s.items, token)
		return false
	}
	return true
}

func (s *ownerSessionStore) drop(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.items, token)
}

func ownerSecret() string {
	return strings.TrimSpace(os.Getenv("OWNER_DASHBOARD_SECRET"))
}

func ownerSecretOK(want, got string) bool {
	wantSum := sha256.Sum256([]byte(want))
	gotSum := sha256.Sum256([]byte(got))
	return subtle.ConstantTimeCompare(wantSum[:], gotSum[:]) == 1
}

func ownerNoStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
}

func handleOwnerLogin(w http.ResponseWriter, r *http.Request) {
	ownerNoStore(w)
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !ownerLimit.allow(clientIP(r), 12, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	want := ownerSecret()
	if want == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "dashboard_closed"})
		return
	}
	var body struct {
		Secret string `json:"secret"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body) != nil || !ownerSecretOK(want, strings.TrimSpace(body.Secret)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	token, err := randomOwnerToken()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	ownerSessions.put(token, time.Now().Add(ownerSessionTTL).Unix())
	writeJSON(w, http.StatusOK, map[string]any{"token": token})
}

func handleOwnerData(w http.ResponseWriter, r *http.Request) {
	ownerNoStore(w)
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if ownerSecret() == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "dashboard_closed"})
		return
	}
	if !ownerSessions.valid(bearerToken(r)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	if accounts == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	users, userCount, proCount, err := accounts.ownerUsers()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	reviews, reviewCount, average, err := accounts.ownerReviews()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	promos, err := accounts.ownerPromos()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"userCount":    userCount,
		"proCount":     proCount,
		"reviewCount":  reviewCount,
		"averageStars": average,
		"users":        users,
		"reviews":      reviews,
		"promos":       promos,
		"generatedAt":  time.Now().Unix(),
	})
}

func handleOwnerLogout(w http.ResponseWriter, r *http.Request) {
	ownerNoStore(w)
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	ownerSessions.drop(bearerToken(r))
	writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
}

func randomOwnerToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
