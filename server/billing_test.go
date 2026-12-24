package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"net/url"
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

func TestPremiumIsOn(t *testing.T) {
	if !premiumEnabled {
		t.Fatal("premiumEnabled must be true")
	}
}

func TestCheckoutIsNotBlockedWhenPremiumIsOn(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/billing/checkout", strings.NewReader(`{"interval":"month"}`))
	rec := httptest.NewRecorder()
	handleBillingCheckout(rec, req)
	if rec.Code == http.StatusNotFound || strings.Contains(rec.Body.String(), "premium_off") {
		t.Fatalf("checkout still blocked by premium_off: status %d body %s", rec.Code, rec.Body.String())
	}
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "auth") {
		t.Fatalf("body %s", rec.Body.String())
	}
}

func TestCheckoutWithTestStripeKeyIsNotBlockedByPremiumOff(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	prev := accounts
	accounts = st
	t.Cleanup(func() { accounts = prev })
	t.Setenv("STRIPE_SECRET_KEY", "sk_test_sandbox")

	user, err := st.ensureUser("sandbox@example.com")
	if err != nil {
		t.Fatal(err)
	}
	token, err := st.createSession(user.ID)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/billing/checkout", strings.NewReader(`{"interval":"month"}`))
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	handleBillingCheckout(rec, req)
	if rec.Code == http.StatusNotFound || strings.Contains(rec.Body.String(), "premium_off") {
		t.Fatalf("checkout still blocked by premium_off: status %d body %s", rec.Code, rec.Body.String())
	}
	if rec.Code == http.StatusUnauthorized {
		t.Fatalf("signed-in checkout was rejected: %s", rec.Body.String())
	}
	if rec.Code == http.StatusServiceUnavailable && strings.Contains(rec.Body.String(), "billing_unconfigured") {
		t.Fatal("test Stripe key was ignored")
	}
}

func TestCheckoutSessionFormKeepsPikoProPricesWithoutVAT(t *testing.T) {
	user := account{ID: "user_1", Email: "player@example.com"}
	month := checkoutSessionForm(user, "", "https://playpiko.app", "month")
	assertCheckoutNoVATForm(t, month, "299", "month")
	if month.Get("customer_email") != user.Email {
		t.Fatalf("customer_email %q", month.Get("customer_email"))
	}
	if month.Get("customer") != "" {
		t.Fatal("new customer checkout should not send a saved customer")
	}

	year := checkoutSessionForm(user, "cus_existing1", "https://playpiko.app", "year")
	assertCheckoutNoVATForm(t, year, "2490", "year")
	if year.Get("customer") != "cus_existing1" {
		t.Fatalf("customer %q", year.Get("customer"))
	}
	if year.Get("customer_email") != "" {
		t.Fatal("existing customer checkout should not also send customer_email")
	}
}

func assertCheckoutNoVATForm(t *testing.T, form url.Values, amount, interval string) {
	t.Helper()
	want := map[string]string{
		"mode":                                           "subscription",
		"managed_payments[enabled]":                      "false",
		"automatic_tax[enabled]":                         "false",
		"line_items[0][quantity]":                        "1",
		"line_items[0][price_data][currency]":            "eur",
		"line_items[0][price_data][unit_amount]":         amount,
		"line_items[0][price_data][recurring][interval]": interval,
		"line_items[0][price_data][product_data][name]":  "Piko Pro",
	}
	for key, value := range want {
		if got := form.Get(key); got != value {
			t.Fatalf("%s = %q, want %q", key, got, value)
		}
	}
	for _, key := range []string{
		"billing_address_collection",
		"customer_update[address]",
		"line_items[0][price]",
		"line_items[0][price_data][tax_behavior]",
		"line_items[0][price_data][product_data][tax_code]",
		"line_items[0][tax_rates][0]",
	} {
		if form.Get(key) != "" {
			t.Fatalf("checkout should skip VAT collection, %s = %q", key, form.Get(key))
		}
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
