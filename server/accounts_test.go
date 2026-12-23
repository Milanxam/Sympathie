package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLoginEmailKeepsReadablePikoCode(t *testing.T) {
	code := "042917"
	text := loginEmailText(code)
	if text != "Your login code is 042917\nIt expires in 10 minutes.\n" {
		t.Fatalf("plain text = %q", text)
	}
	htmlBody := loginEmailHTML(code)
	for _, want := range []string{"Piko", code, "It expires in 10 minutes."} {
		if !strings.Contains(htmlBody, want) {
			t.Fatalf("html missing %q", want)
		}
	}
	if strings.Contains(htmlBody, "<img") {
		t.Fatal("html should stay readable without an image")
	}
	if loginEmailSubject != "Your Piko code" {
		t.Fatalf("subject = %q", loginEmailSubject)
	}
	escaped := loginEmailHTML(`<x>`)
	if strings.Contains(escaped, `<x>`) {
		t.Fatal("html should escape the code")
	}
	if !strings.Contains(escaped, "&lt;x&gt;") {
		t.Fatal("escaped code missing from html")
	}
}

func TestSendResendPostsPikoTextAndHTML(t *testing.T) {
	var got map[string]any
	var auth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s", r.Method)
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("content type = %s", r.Header.Get("Content-Type"))
		}
		auth = r.Header.Get("Authorization")
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read body: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if err := json.Unmarshal(body, &got); err != nil {
			t.Errorf("json: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"test"}`))
	}))
	t.Cleanup(srv.Close)

	prevURL := resendEmailsURL
	resendEmailsURL = srv.URL
	t.Cleanup(func() { resendEmailsURL = prevURL })

	t.Setenv("RESEND_API_KEY", "re_test_key")
	t.Setenv("RESEND_FROM", "Piko <login@example.com>")

	code := "135790"
	if err := sendResend("player@example.com", code); err != nil {
		t.Fatal(err)
	}
	if auth != "Bearer re_test_key" {
		t.Fatal("expected bearer auth")
	}
	if got["from"] != "Piko <login@example.com>" {
		t.Fatalf("from = %v", got["from"])
	}
	if got["subject"] != "Your Piko code" {
		t.Fatalf("subject = %v", got["subject"])
	}
	text, _ := got["text"].(string)
	if text != "Your login code is 135790\nIt expires in 10 minutes.\n" {
		t.Fatalf("text = %q", text)
	}
	htmlBody, _ := got["html"].(string)
	if !strings.Contains(htmlBody, "Piko") || !strings.Contains(htmlBody, code) || !strings.Contains(htmlBody, "It expires in 10 minutes.") {
		t.Fatalf("html = %q", htmlBody)
	}
	to, ok := got["to"].([]any)
	if !ok || len(to) != 1 || to[0] != "player@example.com" {
		t.Fatalf("to = %v", got["to"])
	}
}
