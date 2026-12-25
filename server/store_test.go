package main

import (
	"fmt"
	"path/filepath"
	"testing"
)

func TestFreeDeckStopsAtOneHundredCards(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	user, err := st.ensureUser("cards@example.com")
	if err != nil {
		t.Fatal(err)
	}
	cards := make([]Card, freeCardLimit+1)
	for i := range cards {
		cards[i] = Card{ID: "card" + string(rune('a'+i%26)) + string(rune('a'+i/26)), Type: "emoji", Emoji: "🍕", Label: "Pizza"}
	}
	if _, err := st.saveDeck(user, "big", "Big", "", cards); err != errDeckSize {
		t.Fatalf("expected deck size, got %v", err)
	}
	if err := st.setPremium(user.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.saveDeck(user, "big", "Big", "", cards); err != nil {
		t.Fatal(err)
	}
}

func TestFreeDeckLimitStopsNewSaves(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	user, err := st.ensureUser("limit@example.com")
	if err != nil {
		t.Fatal(err)
	}
	cards := []Card{
		{ID: "card0001", Type: "emoji", Emoji: "🍕", Label: "Pizza"},
		{ID: "card0002", Type: "emoji", Emoji: "🌮", Label: "Taco"},
		{ID: "card0003", Type: "emoji", Emoji: "🍣", Label: "Sushi"},
		{ID: "card0004", Type: "emoji", Emoji: "🥗", Label: "Salad"},
		{ID: "card0005", Type: "emoji", Emoji: "🍜", Label: "Ramen"},
	}
	for i := 0; i < freeDeckLimit; i++ {
		if _, err := st.saveDeck(user, "deck"+string(rune('a'+i)), "Deck", "", cards); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := st.saveDeck(user, "deck-extra", "Extra", "", cards); err != errDeckLimit {
		t.Fatalf("expected deck limit, got %v", err)
	}
	if err := st.setPremium(user.ID); err != nil {
		t.Fatal(err)
	}
	_, err = st.saveDeck(user, "deck-extra", "Extra", "", cards)
	if premiumEnabled {
		if err != nil {
			t.Fatal(err)
		}
		return
	}
	if err != errDeckLimit {
		t.Fatalf("premium is hidden, so the free deck limit should stay, got %v", err)
	}
}

func TestSaveAndListDeck(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })

	user, err := st.ensureUser("host@example.com")
	if err != nil {
		t.Fatal(err)
	}
	guest, err := st.ensureUser("guest@example.com")
	if err != nil {
		t.Fatal(err)
	}

	cards := []Card{
		{ID: "card0001", Type: "emoji", Emoji: "🍕", Label: "Pizza"},
		{ID: "card0002", Type: "emoji", Emoji: "🌮", Label: "Taco"},
		{ID: "card0003", Type: "emoji", Emoji: "🍣", Label: "Sushi"},
		{ID: "card0004", Type: "emoji", Emoji: "🥗", Label: "Salad"},
		{ID: "card0005", Type: "emoji", Emoji: "🍜", Label: "Ramen"},
	}
	saved, err := st.saveDeck(user, "food-client", "Food", "", cards)
	if err != nil {
		t.Fatal(err)
	}
	again, err := st.saveDeck(user, "food-client", "Food again", "", cards)
	if err != nil {
		t.Fatal(err)
	}
	if again.ID != saved.ID {
		t.Fatalf("resave created %s, want %s", again.ID, saved.ID)
	}
	if err != nil {
		t.Fatal(err)
	}
	if err := st.shareDeck(user, saved.ID, guest.Email); err != nil {
		t.Fatal(err)
	}

	mine, err := st.listDecks(user)
	if err != nil {
		t.Fatal(err)
	}
	if len(mine) != 1 || mine[0].Name != "Food again" || !mine[0].Mine {
		t.Fatalf("owner list: %+v", mine)
	}
	if len(mine[0].SharedWith) != 1 || mine[0].SharedWith[0] != guest.Email {
		t.Fatalf("shares: %+v", mine[0].SharedWith)
	}

	shared, err := st.listDecks(guest)
	if err != nil {
		t.Fatal(err)
	}
	if len(shared) != 1 || shared[0].Mine || shared[0].ID != saved.ID {
		t.Fatalf("guest list: %+v", shared)
	}
}

func TestDeleteUserRemovesAccountAndDecks(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })

	user, err := st.ensureUser("gone@example.com")
	if err != nil {
		t.Fatal(err)
	}
	cards := []Card{
		{ID: "card0001", Type: "emoji", Emoji: "🍕", Label: "Pizza"},
		{ID: "card0002", Type: "emoji", Emoji: "🌮", Label: "Taco"},
		{ID: "card0003", Type: "emoji", Emoji: "🍣", Label: "Sushi"},
		{ID: "card0004", Type: "emoji", Emoji: "🥗", Label: "Salad"},
		{ID: "card0005", Type: "emoji", Emoji: "🍜", Label: "Ramen"},
	}
	if _, err := st.saveDeck(user, "gone-client", "Gone", "", cards); err != nil {
		t.Fatal(err)
	}
	if err := st.deleteUser(user); err != nil {
		t.Fatal(err)
	}
	if _, err := st.ensureUser("gone@example.com"); err != nil {
		t.Fatal(err)
	}
	again, err := st.ensureUser("gone@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if again.ID == user.ID {
		t.Fatal("deleted user id was reused unexpectedly")
	}
	decks, err := st.listDecks(again)
	if err != nil {
		t.Fatal(err)
	}
	if len(decks) != 0 {
		t.Fatalf("deleted account still has decks: %+v", decks)
	}
}

func TestDeleteDeckByClientID(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	user, err := st.ensureUser("delete@example.com")
	if err != nil {
		t.Fatal(err)
	}
	other, err := st.ensureUser("other@example.com")
	if err != nil {
		t.Fatal(err)
	}
	cards := []Card{
		{ID: "card0001", Type: "emoji", Emoji: "🍕", Label: "Pizza"},
		{ID: "card0002", Type: "emoji", Emoji: "🌮", Label: "Taco"},
		{ID: "card0003", Type: "emoji", Emoji: "🍣", Label: "Sushi"},
		{ID: "card0004", Type: "emoji", Emoji: "🥗", Label: "Salad"},
		{ID: "card0005", Type: "emoji", Emoji: "🍜", Label: "Ramen"},
	}
	saved, err := st.saveDeck(user, "deck_abc123_1", "Party snacks", "", cards)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.deleteDeck(other, saved.ClientID); err == nil {
		t.Fatal("another account should not delete this deck")
	}
	if err := st.deleteDeck(user, "deck_abc123_1"); err != nil {
		t.Fatal(err)
	}
	decks, err := st.listDecks(user)
	if err != nil {
		t.Fatal(err)
	}
	if len(decks) != 0 {
		t.Fatalf("deleted deck still listed: %+v", decks)
	}
}

func TestSaveDeckKeepsCountryFlagCount(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenStore(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	user, err := st.ensureUser("flags@example.com")
	if err != nil {
		t.Fatal(err)
	}
	cards := make([]Card, 260)
	for i := range cards {
		cards[i] = Card{ID: fmt.Sprintf("flag%04d", i), Type: "emoji", Emoji: "🏳️", Label: "Country"}
	}
	saved, err := st.saveDeckPreset(user, "countries-client", "Countries", "", "countries", cards)
	if err != nil {
		t.Fatal(err)
	}
	if len(saved.Cards) != 260 {
		t.Fatalf("saved %d cards, want 260", len(saved.Cards))
	}
}
