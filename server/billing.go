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
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	if accounts.isPremium(user) {
		writeJSON(w, http.StatusOK, map[string]any{"premium": true})
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	origin := checkoutOrigin(r)
	form := url.Values{}
	form.Set("mode", "payment")
	form.Set("managed_payments[enabled]", "false")
	form.Set("success_url", origin+"/?premium_session={CHECKOUT_SESSION_ID}")
	form.Set("cancel_url", origin+"/")
	form.Set("client_reference_id", user.ID)
	form.Set("customer_email", user.Email)
	form.Set("line_items[0][quantity]", "1")
	form.Set("line_items[0][price_data][currency]", "chf")
	form.Set("line_items[0][price_data][unit_amount]", "490")
	form.Set("line_items[0][price_data][product_data][name]", "Sympathie Premium test")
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
	paid, _ := session["payment_status"].(string)
	if ref != user.ID || paid != "paid" {
		writeJSON(w, http.StatusPaymentRequired, map[string]string{"error": "not_paid"})
		return
	}
	if err := accounts.setPremium(user.ID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"premium": true})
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
