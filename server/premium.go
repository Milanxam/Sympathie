package main

import "errors"

// Prototype limits. Free rooms stay small; premium raises both caps.
const (
	freePlayerLimit    = 6
	premiumPlayerLimit = 16
	freeDeckLimit      = 3
	premiumDeckLimit   = 30
)

var errDeckLimit = errors.New("deck limit")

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

func deckIsPremium(deck Deck) bool {
	return premiumDeckIDs[deck.PresetID] || premiumDeckIDs[deck.ID]
}
