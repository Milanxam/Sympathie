package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"html"
	"io"
	"log"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"path/filepath"
	"strings"
	"time"
)

var errNoMailer = errors.New("no mailer configured")

// Accounts are email plus a short code. The session token is sent on each
// request (Authorization: Bearer), which works from a Vercel site calling a
// separate API host. Cookies would be blocked as third-party.

var (
	accounts  *Store
	authLimit = newIPLimiter()
)

func handleAuthRequest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !authLimit.allow(clientIP(r), 10, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	email, ok := readEmail(r)
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_email"})
		return
	}
	if !authLimit.allow("send:"+email, 3, 15*time.Minute) || accounts.loginCodeLocked(email) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	code, err := accounts.saveLoginCode(email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	devCode, err := deliverLoginCode(r, email, code)
	if err != nil {
		log.Printf("login email failed: %v", err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "email_failed"})
		return
	}
	body := map[string]string{"ok": "true"}
	if devCode != "" {
		body["devCode"] = devCode
	}
	writeJSON(w, http.StatusOK, body)
}

func handleAuthVerify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !authLimit.allow("verify:"+clientIP(r), 20, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	var body struct {
		Email string `json:"email"`
		Code  string `json:"code"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&body) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	email, ok := normalizeEmail(body.Email)
	if !ok || len(strings.TrimSpace(body.Code)) != 6 {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "bad_code"})
		return
	}
	if !authLimit.allow(clientIP(r), 20, time.Minute) || !authLimit.allow("verify:"+email, 10, 15*time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	if !accounts.verifyLoginCode(email, body.Code) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "bad_code"})
		return
	}
	user, err := accounts.ensureUser(email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	token, err := accounts.createSession(user.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": token, "email": user.Email})
}

func handleAuthMe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	premium := refreshPremium(user)
	customer, subscription := accounts.billingIDs(user)
	writeJSON(w, http.StatusOK, map[string]any{
		"email":             user.Email,
		"premium":           premium,
		"lifetime":          accounts.hasLifetime(user),
		"canManage":         customer != "" && subscription != "",
		"deckLimit":         accounts.deckLimit(user),
		"playerLimit":       playerLimit(premium),
		"ratingPromptShown": accounts.ratingPromptShown(user.ID),
	})
}

func handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if token := bearerToken(r); token != "" {
		accounts.deleteSession(token)
	}
	writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
}

func handleAuthDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost && r.Method != http.MethodDelete {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	if err := cancelAccountBilling(user); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "cancel_failed"})
		return
	}
	if err := accounts.deleteUser(user); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
}

func handleLibrary(w http.ResponseWriter, r *http.Request) {
	user, ok := accountFromRequest(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "auth"})
		return
	}
	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/library"), "/")
	var parts []string
	if rest != "" {
		parts = strings.Split(rest, "/")
	}
	switch {
	case len(parts) == 0 && r.Method == http.MethodGet:
		decks, err := accounts.listDecks(user)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"decks": decks})
	case len(parts) == 0 && r.Method == http.MethodPost:
		refreshPremium(user)
		var body struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			Prompt   string `json:"prompt"`
			PresetID string `json:"presetId"`
			Cards    []Card `json:"cards"`
		}
		if json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
			return
		}
		deck, err := accounts.saveDeckPreset(user, body.ID, body.Name, body.Prompt, body.PresetID, body.Cards)
		if err != nil {
			if errors.Is(err, errDeckLimit) {
				writeJSON(w, http.StatusConflict, map[string]any{"error": "deck_limit", "deckLimit": accounts.deckLimit(user)})
				return
			}
			if errors.Is(err, errDeckSize) {
				writeJSON(w, http.StatusConflict, map[string]any{"error": "deck_size"})
				return
			}
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_deck"})
			return
		}
		writeJSON(w, http.StatusOK, deck)
	case len(parts) == 1 && r.Method == http.MethodDelete:
		if !validLibraryID(parts[0]) || accounts.deleteDeck(user, parts[0]) != nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
	case len(parts) == 2 && parts[1] == "share" && (r.Method == http.MethodPost || r.Method == http.MethodDelete):
		if !validPlayerID(parts[0]) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
			return
		}
		email, ok := readEmail(r)
		if !ok {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_email"})
			return
		}
		var err error
		if r.Method == http.MethodPost {
			err = accounts.shareDeck(user, parts[0], email)
		} else {
			err = accounts.unshareDeck(user, parts[0], email)
		}
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "share_failed"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
	default:
		http.Error(w, "not found", http.StatusNotFound)
	}
}

func readEmail(r *http.Request) (string, bool) {
	var body struct {
		Email string `json:"email"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&body) != nil {
		return "", false
	}
	return normalizeEmail(body.Email)
}

