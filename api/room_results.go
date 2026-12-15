package main

import (
	"crypto/subtle"
	"strconv"
)

const maxRounds = 200

type participant struct {
	Token  string
	Demo   bool   `json:",omitempty"`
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
	if token == "" {
		return true
	}
	if subtle.ConstantTimeCompare([]byte(token), []byte(r.teacherToken)) == 1 {
		return id.lecturer && r.owner == id.isu
	}
	if _, ok := r.participants[token]; ok && r.owner != "" {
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

// Synthetic numbers are scoped to one immutable roster. They cannot be supplied
// by the client, identify a real person or grant access to any other endpoint.
func demoNumber(index int) string { return strconv.Itoa(900001 + index) }

type resultMember struct {
	DemoISU string `json:"demoIsu,omitempty"`
	Number  int    `json:"number"`
	ISU     string `json:"isu,omitempty"`
	Ticket  int    `json:"ticket,omitempty"`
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
		out.People[i] = resultMember{Number: i + 1, ISU: p.ISU, Ticket: p.Ticket}
		if p.Demo {
			out.People[i].DemoISU = demoNumber(i)
		}
	}
	for i, round := range r.history {
		q := r.questions[round.QuestionID]
		out.Rounds[i] = resultRound{i + 1, q.Prompt, q.Options, q.Correct, round.Answers}
	}
	return out, nil
}
