package main

import "testing"

func TestNativeOriginsAllowed(t *testing.T) {
	allowed := []string{"https://sympathie.vercel.app"}
	for _, origin := range []string{
		"capacitor://localhost",
		"ionic://localhost",
		"https://localhost",
		"http://localhost",
		"http://localhost:5173",
		"https://sympathie.vercel.app",
	} {
		if !originAllowed(origin, allowed) {
			t.Fatalf("origin %s should be allowed", origin)
		}
	}
	if originAllowed("https://evil.example", allowed) {
		t.Fatal("foreign origin should be blocked")
	}
}