func accountFromRequest(r *http.Request) (account, bool) {
	token := bearerToken(r)
	if token == "" || accounts == nil {
		return account{}, false
	}
	user, err := accounts.userByToken(token)
	if err != nil {
		return account{}, false
	}
	return user, true
}

func bearerToken(r *http.Request) string {
	h := r.Header.Get("Authorization")
	const prefix = "Bearer "
	if !strings.HasPrefix(h, prefix) {
		return ""
	}
	return strings.TrimSpace(strings.TrimPrefix(h, prefix))
}

// deliverLoginCode sends the one-time code. Production uses Resend
// (RESEND_API_KEY + RESEND_FROM) or SMTP. On localhost with neither set, the
// code is returned so you can still sign in while developing.
func deliverLoginCode(r *http.Request, email, code string) (string, error) {
	err := sendLoginEmail(email, code)
	if err == nil {
		return "", nil
	}
	if !errors.Is(err, errNoMailer) {
		return "", err
	}
	log.Printf("login code requested for %s (no mailer configured)", email)
	if localDevHost(r.Host) {
		return code, nil
	}
	return "", errNoMailer
}

func sendLoginEmail(to, code string) error {
	if strings.TrimSpace(os.Getenv("RESEND_API_KEY")) != "" {
		return sendResend(to, code)
	}
	if strings.TrimSpace(os.Getenv("SMTP_HOST")) != "" {
		return sendSMTP(to, code)
	}
	return errNoMailer
}

var resendEmailsURL = "https://api.resend.com/emails"

func mailFrom() string {
	if from := strings.TrimSpace(os.Getenv("RESEND_FROM")); from != "" {
		return from
	}
	if from := strings.TrimSpace(os.Getenv("SMTP_FROM")); from != "" {
		return from
	}
	return strings.TrimSpace(os.Getenv("SMTP_USER"))
}

const loginEmailSubject = "Your Piko code"

func loginEmailText(code string) string {
	return "Your login code is " + code + "\nIt expires in 10 minutes.\n"
}

func loginEmailHTML(code string) string {
	safe := html.EscapeString(code)
	return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f4f1ea;font-family:Georgia,serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;">
          <tr>
            <td style="background:#1c1917;color:#ffffff;padding:20px 24px;font-size:28px;font-weight:700;letter-spacing:0.04em;">Piko</td>
          </tr>
          <tr>
            <td style="padding:28px 24px;text-align:center;">
              <p style="margin:0 0 12px;color:#57534e;font-size:16px;">Your login code</p>
              <p style="margin:0;font-size:36px;letter-spacing:0.18em;font-weight:700;color:#1c1917;">` + safe + `</p>
              <p style="margin:16px 0 0;color:#78716c;font-size:14px;">It expires in 10 minutes.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}

func sendResend(to, code string) error {
	from := mailFrom()
	if from == "" {
		return errors.New("set RESEND_FROM to a verified sender address")
	}
	payload, err := json.Marshal(map[string]any{
		"from":    from,
		"to":      []string{to},
		"subject": loginEmailSubject,
		"text":    loginEmailText(code),
		"html":    loginEmailHTML(code),
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, resendEmailsURL, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(os.Getenv("RESEND_API_KEY")))
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return errors.New("resend: " + strings.TrimSpace(string(body)))
	}
	return nil
}

func sendSMTP(to, code string) error {
	host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if port == "" {
		port = "587"
	}
	from := mailFrom()
	if from == "" {
		return errors.New("set SMTP_FROM")
	}
	msg := []byte("To: " + to + "\r\n" +
		"Subject: " + loginEmailSubject + "\r\n" +
		"\r\n" +
		"Your login code is " + code + "\r\n" +
		"It expires in 10 minutes.\r\n")
	auth := smtp.PlainAuth("", os.Getenv("SMTP_USER"), os.Getenv("SMTP_PASS"), host)
	return smtp.SendMail(host+":"+port, auth, from, []string{to}, msg)
}

func localDevHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	host = strings.Trim(host, "[]")
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

func openAccountStore() error {
	dir := strings.TrimSpace(os.Getenv("DATA_DIR"))
	if dir == "" {
		dir = "./data"
	}
	st, err := OpenStore(filepath.Join(dir, "sympathie.db"))
	if err != nil {
		return err
	}
	accounts = st
	return nil
}
