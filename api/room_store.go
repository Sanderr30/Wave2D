package main

import (
	"encoding/json"
	"errors"
	"log"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// This format is private. The public question JSON intentionally omits the
// answer key, whereas a restored room must preserve the exact original key.
type savedQuestion struct {
	Question    question
	Correct     int
	Explanation string
}
type savedPoll struct {
	DeckID, Title string
	Revision      int
	Order         []questionName
	Codes         []string
}
type roomSnapshot struct {
	Version                   int
	Code, TeacherToken, Owner string
	RequestID, Fingerprint    string
	ModelID, QuestionID       string
	Questions                 map[string]savedQuestion
	Parameters                map[string]float64
	Expires                   time.Time
	Sequence, Round           int
	Revealed                  bool
	DemoLogin                 bool `json:",omitempty"`
	Poll                      *savedPoll
	People                    []participant
	Choices                   []*int
	History                   []closedRound
}

func (s *classroom) roomPath(code string) string {
	return filepath.Join(s.dir, "room-"+code+".json")
}
func (s *classroom) saveRoom(r *room) error {
	if s.dir == "" {
		return nil
	}
	data := roomSnapshot{
		Version: 1, Code: r.code, TeacherToken: r.teacherToken, Owner: r.owner, RequestID: r.requestID, Fingerprint: r.fingerprint,
		ModelID: r.modelID, QuestionID: r.questionID, Questions: make(map[string]savedQuestion, len(r.questions)),
		Parameters: r.parameters, Expires: r.expires, Sequence: r.sequence, Round: r.round, Revealed: r.revealed, DemoLogin: r.demoLogin,
		People: r.people, Choices: r.answers(), History: r.history,
	}
	if p := r.poll; p != nil {
		data.Poll = &savedPoll{p.id, p.title, p.revision, p.order, p.codes}
	}
	for k, q := range r.questions {
		data.Questions[k] = savedQuestion{q, q.Correct, q.Explanation}
	}
	// Same atomic rename and fsync as the lecture store. No write gets an
	// acknowledgement until the new snapshot has replaced the previous one.
	if err := writeAtomic(s.dir, s.roomPath(r.code), ".saving-room-*", data); err != nil {
		return apiError{503, "Сервер не смог сохранить изменения. Повторите попытку."}
	}
	return nil
}

// Simultaneous joins and votes share one atomic write instead of queueing up
// to 250 fsyncs. The timer starts on the first change and is never extended.
// Readers always see the previous committed state until the write succeeds.
const roomWriteWindow = 5 * time.Millisecond

type roomBatch struct {
	next  room
	ready *sync.Cond
	err   error
}

func (r *room) workingCopy() room {
	next := *r
	next.participants = maps.Clone(r.participants)
	next.joinKeys = maps.Clone(r.joinKeys)
	next.people = slices.Clone(r.people)
	next.history = slices.Clone(r.history)
	if r.poll != nil {
		poll := *r.poll
		poll.unused = maps.Clone(r.poll.unused)
		next.poll = &poll
	}
	return next
}

// Called with s.mu held. Wait releases it so other requests can enter the
// same batch. Each response reflects the order in which update ran.
func (s *classroom) commitUpdate(r *room, action, token string, in command) (any, error) {
	if s.dir == "" {
		return s.update(r, action, token, in)
	}
	b := r.pending
	if b == nil {
		b = &roomBatch{next: r.workingCopy(), ready: sync.NewCond(&s.mu)}
	}
	result, err := s.update(&b.next, action, token, in)
	if r.pending == nil {
		if err != nil || b.next.sequence == r.sequence {
			return result, err
		}
		r.pending = b
		time.AfterFunc(roomWriteWindow, func() { s.flushRoom(r, b) })
	}
	// Even a repeat join may depend on a ticket consumed in this batch.
	for r.pending == b {
		b.ready.Wait()
	}
	if b.err != nil {
		return nil, b.err
	}
	return result, err
}

func (s *classroom) flushRoom(r *room, b *roomBatch) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r.pending = nil
	if s.rooms[r.code] != r || !s.now().Before(r.expires) {
		b.err = errRoomGone
	} else if b.err = s.saveRoom(&b.next); b.err == nil {
		*r = b.next
	}
	b.ready.Broadcast()
}

func (s *classroom) removeRoom(code string) {
	if s.dir != "" {
		if err := os.Remove(s.roomPath(code)); err != nil && !os.IsNotExist(err) {
			log.Print("Wave2D: cannot remove expired room snapshot")
		}
	}
}

var roomFile = regexp.MustCompile(`^room-([A-F0-9]{6})\.json$`)
var ticketCode = regexp.MustCompile(`^[0-9A-F]{12}$`)
var errInvalidRoom = errors.New("invalid classroom snapshot")

