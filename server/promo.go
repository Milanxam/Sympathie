package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

// Piko-owned promo codes. The browser only sends the typed code. The server
// looks it up, checks remaining uses, and either grants lifetime Pro or
// changes the Stripe unit amount. Production codes live in PIKO_PROMO_CODES
// on the host, never in the repo.

const (
	promoKindLifetime = "lifetime"
	promoKindPercent  = "percent"
	promoMinCharge    = 50 // Stripe EUR minimum, in cents
)

// Local-only codes for testing. They are not production secrets and they
// stay off when RENDER is set.
const (
	testLifetimeCode = "PIKOTESTLIFE"
	testPercentCode  = "PIKOTEST50"
)

var (
	errPromoInvalid = errString("promo_invalid")
	errPromoUsed    = errString("promo_used")
	promoLimit      = newIPLimiter()
)

type promoDef struct {
	Hash    string
	Kind    string
	Percent int
	MaxUses int
}

func promoHash(code string) string {
	sum := sha256.Sum256([]byte(normalizePromoCode(code)))
	return hex.EncodeToString(sum[:])
}

func normalizePromoCode(code string) string {
	return strings.ToUpper(strings.TrimSpace(code))
}

func validPromoCodeShape(code string) bool {
	code = normalizePromoCode(code)
	if len(code) < 4 || len(code) > 64 {
		return false
	}
	for _, c := range code {
		if (c < 'A' || c > 'Z') && (c < '0' || c > '9') && c != '-' && c != '_' {
			return false
		}
	}
	return true
}

func promoTestCodesEnabled() bool {
	if os.Getenv("RENDER") != "" {
		return false
	}
	return strings.TrimSpace(os.Getenv("PIKO_PROMO_TEST_CODES")) != "0"
}

func loadPromoDefs() []promoDef {
	var out []promoDef
	seen := map[string]bool{}
	add := func(def promoDef) {
		if def.Hash == "" || seen[def.Hash] {
			return
		}
		seen[def.Hash] = true
		out = append(out, def)
	}
	for _, def := range parsePromoList(os.Getenv("PIKO_PROMO_CODES")) {
		add(def)
	}
	if promoTestCodesEnabled() {
		add(promoDef{Hash: promoHash(testLifetimeCode), Kind: promoKindLifetime, MaxUses: 50})
		add(promoDef{Hash: promoHash(testPercentCode), Kind: promoKindPercent, Percent: 50, MaxUses: 50})
	}
	return out
}

func parsePromoList(raw string) []promoDef {
	var out []promoDef
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		fields := strings.Split(part, ":")
		if len(fields) < 2 {
			continue
		}
		code := normalizePromoCode(fields[0])
		if !validPromoCodeShape(code) {
			continue
		}
		kind := strings.ToLower(strings.TrimSpace(fields[1]))
		def := promoDef{Hash: promoHash(code), Kind: kind, MaxUses: 1}
		switch kind {
		case promoKindLifetime:
			if len(fields) >= 3 {
				if n, err := strconv.Atoi(strings.TrimSpace(fields[2])); err == nil && n >= 0 {
					def.MaxUses = n
				}
			}
		case promoKindPercent:
			if len(fields) < 3 {
				continue
			}
			percent, err := strconv.Atoi(strings.TrimSpace(fields[2]))
			if err != nil || percent < 1 || percent > 99 {
				continue
			}
			def.Percent = percent
			if len(fields) >= 4 {
				if n, err := strconv.Atoi(strings.TrimSpace(fields[3])); err == nil && n >= 0 {
					def.MaxUses = n
				}
			}
		default:
			continue
		}
		out = append(out, def)
	}
	return out
}

func lookupPromo(code string) (promoDef, error) {
	if !validPromoCodeShape(code) {
		return promoDef{}, errPromoInvalid
	}
	hash := promoHash(code)
	for _, def := range loadPromoDefs() {
		if def.Hash == hash {
			return def, nil
		}
	}
	return promoDef{}, errPromoInvalid
}

func discountedAmount(amount string, percent int) (string, bool) {
	n, err := strconv.Atoi(amount)
	if err != nil || n <= 0 || percent < 1 || percent > 99 {
		return "", false
	}
	next := n * (100 - percent) / 100
	if next < promoMinCharge {
		return "", false
	}
	return strconv.Itoa(next), true
}

func promoAmounts(percent int) (string, string, bool) {
	month, okMonth := discountedAmount(pikoProMonthAmount, percent)
	year, okYear := discountedAmount(pikoProYearAmount, percent)
	return month, year, okMonth && okYear
}

func checkPromoAvailable(def promoDef, userID string) error {
	if accounts == nil {
		return errPromoInvalid
	}
	used, err := accounts.promoUserRedeemed(def.Hash, userID)
	if err != nil {
		return err
	}
	if used {
		return errPromoUsed
	}
	if def.MaxUses > 0 {
		n, err := accounts.promoUseCount(def.Hash)
		if err != nil {
			return err
		}
		if n >= def.MaxUses {
			return errPromoUsed
		}
	}
	return nil
}

func writePromoError(w http.ResponseWriter, err error) {
	switch err {
	case errPromoUsed:
		writeJSON(w, http.StatusConflict, map[string]string{"error": "promo_used"})
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "promo_invalid"})
	}
}

func handleBillingPromo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !premiumEnabled {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "premium_off"})
		return
	}
	if !promoLimit.allow(clientIP(r), 20, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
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
		Code string `json:"code"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 512)).Decode(&body) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "promo_invalid"})
		return
	}
	def, err := lookupPromo(body.Code)
	if err != nil {
		writePromoError(w, err)
		return
	}
	if err := checkPromoAvailable(def, user.ID); err != nil {
		writePromoError(w, err)
		return
	}
	if def.Kind == promoKindLifetime {
		if err := accounts.grantLifetimePromo(user.ID, def.Hash, normalizePromoCode(body.Code), def.MaxUses); err != nil {
			writePromoError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"premium": true, "kind": promoKindLifetime})
		return
	}
	month, year, ok := promoAmounts(def.Percent)
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "promo_invalid"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"kind":        promoKindPercent,
		"percent":     def.Percent,
		"monthAmount": month,
		"yearAmount":  year,
	})
}

func applyCheckoutPromo(user account, code, interval string) (amount string, promo promoDef, err error) {
	amount = pikoProMonthAmount
	if interval == "year" {
		amount = pikoProYearAmount
	}
	if strings.TrimSpace(code) == "" {
		return amount, promoDef{}, nil
	}
	def, err := lookupPromo(code)
	if err != nil {
		return "", promoDef{}, err
	}
	if err := checkPromoAvailable(def, user.ID); err != nil {
		return "", promoDef{}, err
	}
	if def.Kind == promoKindLifetime {
		if err := accounts.grantLifetimePromo(user.ID, def.Hash, normalizePromoCode(code), def.MaxUses); err != nil {
			return "", promoDef{}, err
		}
		return "", def, nil
	}
	next, ok := discountedAmount(amount, def.Percent)
	if !ok {
		return "", promoDef{}, errPromoInvalid
	}
	return next, def, nil
}
