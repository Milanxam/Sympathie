package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func withOwnerStore(t *testing.T) *Store {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "owner.db"))
	if err != nil {
		t.Fatal(err)
	}
	prev := accounts
	prevLimit := ownerLimit
	accounts = st
	ownerLimit = newIPLimiter()
	ownerSessions = newOwnerSessionStore()
	t.Cleanup(func() {
		accounts = prev
		ownerLimit = prevLimit
		ownerSessions = newOwnerSessionStore()
		st.Close()
	})
	return st
}

func ownerLogin(t *testing.T, secret string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/owner/login", strings.NewReader(`{"secret":"`+secret+`"}`))
	rec := httptest.NewRecorder()
	handleOwnerLogin(rec, req)
	return rec
}

func ownerData(t *testing.T, token string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/owner/data", nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	handleOwnerData(rec, req)
	return rec
}

func TestOwnerDashboardStaysClosedWithoutSecret(t *testing.T) {
	t.Setenv("OWNER_DASHBOARD_SECRET", "")
	withOwnerStore(t)
	rec := ownerLogin(t, "anything")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("login status %d", rec.Code)
	}
	data := ownerData(t, "token")
	if data.Code != http.StatusServiceUnavailable {
		t.Fatalf("data status %d", data.Code)
	}
}

func TestOwnerDashboardRejectsWrongSecretAndMissingToken(t *testing.T) {
	t.Setenv("OWNER_DASHBOARD_SECRET", "owner-test-secret")
	withOwnerStore(t)
	bad := ownerLogin(t, "wrong-secret")
	if bad.Code != http.StatusUnauthorized {
		t.Fatalf("wrong secret status %d", bad.Code)
	}
	missing := ownerData(t, "")
	if missing.Code != http.StatusUnauthorized {
		t.Fatalf("missing token status %d", missing.Code)
	}
}

func TestOwnerDashboardShowsReviewsUsersAndPromosWithoutSecrets(t *testing.T) {
	t.Setenv("OWNER_DASHBOARD_SECRET", "owner-test-secret")
	t.Setenv("PIKO_PROMO_CODES", "DASHLIFE:lifetime:3")
	t.Setenv("RENDER", "true")
	st := withOwnerStore(t)

	free, err := st.ensureUser("free@example.com")
	if err != nil {
		t.Fatal(err)
	}
	pro, err := st.ensureUser("pro@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.grantLifetimePromo(pro.ID, promoHash("DASHLIFE"), "DASHLIFE", 3); err != nil {
		t.Fatal(err)
	}
	if _, err := st.saveRating(`{"stars":5,"note":"Great game","source":"leave"}`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.saveRating(`{"stars":3,"note":"Okay","source":"footer"}`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.saveLoginCode(free.Email); err != nil {
		t.Fatal(err)
	}
	session, err := st.createSession(free.ID)
	if err != nil {
		t.Fatal(err)
	}

	login := ownerLogin(t, "owner-test-secret")
	if login.Code != http.StatusOK {
		t.Fatalf("login %d %s", login.Code, login.Body.String())
	}
	var issued map[string]string
	if err := json.Unmarshal(login.Body.Bytes(), &issued); err != nil || issued["token"] == "" {
		t.Fatalf("login body %s", login.Body.String())
	}

	rec := ownerData(t, issued["token"])
	if rec.Code != http.StatusOK {
		t.Fatalf("data %d %s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, leak := range []string{session, "code_hash", "login_codes", "owner-test-secret", "DASHLIFE:lifetime"} {
		if strings.Contains(body, leak) {
			t.Fatalf("dashboard leaked %q in %s", leak, body)
		}
	}

	var data struct {
		UserCount    int           `json:"userCount"`
		ProCount     int           `json:"proCount"`
		ReviewCount  int           `json:"reviewCount"`
		AverageStars float64       `json:"averageStars"`
		Users        []ownerUser   `json:"users"`
		Reviews      []ownerReview `json:"reviews"`
		Promos       []ownerPromo  `json:"promos"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	if data.UserCount != 2 || data.ProCount != 1 {
		t.Fatalf("counts %+v", data)
	}
	if data.ReviewCount != 2 || data.AverageStars != 4 {
		t.Fatalf("reviews %+v", data)
	}
	if len(data.Users) != 2 {
		t.Fatalf("users %+v", data.Users)
	}
	foundPro := false
	for _, user := range data.Users {
		if user.Email == "pro@example.com" && user.Pro && user.Lifetime && user.CreatedAt > 0 {
			foundPro = true
		}
		if user.Email == "free@example.com" && (user.Pro || user.Lifetime) {
			t.Fatalf("free user marked pro %+v", user)
		}
	}
	if !foundPro {
		t.Fatalf("pro user missing %+v", data.Users)
	}
	if len(data.Reviews) != 2 || data.Reviews[0].Stars == 0 {
		t.Fatalf("review rows %+v", data.Reviews)
	}
	if len(data.Promos) != 1 || data.Promos[0].Code != "DASHLIFE" || data.Promos[0].Uses != 1 {
		t.Fatalf("promos %+v", data.Promos)
	}
	if len(data.Promos[0].Accounts) != 1 || data.Promos[0].Accounts[0].Email != "pro@example.com" {
		t.Fatalf("promo accounts %+v", data.Promos[0].Accounts)
	}
}

func TestOwnerPromoLookupDoesNotNeedStoredCode(t *testing.T) {
	t.Setenv("OWNER_DASHBOARD_SECRET", "owner-test-secret")
	t.Setenv("PIKO_PROMO_CODES", "OLDHASH:lifetime:2")
	st := withOwnerStore(t)
	user, err := st.ensureUser("hash@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.Exec(
		`INSERT INTO promo_redemptions (code_hash, user_id, kind, created_at) VALUES (?, ?, ?, ?)`,
		promoHash("OLDHASH"), user.ID, promoKindLifetime, 1,
	); err != nil {
		t.Fatal(err)
	}
	login := ownerLogin(t, "owner-test-secret")
	var issued map[string]string
	_ = json.Unmarshal(login.Body.Bytes(), &issued)
	rec := ownerData(t, issued["token"])
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"code":"OLDHASH"`) {
		t.Fatalf("hash lookup %d %s", rec.Code, rec.Body.String())
	}
}
