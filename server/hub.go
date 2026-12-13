package main

import (
	"sync"
)

// Hub maps join codes to running Room goroutines. It is the ONLY place that
// uses a mutex on shared state; each Room owns its own state on its own
// goroutine, so game logic stays mutex-free.
type Hub struct {
	mu    sync.Mutex
	rooms map[string]*Room
}

func NewHub() *Hub {
	return &Hub{rooms: make(map[string]*Room)}
}

func (h *Hub) Run() {} // reserved for future global tasks

// GetOrCreate returns the live room for code, creating (and starting) it if needed.
// A room that has already shut down is replaced so a late reconnect can't block
// forever on a goroutine that has exited.
func (h *Hub) GetOrCreate(code string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()
	if r, ok := h.rooms[code]; ok && !r.isClosed() {
		return r
	}
	var r *Room
	r = NewRoom(code, func() {
		h.mu.Lock()
		if h.rooms[code] == r {
			delete(h.rooms, code)
		}
		h.mu.Unlock()
	})
	h.rooms[code] = r
	go r.Run()
	return r
}

// Connect registers c on the room for code, retrying if that room shuts down
// in the gap between lookup and register.
func (h *Hub) Connect(code string, c *Client) {
	for {
		room := h.GetOrCreate(code)
		c.room = room
		select {
		case <-room.closed:
			continue
		case room.register <- c:
			return
		}
	}
}
