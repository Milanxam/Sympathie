package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// Store is a single SQLite file on the Go server. Vercel only hosts the
// website, so accounts and saved decks live here, next to the game process.
type Store struct {
	db *sql.DB
}

func OpenStore(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`
		PRAGMA journal_mode=WAL;
		PRAGMA busy_timeout=5000;
		PRAGMA foreign_keys=ON;
		CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			email TEXT NOT NULL UNIQUE,
			created_at INTEGER NOT NULL,
			premium INTEGER NOT NULL DEFAULT 0
		);
		CREATE TABLE IF NOT EXISTS login_codes (
			email TEXT PRIMARY KEY,
			code_hash TEXT NOT NULL,
			salt TEXT NOT NULL,
			expires_at INTEGER NOT NULL,
			attempts INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			expires_at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS decks (
			id TEXT PRIMARY KEY,
			owner_id TEXT NOT NULL,
			name TEXT NOT NULL,
			prompt TEXT NOT NULL,
			cards_json TEXT NOT NULL,
			updated_at INTEGER NOT NULL,
			client_id TEXT
		);
		CREATE TABLE IF NOT EXISTS deck_shares (
			deck_id TEXT NOT NULL,
			email TEXT NOT NULL,
			PRIMARY KEY (deck_id, email)
		);
		CREATE TABLE IF NOT EXISTS stat_samples (
			at INTEGER PRIMARY KEY,
			players INTEGER NOT NULL,
			connected INTEGER NOT NULL,
			rooms INTEGER NOT NULL,
			hosts INTEGER NOT NULL,
			average_size REAL NOT NULL,
			accounts INTEGER NOT NULL,
			paying INTEGER NOT NULL,
			signed_in INTEGER NOT NULL
		);
	`); err != nil {
		db.Close()
		return nil, err
	}
	// Existing files were created before client_id and premium. Ignore the
	// error when the column is already there.
	_, _ = db.Exec(`ALTER TABLE decks ADD COLUMN client_id TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN premium INTEGER NOT NULL DEFAULT 0`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN stripe_customer TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN stripe_subscription TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN premium_lifetime INTEGER NOT NULL DEFAULT 0`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN rating_prompt_shown INTEGER NOT NULL DEFAULT 0`)
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS promo_redemptions (
			code_hash TEXT NOT NULL,
			user_id TEXT NOT NULL,
			kind TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			PRIMARY KEY (code_hash, user_id)
		);
		CREATE TABLE IF NOT EXISTS promo_pending (
			session_id TEXT PRIMARY KEY,
			code_hash TEXT NOT NULL,
			user_id TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS ratings (
			id TEXT PRIMARY KEY,
			created_at INTEGER NOT NULL,
			entry_json TEXT NOT NULL
		);
	`); err != nil {
		db.Close()
		return nil, err
	}
	_, _ = db.Exec(`CREATE INDEX IF NOT EXISTS users_stripe_customer ON users(stripe_customer)`)
	_, _ = db.Exec(`CREATE INDEX IF NOT EXISTS users_stripe_subscription ON users(stripe_subscription)`)
	if _, err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS decks_owner_client
		ON decks(owner_id, client_id)
		WHERE client_id IS NOT NULL AND client_id != ''
	`); err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

type account struct {
	ID    string
	Email string
}

type savedDeck struct {
	ID         string   `json:"id"`
	ClientID   string   `json:"clientId,omitempty"`
	Name       string   `json:"name"`
	Prompt     string   `json:"prompt,omitempty"`
	Cards      []Card   `json:"cards"`
	OwnerEmail string   `json:"ownerEmail"`
	Mine       bool     `json:"mine"`
	SharedWith []string `json:"sharedWith,omitempty"`
}

func normalizeEmail(raw string) (string, bool) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if len(email) < 5 || len(email) > 200 || strings.Count(email, "@") != 1 {
		return "", false
	}
	if strings.ContainsAny(email, " \t\r\n") {
		return "", false
	}
	local, domain, _ := strings.Cut(email, "@")
	if local == "" || !strings.Contains(domain, ".") {
		return "", false
	}
	return email, true
}

