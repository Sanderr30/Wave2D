package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
)

func requestOrigin(value string) (*url.URL, bool) {
	u, err := url.Parse(value)
	ok := err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" &&
		u.User == nil && u.String() == u.Scheme+"://"+u.Host
	return u, ok
}

func (s *classroom) cors(w http.ResponseWriter, r *http.Request) error {
	w.Header().Add("Vary", "Origin")
	origin := r.Header.Get("Origin")
	if origin == "" {
		if r.Method == http.MethodOptions {
			return apiError{400, "Нужен Origin для предварительного запроса."}
		}
		return nil
	}
	parsed, valid := requestOrigin(origin)
	// Reverse proxies preserve the public authority; TLS may terminate before Go.
	if !valid || (!strings.EqualFold(parsed.Host, r.Host) && !s.origins[origin]) {
		return apiError{403, "Этот адрес сайта не разрешён для голосования."}
	}
	w.Header().Set("Access-Control-Allow-Origin", origin)
	if r.Method == http.MethodOptions {
		w.Header().Add("Vary", "Access-Control-Request-Method")
		w.Header().Add("Vary", "Access-Control-Request-Headers")
		method := r.Header.Get("Access-Control-Request-Method")
		if method != http.MethodGet && method != http.MethodPost {
			return apiError{405, "Метод не поддерживается."}
		}
		for _, header := range strings.Split(r.Header.Get("Access-Control-Request-Headers"), ",") {
			switch strings.ToLower(strings.TrimSpace(header)) {
			case "", "accept", "content-type", "authorization":
			default:
				return apiError{403, "Заголовок запроса не разрешён."}
			}
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, Authorization")
		w.Header().Set("Access-Control-Max-Age", "600")
	}
	return nil
}

func (s *classroom) peer(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	ip, err := netip.ParseAddr(host)
	if err == nil && s.trustsProxy(ip) {
		if client, err := netip.ParseAddr(r.Header.Get("X-Real-IP")); err == nil {
			return client.String()
		}
	}
	return host
}

func readCommand(w http.ResponseWriter, r *http.Request) (command, error) {
	var in command
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		return in, apiError{415, "Требуется JSON."}
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16<<10))
	var limit *http.MaxBytesError
	if errors.As(err, &limit) {
		return in, apiError{413, "Слишком большой запрос."}
	}
	if err != nil {
		return in, apiError{400, "Не удалось прочитать запрос."}
	}
	trimmed := strings.TrimSpace(string(body))
	decoder := json.NewDecoder(strings.NewReader(trimmed))
	decoder.DisallowUnknownFields()
	if !strings.HasPrefix(trimmed, "{") || decoder.Decode(&in) != nil || decoder.Decode(new(any)) != io.EOF {
		return in, apiError{400, "Некорректный объект JSON."}
	}
	return in, nil
}

func sendJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func (s *classroom) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	status, value, err := s.handle(w, r)
	var failure apiError
	if errors.As(err, &failure) {
		sendJSON(w, failure.status, map[string]string{"error": failure.message})
	} else if err != nil {
		sendJSON(w, 500, map[string]string{"error": "Сервис временно недоступен."})
	} else if status == http.StatusNoContent {
		w.WriteHeader(status)
	} else {
		sendJSON(w, status, value)
	}
}

func (s *classroom) handle(w http.ResponseWriter, r *http.Request) (int, any, error) {
	if err := s.cors(w, r); err != nil {
		return 0, nil, err
	}
	match := roomPath.FindStringSubmatch(r.URL.Path)
	isStatus := r.URL.Path == "/api/classroom/status"
	isCreate := r.URL.Path == "/api/classroom/rooms"
	if !isStatus && !isCreate && match == nil {
		return 0, nil, apiError{404, "Адрес не найден."}
	}
	want := http.MethodGet
	if isCreate || (match != nil && match[2] != "" && match[2] != "results") {
		want = http.MethodPost
	}
	if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") == want {
		return http.StatusNoContent, nil, nil
	}
	if r.Method != want {
		w.Header().Set("Allow", want+", OPTIONS")
		return 0, nil, apiError{405, "Метод не поддерживается."}
	}
	if isStatus {
		return 200, map[string]any{"version": 1, "available": true}, nil
	}
	var in command
	if want == http.MethodPost {
		var err error
		if in, err = readCommand(w, r); err != nil {
			return 0, nil, err
		}
	}
	token := ""
	if auth := bearer.FindStringSubmatch(r.Header.Get("Authorization")); auth != nil {
		token = auth[1]
	}
	in.identity = s.identityFor(r)
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	s.expire(now)
	if isCreate {
		if !in.identity.lecturer {
			return 0, nil, presenterOnly
		}
		result, err := s.create(in, s.peer(r), now, nil)
		return 201, result, err
	}
	room := s.rooms[match[1]]
	if room == nil || room.demoLogin && !s.mockITMO {
		return 0, nil, errRoomGone
	}
	if !room.matchesIdentity(token, in.identity) {
		return 0, nil, apiError{403, "Для этой комнаты войдите в прежнюю учётную запись ITMO ID."}
	}
	if match[2] == "results" {
		report, err := room.results(token)
		return 200, report, err
	}
	if want == http.MethodGet {
		return 200, s.view(room, token), nil
	}
	result, err := s.commitUpdate(room, match[2], token, in)
	if match[2] == "join" {
		return 201, result, err
	}
	return 200, result, err
}

func parseSettings(origins, proxies string) (settings, error) {
	cfg := settings{origins: make(map[string]bool)}
	for value := range strings.SplitSeq(origins, ",") {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if _, valid := requestOrigin(value); !valid {
			return cfg, fmt.Errorf("invalid CLASSROOM_ALLOWED_ORIGINS entry %q", value)
		}
		cfg.origins[value] = true
	}
	for value := range strings.SplitSeq(proxies, ",") {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		prefix, err := netip.ParsePrefix(value)
		if err != nil {
			return cfg, fmt.Errorf("invalid CLASSROOM_TRUSTED_PROXIES entry %q", value)
		}
		cfg.trustedProxies = append(cfg.trustedProxies, prefix)
	}
	return cfg, nil
}
