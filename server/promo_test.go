package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func openPromoStore(t *testing.T) *Store {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	prev := accounts
	accounts = st
	t.Cleanup(func() { accounts = prev })
	return st
}

func signedIn(t *testing.T, st *Store, email string) (account, string) {
	t.Helper()
	user, err := st.ensureUser(email)
	if err != nil {
		t.Fatal(err)
	}
	token, err := st.createSession(user.ID)
	if err != nil {
		t.Fatal(err)
	}
	return user, token
}

func postJSON(handler http.HandlerFunc, token, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	handler(rec, req)
	return rec
}

func TestDiscountedAmountTakesPercentOffListPrice(t *testing.T) {
	month, ok := discountedAmount(pikoProMonthAmount, 50)
	if !ok || month != "149" {
		t.Fatalf("month %q ok=%v", month, ok)
	}
	year, ok := discountedAmount(pikoProYearAmount, 50)
	if !ok || year != "1245" {
		t.Fatalf("year %q ok=%v", year, ok)
	}
	form := checkoutSessionFormAmount(account{ID: "user_1", Email: "a@example.com"}, "", "https://playpiko.app", "month", month)
	if form.Get("line_items[0][price_data][unit_amount]") != "149" {
		t.Fatalf("checkout amount %q", form.Get("line_items[0][price_data][unit_amount]"))
	}
	if form.Get("automatic_tax[enabled]") != "false" {
		t.Fatal("percent checkout should keep VAT off")
	}
}

func TestParsePromoListReadsOwnerCodes(t *testing.T) {
	defs := parsePromoList("OwnerLife:lifetime:3,OwnerOff:percent:50:10")
	if len(defs) != 2 {
		t.Fatalf("defs %d", len(defs))
	}
	if defs[0].Kind != promoKindLifetime || defs[0].MaxUses != 3 {
		t.Fatalf("lifetime %+v", defs[0])
	}
	if defs[1].Kind != promoKindPercent || defs[1].Percent != 50 || defs[1].MaxUses != 10 {
		t.Fatalf("percent %+v", defs[1])
	}
	if defs[0].Hash != promoHash("OWNERLIFE") {
		t.Fatal("codes should match without regard to case")
	}
}

func TestTestPromoCodesStayOffOnRender(t *testing.T) {
	t.Setenv("RENDER", "true")
	t.Setenv("PIKO_PROMO_CODES", "")
	if _, err := lookupPromo(testLifetimeCode); err != errPromoInvalid {
		t.Fatalf("render accepted a local test code: %v", err)
	}
	if _, err := lookupPromo(testPercentCode); err != errPromoInvalid {
		t.Fatalf("render accepted a local percent test code: %v", err)
	}
}

func TestLocalPercentTestCodeIsFiftyOff(t *testing.T) {
	t.Setenv("RENDER", "")
	t.Setenv("PIKO_PROMO_CODES", "")
	def, err := lookupPromo(testPercentCode)
	if err != nil {
		t.Fatal(err)
	}
	if def.Kind != promoKindPercent || def.Percent != 50 {
		t.Fatalf("local percent test code %+v", def)
	}
}

