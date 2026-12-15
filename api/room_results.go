package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"regexp"
)

const maxRounds = 200

var isuNumber = regexp.MustCompile(`^[0-9]{5,10}$`)

type identity struct {
	isu      string
	lecturer bool
}

// Only the site's authenticated gateway may assert a role or an ISU number.
// An untrusted poll creator must never be able to solicit verified identities.
func (s *classroom) identityFor(r *http.Request) identity {
	if s.identityKey == "" {
		return identity{}
	}
	got := sha256.Sum256([]byte(r.Header.Get("X-Wave2D-Identity-Key")))
	want := sha256.Sum256([]byte(s.identityKey))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		return identity{}
	}
	isu := r.Header.Get("X-Wave2D-ISU")
	if !isuNumber.MatchString(isu) {
		return identity{}
	}
	role := r.Header.Get("X-Wave2D-Role")
	return identity{isu, role == "teacher" || role == "admin"}
}

type participant struct {
	Token  string
	Client string `json:",omitempty"`
	ISU    string `json:",omitempty"`
	Ticket int    `json:",omitempty"`
}

func (p participant) joinKey() string {
	if p.ISU != "" {
		return "isu:" + p.ISU
	}
	return p.Client
}

func (r *room) matchesIdentity(token string, id identity) bool {
	if r.owner == "" || token == "" {
		return true
	}
	if subtle.ConstantTimeCompare([]byte(token), []byte(r.teacherToken)) == 1 {
		return id.lecturer && r.owner == id.isu
	}
	if _, ok := r.participants[token]; ok {
		return id.isu != "" && r.joinKeys["isu:"+id.isu] == token
	}
	return true // Unrecognized tokens have no more privileges than an observer.
}

type closedRound struct {
	QuestionID string
	Answers    []*int
}

// The roster only grows. Keeping the length at close distinguishes a missed
// question from a student who joined the class in a later round.
func (r *room) answers() []*int {
	out := make([]*int, len(r.people))
	for i, p := range r.people {
		out[i] = r.participants[p.Token]
	}
	return out
}

func (r *room) closeRound() {
	r.history = append(r.history, closedRound{r.questionID, r.answers()})
	r.revealed = true
}

type resultMember struct {
	Number int    `json:"number"`
	ISU    string `json:"isu,omitempty"`
	Ticket int    `json:"ticket,omitempty"`
}
type resultRound struct {
	Round   int      `json:"round"`
	Prompt  string   `json:"prompt"`
	Options []string `json:"options"`
	Correct int      `json:"correct"`
	Answers []*int   `json:"answers"`
}
type roomResults struct {
	People []resultMember `json:"people"`
	Rounds []resultRound  `json:"rounds"`
}

func (r *room) results(token string) (any, error) {
	if subtle.ConstantTimeCompare([]byte(token), []byte(r.teacherToken)) != 1 {
		return nil, apiError{403, "Результаты доступны только ведущему этой комнаты."}
	}
	if len(r.history) == 0 {
		return nil, apiError{409, "Сначала закройте голосование."}
	}
	out := roomResults{make([]resultMember, len(r.people)), make([]resultRound, len(r.history))}
	for i, p := range r.people {
		out.People[i] = resultMember{i + 1, p.ISU, p.Ticket}
	}
	for i, round := range r.history {
		q := r.questions[round.QuestionID]
		out.Rounds[i] = resultRound{i + 1, q.Prompt, q.Options, q.Correct, round.Answers}
	}
	return out, nil
}