func (s *Store) saveLoginCode(email string) (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	code := fmt.Sprintf("%06d", n.Int64())
	salt, err := randomHex(16)
	if err != nil {
		return "", err
	}
	hash := hashCode(salt, code)
	now := time.Now().Unix()
	expires := time.Now().Add(10 * time.Minute).Unix()
	_, err = s.db.Exec(`
		INSERT INTO login_codes (email, code_hash, salt, expires_at, attempts)
		VALUES (?, ?, ?, ?, 0)
		ON CONFLICT(email) DO UPDATE SET
			code_hash=excluded.code_hash,
			salt=excluded.salt,
			expires_at=excluded.expires_at,
			attempts=CASE WHEN login_codes.expires_at < ? THEN 0 ELSE login_codes.attempts END
	`, email, hash, salt, expires, now)
	return code, err
}

func (s *Store) loginCodeLocked(email string) bool {
	var expires int64
	var attempts int
	err := s.db.QueryRow(`SELECT expires_at, attempts FROM login_codes WHERE email=?`, email).Scan(&expires, &attempts)
	return err == nil && time.Now().Unix() <= expires && attempts >= 5
}

func (s *Store) verifyLoginCode(email, code string) bool {
	var hash, salt string
	var expires int64
	var attempts int
	err := s.db.QueryRow(`SELECT code_hash, salt, expires_at, attempts FROM login_codes WHERE email=?`, email).
		Scan(&hash, &salt, &expires, &attempts)
	if err != nil || time.Now().Unix() > expires || attempts >= 5 {
		return false
	}
	got := hashCode(salt, strings.TrimSpace(code))
	if subtle.ConstantTimeCompare([]byte(hash), []byte(got)) != 1 {
		_, _ = s.db.Exec(`UPDATE login_codes SET attempts=attempts+1 WHERE email=?`, email)
		return false
	}
	_, _ = s.db.Exec(`DELETE FROM login_codes WHERE email=?`, email)
	return true
}

func hashCode(salt, code string) string {
	sum := sha256.Sum256([]byte(salt + ":" + code))
	return hex.EncodeToString(sum[:])
}

func (s *Store) userByEmail(email string) (account, error) {
	var a account
	err := s.db.QueryRow(`SELECT id, email FROM users WHERE email=?`, email).Scan(&a.ID, &a.Email)
	return a, err
}

func (s *Store) ensureUser(email string) (account, error) {
	if a, err := s.userByEmail(email); err == nil {
		return a, nil
	}
	a := account{ID: randID(), Email: email}
	_, err := s.db.Exec(`INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)`, a.ID, a.Email, time.Now().Unix())
	if err != nil {
		if existing, err2 := s.userByEmail(email); err2 == nil {
			return existing, nil
		}
		return account{}, err
	}
	return a, nil
}

func (s *Store) createSession(userID string) (string, error) {
	token, err := randomHex(32)
	if err != nil {
		return "", err
	}
	expires := time.Now().Add(30 * 24 * time.Hour).Unix()
	_, err = s.db.Exec(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`, token, userID, expires)
	return token, err
}

func (s *Store) userByToken(token string) (account, error) {
	var a account
	var expires int64
	err := s.db.QueryRow(`
		SELECT u.id, u.email, s.expires_at
		FROM sessions s JOIN users u ON u.id=s.user_id
		WHERE s.token=?
	`, token).Scan(&a.ID, &a.Email, &expires)
	if err != nil {
		return account{}, err
	}
	if time.Now().Unix() > expires {
		_, _ = s.db.Exec(`DELETE FROM sessions WHERE token=?`, token)
		return account{}, sql.ErrNoRows
	}
	return a, nil
}

func (s *Store) deleteSession(token string) {
	_, _ = s.db.Exec(`DELETE FROM sessions WHERE token=?`, token)
}

func (s *Store) hasLifetime(user account) bool {
	var lifetime int
	if err := s.db.QueryRow(`SELECT premium_lifetime FROM users WHERE id=?`, user.ID).Scan(&lifetime); err != nil {
		return false
	}
	return lifetime != 0
}

func (s *Store) promoUseCount(codeHash string) (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM promo_redemptions WHERE code_hash=?`, codeHash).Scan(&n)
	return n, err
}

