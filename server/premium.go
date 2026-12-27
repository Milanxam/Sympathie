package main

import "errors"

// premiumEnabled is the one switch for Premium. Set it to false to hide
// Premium decks, checkout, subscription management, and the higher limits.
// Set it to true and restart the server to turn Premium on.
const premiumEnabled = true

// Prototype limits. Free rooms stay small; premium raises both caps.
const (
	freePlayerLimit        = 6
	premiumPlayerLimit     = 16
	freeDeckLimit          = 3
	premiumDeckLimit       = 30
	freeCustomDeckCards    = 100
	premiumCustomDeckCards = 250
)

var errDeckLimit = errors.New("deck limit")
var errCardLimit = errors.New("card limit")

var premiumDeckIDs = map[string]bool{
	"night-out":  true,
	"dream-jobs": true,
	"travel":     true,
}

func playerLimit(premium bool) int {
	if premium {
		return premiumPlayerLimit
	}
	return freePlayerLimit
}

func customDeckCardLimit(premium bool) int {
	if premiumEnabled && premium {
		return premiumCustomDeckCards
	}
	return freeCustomDeckCards
}

var builtinDeckIDs = map[string]bool{
	"animals":         true,
	"lobby-people":    true,
	"food":            true,
	"countries":       true,
	"powers":          true,
	"good-situations": true,
	"bad-situations":  true,
	"night-out":       true,
	"dream-jobs":      true,
	"travel":          true,
	"weekend":         true,
	"breakfast":       true,
	"places":          true,
}

func deckIsBuiltin(deck Deck) bool {
	return builtinDeckIDs[deck.ID] || builtinDeckIDs[deck.PresetID]
}

func deckCardCap(deck Deck, premium bool) int {
	if deckIsBuiltin(deck) {
		return maxDeckCards
	}
	return customDeckCardLimit(premium)
}

func clipDeckCards(deck Deck, premium bool) Deck {
	cap := deckCardCap(deck, premium)
	if len(deck.Cards) > cap {
		deck.Cards = append([]Card(nil), deck.Cards[:cap]...)
	}
	return deck
}

func deckIsPremium(deck Deck) bool {
	return premiumDeckIDs[deck.PresetID] || premiumDeckIDs[deck.ID]
}
