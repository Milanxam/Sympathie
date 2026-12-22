package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestClientIPUsesForwardedAddressOnlyBehindProxy(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	req.RemoteAddr = "10.0.0.8:443"
	req.Header.Set("CF-Connecting-IP", "203.0.113.9")
	req.Header.Set("X-Forwarded-For", "198.51.100.4, 10.0.0.8")

	t.Setenv("RENDER", "")
	t.Setenv("TRUST_PROXY", "")
	if got := clientIP(req); got != "10.0.0.8" {
		t.Fatalf("direct request used %q", got)
	}

	t.Setenv("RENDER", "true")
	if got := clientIP(req); got != "203.0.113.9" {
		t.Fatalf("proxied request used %q", got)
	}
}

func TestWildcardOriginIgnoredOnRender(t *testing.T) {
	t.Setenv("RENDER", "true")
	if originAllowed("https://evil.example", []string{"*"}) {
		t.Fatal("wildcard origin should be ignored on Render")
	}
	t.Setenv("RENDER", "")
	if !originAllowed("https://evil.example", []string{"*"}) {
		t.Fatal("wildcard origin should still work off Render")
	}
}
