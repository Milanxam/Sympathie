package main

import (
	"encoding/json"
	"io"
	"net/http"
	"time"
)

// Copies a Pinterest image (i.pinimg.com) onto this server so every phone in
// the room loads it from us, including when the site is on another host.

func handleImageImport(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !importLimit.allow(clientIP(r), 120, time.Minute) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	var body struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil || body.URL == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	data, ext, err := downloadPinImage(r.Context(), body.URL)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "image_rejected"})
		return
	}
	saved, err := saveUpload(data, ext)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save_failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": saved})
}
