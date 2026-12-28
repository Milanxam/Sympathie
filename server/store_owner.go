package main

import (
	"encoding/json"
	"os"
	"strings"
)

const ownerListLimit = 500

type ownerUser struct {
	Email     string `json:"email"`
	CreatedAt int64  `json:"createdAt"`
	Pro       bool   `json:"pro"`
	Lifetime  bool   `json:"lifetime"`
}

type ownerReview struct {
	Stars     int    `json:"stars"`
	Note      string `json:"note"`
	Source    string `json:"source"`
	CreatedAt int64  `json:"createdAt"`
}

type ownerPromoUse struct {
	Email     string `json:"email,omitempty"`
	Kind      string `json:"kind"`
	CreatedAt int64  `json:"createdAt"`
}

type ownerPromo struct {
	Code     string          `json:"code"`
	Kind     string          `json:"kind"`
	Uses     int             `json:"uses"`
	Accounts []ownerPromoUse `json:"accounts"`
}

func (s *Store) ownerUsers() ([]ownerUser, int, int, error) {
	var total, pro int
	if err := s.db.QueryRow(`SELECT COUNT(*), COALESCE(SUM(CASE WHEN premium != 0 THEN 1 ELSE 0 END), 0) FROM users`).Scan(&total, &pro); err != nil {
		return nil, 0, 0, err
	}
	rows, err := s.db.Query(`
		SELECT email, created_at, premium, premium_lifetime
		FROM users
		ORDER BY created_at DESC, email ASC
		LIMIT ?
	`, ownerListLimit)
	if err != nil {
		return nil, 0, 0, err
	}
	defer rows.Close()
	out := []ownerUser{}
	for rows.Next() {
		var user ownerUser
		var premium, lifetime int
		if err := rows.Scan(&user.Email, &user.CreatedAt, &premium, &lifetime); err != nil {
			return nil, 0, 0, err
		}
		user.Pro = premium != 0
		user.Lifetime = lifetime != 0
		out = append(out, user)
	}
	return out, total, pro, rows.Err()
}

func (s *Store) ownerReviews() ([]ownerReview, int, float64, error) {
	rows, err := s.db.Query(`
		SELECT created_at, entry_json
		FROM ratings
		ORDER BY created_at DESC
		LIMIT ?
	`, ownerListLimit)
	if err != nil {
		return nil, 0, 0, err
	}
	defer rows.Close()
	out := []ownerReview{}
	sum := 0
	counted := 0
	for rows.Next() {
		var created int64
		var raw string
		if err := rows.Scan(&created, &raw); err != nil {
			return nil, 0, 0, err
		}
		var entry struct {
			Stars  int    `json:"stars"`
			Note   string `json:"note"`
			Source string `json:"source"`
		}
		if json.Unmarshal([]byte(raw), &entry) != nil {
			continue
		}
		out = append(out, ownerReview{
			Stars:     entry.Stars,
			Note:      entry.Note,
			Source:    entry.Source,
			CreatedAt: created,
		})
		if entry.Stars >= 1 && entry.Stars <= 5 {
			sum += entry.Stars
			counted++
		}
	}
	if err := rows.Err(); err != nil {
		return nil, 0, 0, err
	}
	var total int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM ratings`).Scan(&total); err != nil {
		return nil, 0, 0, err
	}
	avg := 0.0
	if counted > 0 {
		avg = float64(sum) / float64(counted)
	}
	return out, total, avg, nil
}

func (s *Store) ownerPromos() ([]ownerPromo, error) {
	rows, err := s.db.Query(`
		SELECT r.code_hash, r.kind, r.created_at, COALESCE(r.code, ''), COALESCE(u.email, '')
		FROM promo_redemptions r
		LEFT JOIN users u ON u.id = r.user_id
		ORDER BY r.created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lookup := configuredPromoCodes()
	order := []string{}
	grouped := map[string]*ownerPromo{}
	for rows.Next() {
		var hash, kind, stored, email string
		var created int64
		if err := rows.Scan(&hash, &kind, &created, &stored, &email); err != nil {
			return nil, err
		}
		code := strings.TrimSpace(stored)
		if code == "" {
			code = lookup[hash]
		}
		if code == "" {
			code = retiredPromoLabel(hash)
		}
		item, ok := grouped[code]
		if !ok {
			item = &ownerPromo{Code: code, Kind: kind, Accounts: []ownerPromoUse{}}
			grouped[code] = item
			order = append(order, code)
		}
		item.Uses++
		item.Accounts = append(item.Accounts, ownerPromoUse{
			Email:     email,
			Kind:      kind,
			CreatedAt: created,
		})
		if item.Kind == "" {
			item.Kind = kind
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]ownerPromo, 0, len(order))
	for _, code := range order {
		out = append(out, *grouped[code])
	}
	return out, nil
}

func configuredPromoCodes() map[string]string {
	out := map[string]string{}
	for _, part := range strings.Split(osGetenvPromoCodes(), ",") {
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
		out[promoHash(code)] = code
	}
	if promoTestCodesEnabled() {
		out[promoHash(testLifetimeCode)] = testLifetimeCode
		out[promoHash(testPercentCode)] = testPercentCode
	}
	return out
}

func retiredPromoLabel(hash string) string {
	hash = strings.TrimSpace(hash)
	if len(hash) > 8 {
		hash = hash[:8]
	}
	if hash == "" {
		return "Retired code"
	}
	return "Retired code · " + hash
}

func osGetenvPromoCodes() string {
	return strings.TrimSpace(os.Getenv("PIKO_PROMO_CODES"))
}