func (s *Store) promoUserRedeemed(codeHash, userID string) (bool, error) {
	var n int
	err := s.db.QueryRow(
		`SELECT COUNT(*) FROM promo_redemptions WHERE code_hash=? AND user_id=?`,
		codeHash, userID,
	).Scan(&n)
	return n > 0, err
}

func (s *Store) grantLifetimePromo(userID, codeHash string, maxUses int) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var existing int
	if err := tx.QueryRow(
		`SELECT COUNT(*) FROM promo_redemptions WHERE code_hash=? AND user_id=?`,
		codeHash, userID,
	).Scan(&existing); err != nil {
		return err
	}
	if existing == 0 {
		if maxUses > 0 {
			var n int
			if err := tx.QueryRow(`SELECT COUNT(*) FROM promo_redemptions WHERE code_hash=?`, codeHash).Scan(&n); err != nil {
				return err
			}
			if n >= maxUses {
				return errPromoUsed
			}
		}
		if _, err := tx.Exec(
			`INSERT INTO promo_redemptions (code_hash, user_id, kind, created_at) VALUES (?, ?, ?, ?)`,
			codeHash, userID, promoKindLifetime, time.Now().Unix(),
		); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`UPDATE users SET premium=1, premium_lifetime=1 WHERE id=?`, userID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) savePromoPending(sessionID, codeHash, userID string) error {
	_, err := s.db.Exec(
		`INSERT OR REPLACE INTO promo_pending (session_id, code_hash, user_id, created_at) VALUES (?, ?, ?, ?)`,
		sessionID, codeHash, userID, time.Now().Unix(),
	)
	return err
}

func (s *Store) redeemPendingPromo(sessionID, userID string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var codeHash, pendingUser string
	err = tx.QueryRow(`SELECT code_hash, user_id FROM promo_pending WHERE session_id=?`, sessionID).Scan(&codeHash, &pendingUser)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	if pendingUser != userID {
		return nil
	}
	if _, err := tx.Exec(
		`INSERT OR IGNORE INTO promo_redemptions (code_hash, user_id, kind, created_at) VALUES (?, ?, ?, ?)`,
		codeHash, userID, promoKindPercent, time.Now().Unix(),
	); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM promo_pending WHERE session_id=?`, sessionID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) isPremium(user account) bool {
	var premium int
	if err := s.db.QueryRow(`SELECT premium FROM users WHERE id=?`, user.ID).Scan(&premium); err != nil {
		return false
	}
	return premium != 0
}

func (s *Store) setPremium(userID string) error {
	_, err := s.db.Exec(`UPDATE users SET premium=1 WHERE id=?`, userID)
	return err
}

func (s *Store) setPremiumState(userID string, premium bool) error {
	flag := 0
	if premium {
		flag = 1
	}
	_, err := s.db.Exec(`UPDATE users SET premium=? WHERE id=?`, flag, userID)
	return err
}

func (s *Store) saveSubscription(userID, customerID, subscriptionID string) error {
	_, err := s.db.Exec(
		`UPDATE users SET premium=1, stripe_customer=?, stripe_subscription=? WHERE id=?`,
		customerID, subscriptionID, userID,
	)
	return err
}

func (s *Store) saveSubscriptionIDs(userID, customerID, subscriptionID string) error {
	_, err := s.db.Exec(
		`UPDATE users SET stripe_customer=?, stripe_subscription=? WHERE id=?`,
		customerID, subscriptionID, userID,
	)
	return err
}

func (s *Store) billingIDs(user account) (string, string) {
	var customer, subscription sql.NullString
	_ = s.db.QueryRow(
		`SELECT stripe_customer, stripe_subscription FROM users WHERE id=?`, user.ID,
	).Scan(&customer, &subscription)
	return customer.String, subscription.String
}

func (s *Store) userByID(id string) (account, error) {
	var a account
	err := s.db.QueryRow(`SELECT id, email FROM users WHERE id=?`, id).Scan(&a.ID, &a.Email)
	return a, err
}

func (s *Store) userByStripe(customerID, subscriptionID string) (account, error) {
	var a account
	var err error
	if subscriptionID != "" {
		err = s.db.QueryRow(`SELECT id, email FROM users WHERE stripe_subscription=?`, subscriptionID).Scan(&a.ID, &a.Email)
		if err == nil {
			return a, nil
		}
	}
	if customerID != "" {
		err = s.db.QueryRow(`SELECT id, email FROM users WHERE stripe_customer=?`, customerID).Scan(&a.ID, &a.Email)
		if err == nil {
			return a, nil
		}
	}
	if err == nil {
		err = sql.ErrNoRows
	}
	return account{}, err
}

func (s *Store) accountStats() (accounts int, paying int, sessions int, err error) {
	if err = s.db.QueryRow(`SELECT COUNT(*) FROM users`).Scan(&accounts); err != nil {
		return 0, 0, 0, err
	}
	if err = s.db.QueryRow(`SELECT COUNT(*) FROM users WHERE premium=1`).Scan(&paying); err != nil {
		return 0, 0, 0, err
	}
	if err = s.db.QueryRow(`SELECT COUNT(*) FROM sessions WHERE expires_at>?`, time.Now().Unix()).Scan(&sessions); err != nil {
		return 0, 0, 0, err
	}
	return accounts, paying, sessions, nil
}

func (s *Store) deckCount(user account) (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM decks WHERE owner_id=?`, user.ID).Scan(&n)
	return n, err
}

