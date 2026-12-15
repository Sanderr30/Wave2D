package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

type control struct {
	Key, Label            string
	Min, Max, Step, Value float64
}

type question struct {
	Experiment  string                     `json:"experiment,omitempty"`
	Parameters  map[string]json.RawMessage `json:"parameters,omitempty"`
	ID          string                     `json:"id"`
	Prompt      string                     `json:"prompt"`
	Options     []string                   `json:"options"`
	Correct     int                        `json:"-"`
	Explanation string                     `json:"-"`
	Text        string                     `json:"text,omitempty"`
	Formula     string                     `json:"formula,omitempty"`
	Extras      []slideExtra               `json:"extras,omitempty"`
}

type catalog struct {
	Lectures    []string
	Visuals     []string
	Experiments []struct {
		ID       string
		Controls []control
	}
	Practice  []practiceSeed
	Search    []lectureSearchEntry
	Workshops []struct {
		ID       string
		Controls []control
	}
	Quizzes []struct {
		ID        string
		Questions []struct {
			ID, Prompt, Explanation string
			Options                 []string
			Correct                 int
		}
	}
}

type model struct {
	controls  map[string]control
	questions map[string]question
}

type room struct {
	code, teacherToken, modelID, questionID string
	parameters                              map[string]float64
	expires                                 time.Time
	sequence, round                         int
	revealed                                bool
	participants                            map[string]*int
	joinKeys                                map[string]string
	poll                                    *slidePoll
	questions                               map[string]question
	owner, requestID, fingerprint           string
	people                                  []participant
	history                                 []closedRound
	pending                                 *roomBatch
}

type creation struct {
	code, fingerprint string
}

type settings struct {
	identityKey    string
	origins        map[string]bool
	trustedProxies []netip.Prefix
	now            func() time.Time
	ttl            time.Duration
	maxRooms       int
	maxMembers     int
}

type classroom struct {
	mu        sync.Mutex
	dir       string
	models    map[string]model
	rooms     map[string]*room
	creations map[string]creation
	creators  map[string][]time.Time
	settings
}

func newClassroom(c catalog, cfg settings) *classroom {
	if cfg.now == nil {
		cfg.now = time.Now
	}
	if cfg.ttl == 0 {
		cfg.ttl = 2 * time.Hour
	}
	if cfg.maxRooms == 0 {
		cfg.maxRooms = 50
	}
	if cfg.maxMembers == 0 {
		cfg.maxMembers = 250
	}
	models := make(map[string]model)
	for _, workshop := range c.Workshops {
		m := model{make(map[string]control), make(map[string]question)}
		for _, knob := range workshop.Controls {
			m.controls[knob.Key] = knob
		}
		models[workshop.ID] = m
	}
	for _, quiz := range c.Quizzes {
		if m, ok := models[quiz.ID]; ok {
			for _, q := range quiz.Questions {
				m.questions[q.ID] = question{ID: q.ID, Prompt: q.Prompt, Options: q.Options, Correct: q.Correct, Explanation: q.Explanation}
			}
		}
	}
	return &classroom{
		models: models, settings: cfg, rooms: make(map[string]*room),
		creations: make(map[string]creation), creators: make(map[string][]time.Time),
	}
}

type apiError struct {
	status  int
	message string
}

func (e apiError) Error() string { return e.message }

var errRoomGone = apiError{404, "Комната не найдена или время занятия истекло."}

type command struct {
	identity   identity
	ModelID    string                     `json:"modelId"`
	QuestionID string                     `json:"questionId"`
	Parameters map[string]json.RawMessage `json:"parameters"`
	RequestID  *string                    `json:"requestId"`
	ClientID   string                     `json:"clientId"`
	Ticket     string                     `json:"ticket"`
	Round      int                        `json:"round"`
	Choice     *int                       `json:"choice"`
	Action     string                     `json:"action"`
}

var (
	clientKey = regexp.MustCompile(`^[a-zA-Z0-9-]{20,80}$`)
	bearer    = regexp.MustCompile(`^Bearer ([a-f0-9]{64})$`)
	roomPath  = regexp.MustCompile(`^/api/classroom/rooms/([A-F0-9]{6})(?:/(join|answer|action|results))?$`)
)