func (s *classroom) restoreRooms(dir string) error {
	if dir == "" {
		return nil
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	s.dir = dir
	now := s.now()
	for _, file := range entries {
		if !file.Type().IsRegular() {
			continue
		}
		name := file.Name()
		if strings.HasPrefix(name, ".saving-room-") {
			// The rooms directory is private to one process. A temporary file left by
			// a crash was never acknowledged, so only the atomic target is authoritative.
			if err := os.Remove(filepath.Join(dir, name)); err != nil {
				return err
			}
			continue
		}
		match := roomFile.FindStringSubmatch(name)
		if match == nil {
			continue
		}
		code := match[1]
		info, err := file.Info()
		if err != nil {
			return err
		}
		if info.Size() > 5<<20 {
			log.Print("Wave2D: skipped oversized room snapshot")
			continue
		}
		raw, err := os.ReadFile(s.roomPath(code))
		if err != nil {
			return err
		}
		var data roomSnapshot
		if json.Unmarshal(raw, &data) != nil || data.Version != 1 || data.Expires.IsZero() {
			log.Print("Wave2D: skipped unreadable room snapshot")
			continue
		}
		if !data.Expires.After(now) {
			s.removeRoom(code)
			continue
		}
		if len(s.rooms) >= s.maxRooms || s.restoreRoom(data, code) != nil {
			log.Print("Wave2D: skipped invalid room snapshot")
		}
	}
	return nil
}

func (s *classroom) restoreRoom(d roomSnapshot, code string) error {
	if d.Code != code || !bearer.MatchString("Bearer "+d.TeacherToken) ||
		d.Round < 1 || d.Round > maxRounds || d.Sequence < 0 || len(d.People) > s.maxMembers ||
		d.DemoLogin && d.Owner != "" || len(d.People) != len(d.Choices) || d.Owner != "" && !isuNumber.MatchString(d.Owner) ||
		d.RequestID != "" && (!clientKey.MatchString(d.RequestID) || d.Fingerprint == "" || s.creations[d.RequestID].code != "") {
		return errInvalidRoom
	}
	expected := d.Round - 1
	if d.Revealed {
		expected++
	}
	if len(d.History) != expected || d.Revealed && d.History[expected-1].QuestionID != d.QuestionID {
		return errInvalidRoom
	}
	r := &room{code: code, teacherToken: d.TeacherToken, owner: d.Owner, demoLogin: d.DemoLogin, requestID: d.RequestID, fingerprint: d.Fingerprint,
		modelID: d.ModelID, questionID: d.QuestionID, questions: make(map[string]question),
		parameters: d.Parameters, expires: d.Expires, round: d.Round, sequence: d.Sequence, revealed: d.Revealed,
		people: d.People, history: d.History, joinKeys: make(map[string]string), participants: make(map[string]*int),
	}
	for id, stored := range d.Questions {
		q := stored.Question
		if id != q.ID || q.Prompt == "" || len(q.Options) < 2 || stored.Correct < 0 || stored.Correct >= len(q.Options) {
			return errInvalidRoom
		}
		q.Correct, q.Explanation = stored.Correct, stored.Explanation
		r.questions[id] = q
	}
	if p := d.Poll; p != nil {
		if d.ModelID != "lecture" || len(p.Order) != len(d.Questions) || len(p.Codes) > s.maxMembers {
			return errInvalidRoom
		}
		r.poll = &slidePoll{id: p.DeckID, title: p.Title, revision: p.Revision, order: p.Order, questions: r.questions, codes: p.Codes, unused: make(map[string]bool)}
		for _, q := range p.Order {
			if _, ok := r.questions[q.ID]; !ok {
				return errInvalidRoom
			}
		}
		for _, t := range p.Codes {
			if !ticketCode.MatchString(t) || r.poll.unused[t] {
				return errInvalidRoom
			}
			r.poll.unused[t] = true
		}
	} else if _, ok := s.models[d.ModelID]; !ok {
		return errInvalidRoom
	}

	validChoices := func(id string, answers []*int) bool {
		q, ok := r.questions[id]
		if !ok || len(answers) > len(r.people) {
			return false
		}
		for _, v := range answers {
			if v != nil && (*v < 0 || *v >= len(q.Options)) {
				return false
			}
		}
		return true
	}
	if !validChoices(d.QuestionID, d.Choices) {
		return errInvalidRoom
	}
	for _, round := range d.History {
		if !validChoices(round.QuestionID, round.Answers) {
			return errInvalidRoom
		}
	}
	for index, p := range d.People {
		if !bearer.MatchString("Bearer "+p.Token) || p.Token == r.teacherToken || r.joinKeys[p.joinKey()] != "" {
			return errInvalidRoom
		}
		if _, ok := r.participants[p.Token]; ok {
			return errInvalidRoom
		}
		if d.Owner != "" {
			if p.Demo || !isuNumber.MatchString(p.ISU) || p.Client != "" {
				return errInvalidRoom
			}
		} else if p.ISU != "" || !clientKey.MatchString(p.Client) || d.DemoLogin && !p.Demo {
			return errInvalidRoom
		}
		if r.poll != nil && len(r.poll.codes) > 0 {
			if p.Ticket < 1 || p.Ticket > len(r.poll.codes) {
				return errInvalidRoom
			}
			ticket := r.poll.codes[p.Ticket-1]
			if !r.poll.unused[ticket] {
				return errInvalidRoom
			}
			delete(r.poll.unused, ticket)
		} else if p.Ticket != 0 {
			return errInvalidRoom
		}
		r.joinKeys[p.joinKey()] = p.Token
		r.participants[p.Token] = d.Choices[index]
	}
	if d.RequestID != "" {
		s.creations[d.RequestID] = creation{code, d.Fingerprint}
	}
	s.rooms[code] = r
	return nil
}

// Clear expired rooms even on a server with no visitors.
func (s *classroom) sweepRooms() {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		s.mu.Lock()
		s.expire(s.now())
		s.mu.Unlock()
	}
}