func (s *Store) deckLimit(user account) int {
	if premiumEnabled && s.isPremium(user) {
		return premiumDeckLimit
	}
	return freeDeckLimit
}

func (s *Store) deleteUser(user account) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM deck_shares WHERE deck_id IN (SELECT id FROM decks WHERE owner_id=?)`, user.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM deck_shares WHERE email=?`, user.Email); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM decks WHERE owner_id=?`, user.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM sessions WHERE user_id=?`, user.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM promo_pending WHERE user_id=?`, user.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM promo_redemptions WHERE user_id=?`, user.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM login_codes WHERE email=?`, user.Email); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM users WHERE id=?`, user.ID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) saveDeck(owner account, clientID, name, prompt string, cards []Card) (savedDeck, error) {
	return s.saveDeckPreset(owner, clientID, name, prompt, "", cards)
}

func (s *Store) saveDeckPreset(owner account, clientID, name, prompt, presetID string, cards []Card) (savedDeck, error) {
	cards, ok := cleanLibraryCards(cards)
	if !ok {
		return savedDeck{}, errors.New("bad cards")
	}
	if len(cards) > deckCardCap(s.isPremium(owner), presetID, clientID) {
		return savedDeck{}, errDeckSize
	}
	name = clipRunes(strings.TrimSpace(name), 40)
	if name == "" {
		return savedDeck{}, errors.New("bad name")
	}
	prompt = clipRunes(strings.TrimSpace(prompt), 160)
	clientID = clipRunes(strings.TrimSpace(clientID), 64)
	raw, err := json.Marshal(cards)
	if err != nil {
		return savedDeck{}, err
	}
	now := time.Now().Unix()
	deck := savedDeck{
		ID: randID(), ClientID: clientID, Name: name, Prompt: prompt, Cards: cards,
		OwnerEmail: owner.Email, Mine: true,
	}
	if clientID != "" {
		var existing string
		err = s.db.QueryRow(
			`SELECT id FROM decks WHERE owner_id=? AND client_id=?`, owner.ID, clientID,
		).Scan(&existing)
		if err == nil {
			_, err = s.db.Exec(`
				UPDATE decks SET name=?, prompt=?, cards_json=?, updated_at=?
				WHERE id=? AND owner_id=?
			`, deck.Name, deck.Prompt, string(raw), now, existing, owner.ID)
			deck.ID = existing
			return deck, err
		}
	}
	count, err := s.deckCount(owner)
	if err != nil {
		return savedDeck{}, err
	}
	if count >= s.deckLimit(owner) {
		return savedDeck{}, errDeckLimit
	}
	_, err = s.db.Exec(`
		INSERT INTO decks (id, owner_id, client_id, name, prompt, cards_json, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`, deck.ID, owner.ID, clientID, deck.Name, deck.Prompt, string(raw), now)
	return deck, err
}

