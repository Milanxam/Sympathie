package main

import "errors"

// premiumEnabled is the one switch for Premium. Leave it false to hide
// Premium decks, checkout, subscription management, and the higher limits.
// Set it to true and restart the server to turn Premium back on.
const premiumEnabled = false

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

func cardLimit(premium bool) int {
	if premium {
		return premiumCardLimit
	}
	return freeCardLimit
}

func deckIsPremium(deck Deck) bool {
	return premiumDeckIDs[deck.PresetID] || premiumDeckIDs[deck.ID]
}