func TestLifetimePromoGrantsProWithoutStripe(t *testing.T) {
	t.Setenv("RENDER", "")
	t.Setenv("STRIPE_SECRET_KEY", "")
	t.Setenv("PIKO_PROMO_CODES", "UNITLIFE:lifetime:2")
	st := openPromoStore(t)
	user, token := signedIn(t, st, "life@example.com")

	rec := postJSON(handleBillingPromo, token, "/billing/promo", `{"code":"unitlife"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var body map[string]any
	if json.Unmarshal(rec.Body.Bytes(), &body) != nil || body["premium"] != true {
		t.Fatalf("body %s", rec.Body.String())
	}
	if !st.hasLifetime(user) || !st.isPremium(user) {
		t.Fatal("lifetime redeem should mark the account Pro")
	}
	customer, subscription := st.billingIDs(user)
	if customer != "" || subscription != "" {
		t.Fatalf("lifetime redeem created Stripe ids %q %q", customer, subscription)
	}
	if !refreshPremium(user) {
		t.Fatal("refresh dropped lifetime Pro")
	}

	me := httptest.NewRequest(http.MethodGet, "/auth/me", nil)
	me.Header.Set("Authorization", "Bearer "+token)
	meRec := httptest.NewRecorder()
	handleAuthMe(meRec, me)
	if meRec.Code != http.StatusOK || !strings.Contains(meRec.Body.String(), `"premium":true`) {
		t.Fatalf("me %d %s", meRec.Code, meRec.Body.String())
	}
	if !strings.Contains(meRec.Body.String(), `"canManage":false`) {
		t.Fatalf("lifetime account should not offer subscription management: %s", meRec.Body.String())
	}

	checkout := postJSON(handleBillingCheckout, token, "/billing/checkout", `{"interval":"month"}`)
	if checkout.Code != http.StatusOK || !strings.Contains(checkout.Body.String(), `"premium":true`) {
		t.Fatalf("checkout after lifetime %d %s", checkout.Code, checkout.Body.String())
	}
}

func TestLifetimeCheckoutDoesNotNeedStripe(t *testing.T) {
	t.Setenv("STRIPE_SECRET_KEY", "")
	t.Setenv("PIKO_PROMO_CODES", "CHECKLIFE:lifetime:1")
	st := openPromoStore(t)
	user, token := signedIn(t, st, "checkout-life@example.com")
	rec := postJSON(handleBillingCheckout, token, "/billing/checkout", `{"interval":"year","code":"CHECKLIFE"}`)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"premium":true`) {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	if !st.hasLifetime(user) {
		t.Fatal("checkout lifetime code did not grant Pro")
	}
}

func TestInvalidAndUsedPromoCodes(t *testing.T) {
	t.Setenv("PIKO_PROMO_CODES", "ONCEONLY:lifetime:1")
	st := openPromoStore(t)
	_, token := signedIn(t, st, "first@example.com")
	_, other := signedIn(t, st, "second@example.com")

	bad := postJSON(handleBillingPromo, token, "/billing/promo", `{"code":"NOPE"}`)
	if bad.Code != http.StatusBadRequest || !strings.Contains(bad.Body.String(), "promo_invalid") {
		t.Fatalf("invalid %d %s", bad.Code, bad.Body.String())
	}

	ok := postJSON(handleBillingPromo, token, "/billing/promo", `{"code":"ONCEONLY"}`)
	if ok.Code != http.StatusOK {
		t.Fatalf("first redeem %d %s", ok.Code, ok.Body.String())
	}
	used := postJSON(handleBillingPromo, other, "/billing/promo", `{"code":"ONCEONLY"}`)
	if used.Code != http.StatusConflict || !strings.Contains(used.Body.String(), "promo_used") {
		t.Fatalf("used-up %d %s", used.Code, used.Body.String())
	}
}

func TestPercentPromoPreviewDoesNotGrantPro(t *testing.T) {
	t.Setenv("STRIPE_SECRET_KEY", "")
	t.Setenv("PIKO_PROMO_CODES", "TESTHALF:percent:50:5")
	st := openPromoStore(t)
	user, token := signedIn(t, st, "percent@example.com")

	rec := postJSON(handleBillingPromo, token, "/billing/promo", `{"code":"TESTHALF"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	var body map[string]any
	if json.Unmarshal(rec.Body.Bytes(), &body) != nil {
		t.Fatal(rec.Body.String())
	}
	if body["kind"] != "percent" || body["percent"] != float64(50) || body["monthAmount"] != "149" || body["yearAmount"] != "1245" {
		t.Fatalf("preview %v", body)
	}
	if st.isPremium(user) {
		t.Fatal("percent preview granted Pro")
	}

	checkout := postJSON(handleBillingCheckout, token, "/billing/checkout", `{"interval":"month","code":"TESTHALF"}`)
	if checkout.Code != http.StatusServiceUnavailable || !strings.Contains(checkout.Body.String(), "billing_unconfigured") {
		t.Fatalf("percent checkout without Stripe %d %s", checkout.Code, checkout.Body.String())
	}
	n, err := st.promoUseCount(promoHash("TESTHALF"))
	if err != nil || n != 0 {
		t.Fatalf("percent preview consumed a use: %d %v", n, err)
	}
}

func TestPercentCheckoutRejectsUnknownCodeBeforeStripe(t *testing.T) {
	t.Setenv("STRIPE_SECRET_KEY", "sk_test_sandbox")
	t.Setenv("PIKO_PROMO_CODES", "")
	st := openPromoStore(t)
	_, token := signedIn(t, st, "badcode@example.com")
	rec := postJSON(handleBillingCheckout, token, "/billing/checkout", `{"interval":"month","code":"NOTAREALCODE"}`)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "promo_invalid") {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
}
