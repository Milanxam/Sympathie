package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Checkout charges Piko Pro with inline prices. The listed euro amounts
// are the full charge. Automatic tax stays off so Checkout does not
// collect VAT. That fits a German Kleinunternehmer, who does not charge VAT.
// Managed Payments stays off so the seller remains the merchant of record.
const (
	pikoProMonthAmount = "299"
	pikoProYearAmount  = "2490"
)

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
	var body struct {
		Interval string `json:"interval"`
		Code     string `json:"code"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 512)).Decode(&body)
	amount, promo, err := applyCheckoutPromo(user, body.Code, body.Interval)
	if err != nil {
		writePromoError(w, err)
		return
	}
	if promo.Kind == promoKindLifetime {
		writeJSON(w, http.StatusOK, map[string]any{"premium": true, "kind": promoKindLifetime})
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	customer, _ := accounts.billingIDs(user)
	form := checkoutSessionFormAmount(user, customer, checkoutOrigin(r), body.Interval, amount)
	session, err := stripeForm(secret, http.MethodPost, "https://api.stripe.com/v1/checkout/sessions", form)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "checkout_failed"})
		return
	}
	checkoutURL, _ := session["url"].(string)
	sessionID, _ := session["id"].(string)
	if checkoutURL == "" {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "checkout_failed"})
		return
	}
	if promo.Kind == promoKindPercent && sessionID != "" {
		_ = accounts.savePromoPending(sessionID, promo.Hash, user.ID)
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": checkoutURL})
}

func checkoutSessionForm(user account, customerID, origin, requestedInterval string) url.Values {
	amount := pikoProMonthAmount
	if requestedInterval == "year" {
		amount = pikoProYearAmount
	}
	return checkoutSessionFormAmount(user, customerID, origin, requestedInterval, amount)
}

func checkoutSessionFormAmount(user account, customerID, origin, requestedInterval, amount string) url.Values {
	interval := "month"
	if requestedInterval == "year" {
		interval = "year"
	}
	if amount == "" {
		amount = pikoProMonthAmount
		if interval == "year" {
			amount = pikoProYearAmount
		}
	}
	form := url.Values{}
	form.Set("mode", "subscription")
	form.Set("managed_payments[enabled]", "false")
	form.Set("automatic_tax[enabled]", "false")
	form.Set("success_url", origin+"/?premium_session={CHECKOUT_SESSION_ID}")
	form.Set("cancel_url", origin+"/")
	form.Set("client_reference_id", user.ID)
	if customerID != "" {
		form.Set("customer", customerID)
	} else {
		form.Set("customer_email", user.Email)
	}
	form.Set("line_items[0][quantity]", "1")
	priceID := strings.TrimSpace(os.Getenv("STRIPE_PRICE_MONTH"))
	listed := pikoProMonthAmount
	if interval == "year" {
		priceID = strings.TrimSpace(os.Getenv("STRIPE_PRICE_YEAR"))
		listed = pikoProYearAmount
	}
	// A dashboard Price is the full listed charge. A promo changes the amount,
	// so that checkout stays on the inline euro price.
	if priceID != "" && amount == listed {
		form.Set("line_items[0][price]", priceID)
	} else {
		form.Set("line_items[0][price_data][currency]", "eur")
		form.Set("line_items[0][price_data][unit_amount]", amount)
		form.Set("line_items[0][price_data][recurring][interval]", interval)
		form.Set("line_items[0][price_data][product_data][name]", "Piko Pro")
	}
	return form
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
	_ = accounts.redeemPendingPromo(body.SessionID, user.ID)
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
	if accounts.hasLifetime(user) {
		if !accounts.isPremium(user) {
			_ = accounts.setPremiumState(user.ID, true)
		}
		return true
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

func publicSiteOrigin() string {
	if origin := strings.TrimRight(strings.TrimSpace(os.Getenv("PUBLIC_ORIGIN")), "/"); origin != "" {
		return origin
	}
	for _, origin := range allowedOrigins() {
		if strings.HasPrefix(origin, "https://") {
			return strings.TrimRight(origin, "/")
		}
	}
	if os.Getenv("RENDER") != "" {
		return "https://sympathie.vercel.app"
	}
	return ""
}

func checkoutOrigin(r *http.Request) string {
	origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
	if origin != "" && originAllowed(origin, allowedOrigins()) {
		if strings.HasPrefix(origin, "https://") || strings.HasPrefix(origin, "http://localhost") || strings.HasPrefix(origin, "http://127.0.0.1") {
			return origin
		}
	}
	if origin := publicSiteOrigin(); origin != "" {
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
	parsed, status, err := stripeCall(secret, method, endpoint, form)
	if err != nil {
		return nil, err
	}
	if status >= 300 {
		return nil, errCheckout
	}
	return parsed, nil
}

func stripeCall(secret, method, endpoint string, form url.Values) (map[string]any, int, error) {
	var body io.Reader
	if form != nil {
		body = strings.NewReader(form.Encode())
	}
	req, err := http.NewRequest(method, endpoint, body)
	if err != nil {
		return nil, 0, err
	}
	req.SetBasicAuth(secret, "")
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, resp.StatusCode, err
	}
	var parsed map[string]any
	if len(raw) > 0 && json.Unmarshal(raw, &parsed) != nil {
		return nil, resp.StatusCode, errCheckout
	}
	return parsed, resp.StatusCode, nil
}

// cancelAccountBilling stops the Stripe subscription before the account row
// is removed. The account stays if Stripe cannot confirm the cancellation.
func cancelAccountBilling(user account) error {
	_, subscriptionID := accounts.billingIDs(user)
	if subscriptionID == "" {
		return nil
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" {
		return errCheckout
	}
	return cancelSubscription(secret, subscriptionID)
}

func cancelSubscription(secret, subscriptionID string) error {
	if !validStripeID(subscriptionID, "sub_") {
		return errCheckout
	}
	endpoint := "https://api.stripe.com/v1/subscriptions/" + url.PathEscape(subscriptionID)
	sub, status, err := stripeCall(secret, http.MethodGet, endpoint, nil)
	if err != nil {
		return err
	}
	if status == http.StatusNotFound {
		return nil
	}
	if status >= 300 {
		return errCheckout
	}
	state, _ := sub["status"].(string)
	if state == "canceled" || state == "incomplete_expired" {
		return nil
	}
	_, status, err = stripeCall(secret, http.MethodDelete, endpoint, nil)
	if err != nil {
		return err
	}
	if status == http.StatusNotFound || status < 300 {
		return nil
	}
	return errCheckout
}

func handleBillingWebhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET"))
	if secret == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing_unconfigured"})
		return
	}
	payload, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	if !validStripeSignature(secret, r.Header.Get("Stripe-Signature"), payload, time.Now()) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_signature"})
		return
	}
	var event struct {
		Type string `json:"type"`
		Data struct {
			Object map[string]any `json:"object"`
		} `json:"data"`
	}
	if json.Unmarshal(payload, &event) != nil || event.Data.Object == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	switch event.Type {
	case "checkout.session.completed":
		if err := applyCheckoutSession(event.Data.Object); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "webhook_failed"})
			return
		}
	case "customer.subscription.updated", "customer.subscription.deleted":
		applySubscriptionEvent(event.Data.Object)
	}
	writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
}

func applyCheckoutSession(session map[string]any) error {
	ref, _ := session["client_reference_id"].(string)
	mode, _ := session["mode"].(string)
	status, _ := session["status"].(string)
	paid, _ := session["payment_status"].(string)
	subscriptionID := stripeObjectID(session["subscription"])
	customerID := stripeObjectID(session["customer"])
	if ref == "" || mode != "subscription" || status != "complete" || subscriptionID == "" {
		return nil
	}
	if paid != "paid" && paid != "no_payment_required" {
		return nil
	}
	user, err := accounts.userByID(ref)
	if err != nil {
		return nil
	}
	secret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if secret == "" || !subscriptionActive(secret, subscriptionID) {
		return errCheckout
	}
	if err := accounts.saveSubscription(user.ID, customerID, subscriptionID); err != nil {
		return err
	}
	if sessionID, _ := session["id"].(string); sessionID != "" {
		_ = accounts.redeemPendingPromo(sessionID, user.ID)
	}
	return nil
}

func applySubscriptionEvent(sub map[string]any) {
	subscriptionID := stripeObjectID(sub["id"])
	customerID := stripeObjectID(sub["customer"])
	user, err := accounts.userByStripe(customerID, subscriptionID)
	if err != nil {
		return
	}
	savedCustomer, savedSubscription := accounts.billingIDs(user)
	if customerID == "" {
		customerID = savedCustomer
	}
	if subscriptionID == "" {
		subscriptionID = savedSubscription
	}
	status, _ := sub["status"].(string)
	active := status == "active" || status == "trialing"
	if subscriptionID != "" {
		_ = accounts.saveSubscriptionIDs(user.ID, customerID, subscriptionID)
	}
	if !active && accounts.hasLifetime(user) {
		_ = accounts.setPremiumState(user.ID, true)
		return
	}
	_ = accounts.setPremiumState(user.ID, active)
}

func stripeObjectID(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case map[string]any:
		id, _ := v["id"].(string)
		return id
	default:
		return ""
	}
}

func validStripeSignature(secret, header string, payload []byte, now time.Time) bool {
	var timestamp string
	var signatures []string
	for _, part := range strings.Split(header, ",") {
		key, value, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		if key == "t" {
			timestamp = value
		}
		if key == "v1" {
			signatures = append(signatures, value)
		}
	}
	if timestamp == "" || len(signatures) == 0 {
		return false
	}
	issued, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return false
	}
	age := now.Unix() - issued
	if age < 0 {
		age = -age
	}
	if age > 300 {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(timestamp + "."))
	_, _ = mac.Write(payload)
	expected := mac.Sum(nil)
	for _, signature := range signatures {
		got, err := hex.DecodeString(signature)
		if err != nil {
			continue
		}
		if subtle.ConstantTimeCompare(expected, got) == 1 {
			return true
		}
	}
	return false
}

var errCheckout = errString("stripe request failed")

type errString string

func (e errString) Error() string { return string(e) }
