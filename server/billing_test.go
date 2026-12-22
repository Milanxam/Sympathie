package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func signStripe(secret string, payload []byte, at time.Time) string {
	timestamp := strconv.FormatInt(at.Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(timestamp + "."))
	_, _ = mac.Write(payload)
	return "t=" + timestamp + ",v1=" + hex.EncodeToString(mac.Sum(nil))
}

func TestStripeSignatureRejectsTamperingAndOldEvents(t *testing.T) {
	secret := "whsec_test"
	payload := []byte(`{"type":"checkout.session.completed"}`)
	now := time.Now()
	header := signStripe(secret, payload, now)
	if !validStripeSignature(secret, header, payload, now) {
		t.Fatal("expected a fresh signature to pass")
	}
	if validStripeSignature(secret, header, []byte(`{"type":"other"}`), now) {
		t.Fatal("tampered payload passed")
	}
	if validStripeSignature("whsec_other", header, payload, now) {
		t.Fatal("wrong secret passed")
	}
	old := signStripe(secret, payload, now.Add(-10*time.Minute))
	if validStripeSignature(secret, old, payload, now) {
		t.Fatal("old signature passed")
	}
}

func TestWebhookRejectsBadSignature(t *testing.T) {
	t.Setenv("STRIPE_WEBHOOK_SECRET", "whsec_test")
	req := httptest.NewRequest(http.MethodPost, "/billing/webhook", strings.NewReader(`{"type":"ping"}`))
	req.Header.Set("Stripe-Signature", "t=1,v1=00")
	rec := httptest.NewRecorder()
	handleBillingWebhook(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d", rec.Code)
	}
}

func TestDeleteKeepsAccountWhenSubscriptionCannotBeCanceled(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	prev := accounts
	accounts = st
	t.Cleanup(func() { accounts = prev })
	t.Setenv("STRIPE_SECRET_KEY", "")

	user, err := st.ensureUser("paid@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.saveSubscription(user.ID, "cus_test12", "sub_test12"); err != nil {
		t.Fatal(err)
	}
	token, err := st.createSession(user.ID)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/auth/delete", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	handleAuthDelete(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	if _, err := st.userByID(user.ID); err != nil {
		t.Fatal("account was deleted before the subscription could be canceled")
	}
}

func TestNewLoginCodeKeepsFailedAttempts(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	code, err := st.saveLoginCode("lock@example.com")
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 5; i++ {
		if st.verifyLoginCode("lock@example.com", "000000") {
			t.Fatal("wrong code accepted")
		}
	}
	if !st.loginCodeLocked("lock@example.com") {
		t.Fatal("expected the email to be locked")
	}
	if _, err := st.saveLoginCode("lock@example.com"); err != nil {
		t.Fatal(err)
	}
	if st.verifyLoginCode("lock@example.com", code) {
		t.Fatal("old code should be replaced")
	}
	if !st.loginCodeLocked("lock@example.com") {
		t.Fatal("requesting a new code cleared the failed attempts")
	}
}

func TestCheckoutOriginUsesPublicSiteForNativeShell(t *testing.T) {
	t.Setenv("RENDER", "true")
	t.Setenv("ALLOWED_ORIGINS", "https://sympathie.vercel.app")
	t.Setenv("PUBLIC_ORIGIN", "https://sympathie.vercel.app")
	req := httptest.NewRequest(http.MethodPost, "/billing/checkout", nil)
	req.Header.Set("Origin", "capacitor://localhost")
	if got := checkoutOrigin(req); got != "https://sympathie.vercel.app" {
		t.Fatalf("origin %q", got)
	}
}