func randomHex(size int) string {
	b := make([]byte, size)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func (m model) parameters(input map[string]json.RawMessage) (map[string]float64, error) {
	if input == nil {
		return nil, apiError{400, "Нужны параметры установки."}
	}
	for key := range input {
		if _, ok := m.controls[key]; !ok {
			return nil, apiError{400, "Неизвестный параметр."}
		}
	}
	out := make(map[string]float64, len(m.controls))
	for key, knob := range m.controls {
		if raw, ok := input[key]; ok {
			var value *float64
			if err := json.Unmarshal(raw, &value); err != nil || value == nil {
				return nil, apiError{400, "Недопустимое значение: " + knob.Label + "."}
			}
			ticks := (*value - knob.Min) / knob.Step
			if *value < knob.Min || *value > knob.Max || math.Abs(ticks-math.Round(ticks)) > 1e-6 {
				return nil, apiError{400, "Недопустимое значение: " + knob.Label + "."}
			}
			out[key] = *value
		} else {
			out[key] = knob.Value
		}
	}
	return out, nil
}

func (s *classroom) view(r *room, token string) map[string]any {
	q := r.questions[r.questionID]
	role := "observer"
	choice, joined := r.participants[token]
	teacher := subtle.ConstantTimeCompare([]byte(token), []byte(r.teacherToken)) == 1
	if teacher {
		role = "teacher"
	} else if joined {
		role = "participant"
	}
	counts := make([]int, len(q.Options))
	answered := 0
	for _, answer := range r.participants {
		if answer != nil {
			counts[*answer]++
			answered++
		}
	}
	phase := "open"
	if r.revealed {
		phase = "revealed"
	}
	out := map[string]any{
		"version": 1, "sequence": r.sequence, "role": role, "code": r.code,
		"modelId": r.modelID, "parameters": r.parameters, "round": r.round,
		"phase": phase, "question": q, "participants": len(r.participants),
		"answered": answered, "expiresAt": r.expires.UnixMilli(),
	}
	if r.owner != "" {
		out["identified"] = true
	}
	if joined {
		out["ownChoice"] = choice
		if r.revealed && choice != nil {
			out["isCorrect"] = *choice == q.Correct
		}
	}
	if r.poll != nil {
		out["title"] = r.poll.title
		out["ticketRequired"] = len(r.poll.codes) > 0
		if teacher {
			out["questions"] = r.poll.order
			out["tickets"] = r.poll.codes
		}
	}
	if teacher || r.revealed {
		out["counts"] = counts
	}
	if r.revealed {
		out["correct"], out["explanation"] = q.Correct, q.Explanation
	}
	return out
}

func (s *classroom) expire(now time.Time) {
	for code, r := range s.rooms {
		if !now.Before(r.expires) {
			s.removeRoom(code)
			delete(s.rooms, code)
		}
	}
	for key, entry := range s.creations {
		if s.rooms[entry.code] == nil {
			delete(s.creations, key)
		}
	}
}

func (s *classroom) create(in command, peer string, now time.Time, poll *slidePoll) (any, error) {
	cutoff := now.Add(-time.Minute)
	for key, attempts := range s.creators {
		if !attempts[len(attempts)-1].After(cutoff) {
			delete(s.creators, key)
		}
	}
	attempts := s.creators[peer]
	for len(attempts) > 0 && !attempts[0].After(cutoff) {
		attempts = attempts[1:]
	}
	if len(attempts) >= 10 || (len(attempts) == 0 && len(s.creators) >= 2048) {
		return nil, apiError{429, "Слишком частое создание комнат."}
	}
	s.creators[peer] = append(attempts, now)
	m, ok := s.models[in.ModelID]
	if poll != nil {
		m, ok = model{questions: poll.questions}, true
	}
	if !ok {
		return nil, apiError{400, "Неизвестная установка."}
	}
	if _, ok := m.questions[in.QuestionID]; !ok {
		return nil, apiError{400, "Вопрос не относится к этой установке."}
	}
	params, err := m.parameters(in.Parameters)
	if err != nil {
		return nil, err
	}
	result := func(r *room) any {
		return map[string]any{"code": r.code, "teacherToken": r.teacherToken, "room": s.view(r, r.teacherToken)}
	}
	owner := ""
	if in.identity.lecturer {
		owner = in.identity.isu
	}
	var signature string
	if in.RequestID != nil {
		if !clientKey.MatchString(*in.RequestID) {
			return nil, apiError{400, "Некорректный идентификатор запроса."}
		}
		fields := []any{in.ModelID, in.QuestionID, params, owner}
		if poll != nil {
			fields = append(fields, poll.id, poll.revision, poll.digest, len(poll.codes))
		}
		fingerprint, err := json.Marshal(fields)
		if err != nil {
			return nil, err
		}
		signature = string(fingerprint)
		if prior, ok := s.creations[*in.RequestID]; ok {
			if prior.fingerprint != signature {
				return nil, apiError{409, "Комната уже создана с другими условиями."}
			}
			return result(s.rooms[prior.code]), nil
		}
	}
	if len(s.rooms) >= s.maxRooms {
		return nil, apiError{429, "Слишком много активных комнат. Попробуйте позже."}
	}
	code := strings.ToUpper(randomHex(3))
	for s.rooms[code] != nil {
		code = strings.ToUpper(randomHex(3))
	}
	r := &room{
		poll: poll, owner: owner, questions: m.questions,
		code: code, teacherToken: randomHex(32), modelID: in.ModelID, questionID: in.QuestionID,
		parameters: params, expires: now.Add(s.ttl), round: 1,
		participants: make(map[string]*int), joinKeys: make(map[string]string),
	}
	if in.RequestID != nil {
		r.requestID = *in.RequestID
		r.fingerprint = signature
	}
	if err := s.saveRoom(r); err != nil {
		return nil, err
	}
	s.rooms[code] = r
	if in.RequestID != nil {
		s.creations[*in.RequestID] = creation{code, signature}
	}
	return result(r), nil
}

func (s *classroom) update(r *room, action, token string, in command) (any, error) {
	m := s.models[r.modelID]
	m.questions = r.questions
	switch action {
	case "join":
		if !clientKey.MatchString(in.ClientID) {
			return nil, apiError{400, "Нужен идентификатор браузера."}
		}
		person := participant{Client: in.ClientID}
		if r.owner != "" {
			if in.identity.isu == "" {
				return nil, apiError{403, "Для участия войдите через ITMO ID."}
			}
			person.ISU = in.identity.isu
			person.Client = ""
		}
		key := person.joinKey()
		p := r.joinKeys[key]
		if p == "" {
			if len(r.participants) >= s.maxMembers {
				return nil, apiError{429, "В комнате достигнут предел участников."}
			}
			if r.poll != nil && len(r.poll.codes) > 0 {
				ticket := strings.ToUpper(strings.TrimSpace(in.Ticket))
				if !r.poll.unused[ticket] {
					return nil, apiError{403, "Код неверный или уже использован."}
				}
				for i, v := range r.poll.codes {
					if ticket == v {
						person.Ticket = i + 1
						break
					}
				}
				delete(r.poll.unused, ticket)
			}
			p = randomHex(32)
			person.Token = p
			r.people = append(r.people, person)
			r.joinKeys[key], r.participants[p] = p, nil
			r.sequence++
		}
		return map[string]any{"participantToken": p, "room": s.view(r, p)}, nil
	case "answer":
		if _, ok := r.participants[token]; !ok {
			return nil, apiError{403, "Нужно заново войти в комнату."}
		}
		if in.Round != r.round || r.revealed {
			return nil, apiError{409, "Вопрос изменился или голосование уже закрыто."}
		}
		if in.Choice == nil || *in.Choice < 0 || *in.Choice >= len(m.questions[r.questionID].Options) {
			return nil, apiError{400, "Выберите один из ответов."}
		}
		if previous := r.participants[token]; previous != nil && *previous == *in.Choice {
			return s.view(r, token), nil
		}
		r.participants[token] = in.Choice
	case "action":
		if subtle.ConstantTimeCompare([]byte(token), []byte(r.teacherToken)) != 1 {
			return nil, apiError{403, "Эта команда доступна только преподавателю."}
		}
		if in.Round != r.round {
			return nil, apiError{409, "Комната перешла к следующему вопросу."}
		}
		switch in.Action {
		case "reveal":
			if r.revealed {
				return s.view(r, token), nil
			}
			r.closeRound()
		case "next":
			if r.poll != nil && !r.revealed {
				return nil, apiError{409, "Сначала закройте голосование."}
			}
			if r.round >= maxRounds {
				return nil, apiError{409, "Достигнут предел вопросов. Скачайте результаты и откройте новую комнату."}
			}
			if _, ok := m.questions[in.QuestionID]; !ok {
				return nil, apiError{400, "Вопрос не относится к этой установке."}
			}
			if in.Parameters != nil {
				params, err := m.parameters(in.Parameters)
				if err != nil {
					return nil, err
				}
				r.parameters = params
			}
			if !r.revealed {
				r.closeRound()
			}
			r.questionID, r.revealed = in.QuestionID, false
			r.round++
			for p := range r.participants {
				r.participants[p] = nil
			}
		default:
			return nil, apiError{400, "Неизвестная команда."}
		}
	}
	r.sequence++
	return s.view(r, token), nil
}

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
	if err == nil {
		for _, proxy := range s.trustedProxies {
			if proxy.Contains(ip) {
				if client, err := netip.ParseAddr(r.Header.Get("X-Real-IP")); err == nil {
					return client.String()
				}
			}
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
		result, err := s.create(in, s.peer(r), now, nil)
		return 201, result, err
	}
	room := s.rooms[match[1]]
	if room == nil {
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