func (s *Store) listDecks(user account) ([]savedDeck, error) {
	rows, err := s.db.Query(`
		SELECT d.id, COALESCE(d.client_id, ''), d.name, d.prompt, d.cards_json, u.email, d.owner_id
		FROM decks d JOIN users u ON u.id=d.owner_id
		WHERE d.owner_id=?
		   OR d.id IN (SELECT deck_id FROM deck_shares WHERE email=?)
		ORDER BY d.updated_at DESC
	`, user.ID, user.Email)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []savedDeck
	for rows.Next() {
		var deck savedDeck
		var raw, ownerID string
		if err := rows.Scan(&deck.ID, &deck.ClientID, &deck.Name, &deck.Prompt, &raw, &deck.OwnerEmail, &ownerID); err != nil {
			return nil, err
		}
		if json.Unmarshal([]byte(raw), &deck.Cards) != nil {
			continue
		}
		deck.Mine = ownerID == user.ID
		out = append(out, deck)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}
	for i := range out {
		if !out[i].Mine {
			continue
		}
		shares, err := s.sharesFor(out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].SharedWith = shares
	}
	if out == nil {
		out = []savedDeck{}
	}
	return out, nil
}

func (s *Store) sharesFor(deckID string) ([]string, error) {
	rows, err := s.db.Query(`SELECT email FROM deck_shares WHERE deck_id=? ORDER BY email`, deckID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var emails []string
	for rows.Next() {
		var email string
		if err := rows.Scan(&email); err != nil {
			return nil, err
		}
		emails = append(emails, email)
	}
	return emails, rows.Err()
}

func (s *Store) deleteDeck(owner account, deckID string) error {
	var id string
	err := s.db.QueryRow(
		`SELECT id FROM decks WHERE owner_id=? AND (id=? OR client_id=?)`,
		owner.ID, deckID, deckID,
	).Scan(&id)
	if err != nil {
		return err
	}
	res, err := s.db.Exec(`DELETE FROM decks WHERE id=? AND owner_id=?`, id, owner.ID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return sql.ErrNoRows
	}
	_, _ = s.db.Exec(`DELETE FROM deck_shares WHERE deck_id=?`, id)
	return nil
}

func (s *Store) shareDeck(owner account, deckID, email string) error {
	if email == owner.Email {
		return errors.New("self")
	}
	var ownerID string
	if err := s.db.QueryRow(`SELECT owner_id FROM decks WHERE id=?`, deckID).Scan(&ownerID); err != nil {
		return err
	}
	if ownerID != owner.ID {
		return sql.ErrNoRows
	}
	_, err := s.db.Exec(`INSERT OR IGNORE INTO deck_shares (deck_id, email) VALUES (?, ?)`, deckID, email)
	return err
}

func (s *Store) unshareDeck(owner account, deckID, email string) error {
	var ownerID string
	if err := s.db.QueryRow(`SELECT owner_id FROM decks WHERE id=?`, deckID).Scan(&ownerID); err != nil {
		return err
	}
	if ownerID != owner.ID {
		return sql.ErrNoRows
	}
	_, err := s.db.Exec(`DELETE FROM deck_shares WHERE deck_id=? AND email=?`, deckID, email)
	return err
}

func cleanLibraryCards(cards []Card) ([]Card, bool) {
	if len(cards) == 0 || len(cards) > maxDeckCards {
		return nil, false
	}
	out := make([]Card, 0, len(cards))
	for _, c := range cards {
		c.Label = clipRunes(strings.TrimSpace(c.Label), 80)
		switch c.Type {
		case "emoji":
			if strings.TrimSpace(c.Emoji) == "" && c.Label == "" {
				continue
			}
			c.Src = ""
		case "image":
			if !strings.HasPrefix(c.Src, "/uploads/") || strings.Contains(c.Src, "..") {
				continue
			}
			c.Emoji = ""
		default:
			continue
		}
		if !validPlayerID(c.ID) {
			c.ID = randID()
		}
		out = append(out, c)
	}
	if len(out) == 0 {
		return nil, false
	}
	return out, true
}

func (s *Store) ratingPromptShown(userID string) bool {
	var shown int
	if err := s.db.QueryRow(`SELECT rating_prompt_shown FROM users WHERE id=?`, userID).Scan(&shown); err != nil {
		return false
	}
	return shown != 0
}

func (s *Store) markRatingPromptShown(userID string) error {
	_, err := s.db.Exec(`UPDATE users SET rating_prompt_shown=1 WHERE id=?`, userID)
	return err
}

func (s *Store) saveRating(entryJSON string) (string, error) {
	id, err := randomHex(16)
	if err != nil {
		return "", err
	}
	_, err = s.db.Exec(
		`INSERT INTO ratings (id, created_at, entry_json) VALUES (?, ?, ?)`,
		id,
		time.Now().Unix(),
		entryJSON,
	)
	if err != nil {
		return "", err
	}
	return id, nil
}

type statSample struct {
	At          int64   `json:"at"`
	Players     float64 `json:"players"`
	Connected   float64 `json:"connected"`
	Rooms       float64 `json:"rooms"`
	Hosts       float64 `json:"hosts"`
	AverageSize float64 `json:"averageSize"`
	Accounts    float64 `json:"accounts"`
	Paying      float64 `json:"paying"`
	SignedIn    float64 `json:"signedIn"`
	Conversion  float64 `json:"conversion"`
}

func (s *Store) saveStatSample(sample statSample) error {
	minute := sample.At - sample.At%60
	_, err := s.db.Exec(`
		INSERT INTO stat_samples (at, players, connected, rooms, hosts, average_size, accounts, paying, signed_in)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(at) DO UPDATE SET
			players=excluded.players,
			connected=excluded.connected,
			rooms=excluded.rooms,
			hosts=excluded.hosts,
			average_size=excluded.average_size,
			accounts=excluded.accounts,
			paying=excluded.paying,
			signed_in=excluded.signed_in
	`, minute, int(sample.Players), int(sample.Connected), int(sample.Rooms), int(sample.Hosts), sample.AverageSize, int(sample.Accounts), int(sample.Paying), int(sample.SignedIn))
	if err != nil {
		return err
	}
	_, err = s.db.Exec(`DELETE FROM stat_samples WHERE at < ?`, time.Now().Add(-8*24*time.Hour).Unix())
	return err
}

func (s *Store) statSamples(since int64) ([]statSample, error) {
	rows, err := s.db.Query(`
		SELECT at, players, connected, rooms, hosts, average_size, accounts, paying, signed_in
		FROM stat_samples WHERE at >= ? ORDER BY at
	`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []statSample{}
	for rows.Next() {
		var sample statSample
		if err := rows.Scan(&sample.At, &sample.Players, &sample.Connected, &sample.Rooms, &sample.Hosts, &sample.AverageSize, &sample.Accounts, &sample.Paying, &sample.SignedIn); err != nil {
			return nil, err
		}
		if sample.Accounts > 0 {
			sample.Conversion = sample.Paying / sample.Accounts
		}
		out = append(out, sample)
	}
	return out, rows.Err()
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
