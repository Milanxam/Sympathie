package main

import "errors"

// premiumEnabled is the one switch for Premium. Set it to false to hide
// Premium decks, checkout, subscription management, and the higher limits.
// Set it to true and restart the server to turn Premium on.
const premiumEnabled = true

// Prototype limits. Free rooms stay small; premium raises both caps.
const (
	freePlayerLimit    = 8
	premiumPlayerLimit = 16
	freeDeckLimit      = 4
	premiumDeckLimit   = 30
	freeCardLimit      = 100
	premiumCardLimit   = 250
)

var errDeckLimit = errors.New("deck limit")
var errDeckSize = errors.New("deck size")

var premiumDeckIDs = map[string]bool{
	"night-out":     true,
	"dream-jobs":    true,
	"travel":        true,
	"couture-shoes": true,
}

func playerLimit(premium bool) int {
	if premium {
		return premiumPlayerLimit
	}
	return freePlayerLimit
}

func cardLimit(premium bool) int {
	if premium {
		return premiumCardLimit
	}
	return freeCardLimit
}

// The ready-made Countries deck keeps every flag, which is more than the
// custom-deck limits. Other decks still stop at the free or Pro card limit.
func deckCardCap(premium bool, presetID, deckID string) int {
	if presetID == "countries" || deckID == "countries" {
		return maxDeckCards
	}
	return cardLimit(premium)
}

func deckIsPremium(deck Deck) bool {
	return premiumDeckIDs[deck.PresetID] || premiumDeckIDs[deck.ID]
}
