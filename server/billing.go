package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Test checkout for the premium prototype. The secret key stays on the server.
// Managed Payments is turned off for this session because the Stripe account
// asks for a product tax code when it is left on.

func handleBillingCheckout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !premiumEnabled {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "premium_off"})
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	if refreshPremium(user) {
		writeJSON(w, http.StatusOK, map[string]any{"premium": true})
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	var body struct {
		Interval string `json:"interval"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 512)).Decode(&body)
	interval := "month"
	amount := "499"
	if body.Interval == "year" {
		interval = "year"
		amount = "4990"
	}
	origin := checkoutOrigin(r)
	form := url.Values{}
	form.Set("mode", "subscription")
	form.Set("managed_payments[enabled]", "false")
	form.Set("success_url", origin+"/?premium_session={CHECKOUT_SESSION_ID}")
	form.Set("cancel_url", origin+"/")
	form.Set("client_reference_id", user.ID)
	if customer, _ := accounts.billingIDs(user); customer != "" {
		form.Set("customer", customer)
	} else {
		form.Set("customer_email", user.Email)
	}
	form.Set("line_items[0][quantity]", "1")
	form.Set("line_items[0][price_data][currency]", "eur")
	form.Set("line_items[0][price_data][unit_amount]", amount)
	form.Set("line_items[0][price_data][recurring][interval]", interval)
	form.Set("line_items[0][price_data][product_data][name]", "Sympathie Premium")
	session, err := stripeForm(secret, http.MethodPost, "https://api.stripe.com/v1/checkout/sessions", form)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "checkout_failed"})
		return
	}
	checkoutURL, _ := session["url"].(string)
	if checkoutURL == "" {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "checkout_failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": checkoutURL})
}

func handleBillingConfirm(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !premiumEnabled {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "premium_off"})
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	var body struct {
		SessionID string `json:"sessionId"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&body) != nil || !validCheckoutID(body.SessionID) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_session"})
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	session, err := stripeForm(secret, http.MethodGet, "https://api.stripe.com/v1/checkout/sessions/"+url.PathEscape(body.SessionID), nil)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "confirm_failed"})
		return
	}
	ref, _ := session["client_reference_id"].(string)
	mode, _ := session["mode"].(string)
	status, _ := session["status"].(string)
	paid, _ := session["payment_status"].(string)
	subscriptionID, _ := session["subscription"].(string)
	customerID, _ := session["customer"].(string)
	if ref != user.ID || mode != "subscription" || status != "complete" || subscriptionID == "" {
		writeJSON(w, http.StatusPaymentRequired, map[string]string{"error": "not_paid"})
		return
	}
	if paid != "paid" && paid != "no_payment_required" {
		writeJSON(w, http.StatusPaymentRequired, map[string]string{"error": "not_paid"})
		return
	}
	if !subscriptionActive(secret, subscriptionID) {
		writeJSON(w, http.StatusPaymentRequired, map[string]string{"error": "not_paid"})
		return
	}
	if err := accounts.saveSubscription(user.ID, customerID, subscriptionID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"premium": true})
}

func handleBillingPortal(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !premiumEnabled {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "premium_off"})
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	customer, _ := accounts.billingIDs(user)
	if customer == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no_subscription"})
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	form := url.Values{}
	form.Set("customer", customer)
	form.Set("return_url", checkoutOrigin(r)+"/")
	session, err := stripeForm(secret, http.MethodPost, "https://api.stripe.com/v1/billing_portal/sessions", form)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "portal_failed"})
		return
	}
	portalURL, _ := session["url"].(string)
	if portalURL == "" {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "portal_failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": portalURL})
}

// refreshPremium asks Stripe whether this account still has an active
// subscription. A one-time Premium flag from the earlier prototype does not
// count. If Stripe cannot be reached, the last saved flag stays as it is.
func refreshPremium(user account) bool {
	if !premiumEnabled {
		return false
	}
	_, subscriptionID := accounts.billingIDs(user)
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if subscriptionID == "" {
		if accounts.isPremium(user) {
			_ = accounts.setPremiumState(user.ID, false)
		}
		return false
	}
	if secret == "" {
		return accounts.isPremium(user)
	}
	active, err := lookupSubscription(secret, subscriptionID)
	if err != nil {
		return accounts.isPremium(user)
	}
	_ = accounts.setPremiumState(user.ID, active)
	return active
}

func subscriptionActive(secret, subscriptionID string) bool {
	active, err := lookupSubscription(secret, subscriptionID)
	return err == nil && active
}

func lookupSubscription(secret, subscriptionID string) (bool, error) {
	if !validStripeID(subscriptionID, "sub_") {
		return false, errCheckout
	}
	sub, err := stripeForm(secret, http.MethodGet, "https://api.stripe.com/v1/subscriptions/"+url.PathEscape(subscriptionID), nil)
	if err != nil {
		return false, err
	}
	status, _ := sub["status"].(string)
	return status == "active" || status == "trialing", nil
}

func validStripeID(id, prefix string) bool {
	if len(id) < 8 || len(id) > 200 || !strings.HasPrefix(id, prefix) {
		return false
	}
	for _, c := range id {
		if (c < 'a' || c > 'z') && (c < 'A' || c > 'Z') && (c < '0' || c > '9') && c != '_' {
			return false
		}
	}
	return true
}

func checkoutOrigin(r *http.Request) string {
	origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
	if origin != "" && originAllowed(origin, allowedOrigins()) {
		return origin
	}
	return "http://localhost:5173"
}

func validCheckoutID(id string) bool {
	if len(id) < 8 || len(id) > 200 {
		return false
	}
	if !strings.HasPrefix(id, "cs_") {
		return false
	}
	for _, c := range id {
		if (c < 'a' || c > 'z') && (c < 'A' || c > 'Z') && (c < '0' || c > '9') && c != '_' {
			return false
		}
	}
	return true
}

func stripeForm(secret, method, endpoint string, form url.Values) (map[string]any, error) {
	var body io.Reader
	if form != nil {
		body = strings.NewReader(form.Encode())
	}
	req, err := http.NewRequest(method, endpoint, body)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(secret, "")
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 300 {
		return nil, errCheckout
	}
	var parsed map[string]any
	if json.Unmarshal(raw, &parsed) != nil {
		return nil, errCheckout
	}
	return parsed, nil
}

var errCheckout = errString("stripe request failed")

type errString string

func (e errString) Error() string { return string(e) }
