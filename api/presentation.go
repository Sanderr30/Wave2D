package main

import (
	"maps"
	"net/http"
	"strings"
)

// Public plans omit live questions. Tests have metadata only until a learner
// starts an attempt.
func studentView(v deckVersion) deckVersion {
	v.Mutation, v.Digest, v.Mode, v.CourseID = "", "", "", ""
	pages := []slide{}
	if v.Deck.Kind != "test" {
		for _, p := range v.Deck.Slides {
			if (p.Kind == "question" && !p.LocalCheck) || strings.Contains(p.Visual, "/audience/") {
				continue
			}
			if p.Question != nil && !p.LocalCheck {
				p.Question, p.Options, p.Correct, p.Explanation = nil, nil, nil, ""
				p.Layout = maps.Clone(p.Layout)
				delete(p.Layout, "question")
				delete(p.Layout, "answers")
			}
			pages = append(pages, p)
		}
		v.Count = len(pages)
		v.Questions = 0
	}
	v.Deck.Slides = pages
	return v
}

type audienceEntry struct {
	ID     string             `json:"id"`
	Prompt string             `json:"prompt"`
	Fixed  map[string]float64 `json:"fixed"`
}

func (s *slideStore) presenter(w http.ResponseWriter, r *http.Request, parts []string, access identity) (any, error) {
	missing := apiError{404, "Материал не найден."}
	// Local or unpublished previews are admin-only. Presenting an existing
	// publication never gives access to a more recent draft.
	if parts[0] == "rooms" && r.Method == "POST" {
		if !access.admin {
			return nil, adminOnly
		}
		return s.startLocalPoll(w, r)
	}
	if len(parts) == 4 && parts[1] == "audience" && r.Method == "GET" {
		for _, entry := range s.classroom.audience[parts[2]] {
			if entry.ID == parts[3] {
				q := s.classroom.models[parts[2]].questions[entry.ID]
				return map[string]any{"prompt": q.Prompt, "options": q.Options, "fixed": entry.Fixed}, nil
			}
		}
		return nil, missing
	}
	if len(parts) < 2 || !slideID.MatchString(parts[1]) || s.dir == "" {
		return nil, missing
	}
	if len(parts) == 3 && parts[2] == "rooms" && r.Method == "POST" {
		return s.startPoll(w, r, parts[1], true)
	}
	if len(parts) != 2 || r.Method != "GET" {
		return nil, missing
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	v, err := s.public(parts[1])
	if err != nil {
		return nil, err
	}
	if v.Deck.Kind == "test" {
		return studentView(v), nil
	}
	v.Mutation, v.Digest = "", ""
	for i := range v.Deck.Slides {
		// Local exercises are self-contained, including their feedback.
		if v.Deck.Slides[i].LocalCheck {
			continue
		}
		v.Deck.Slides[i].Correct = nil
		v.Deck.Slides[i].Explanation = ""
	}
	return v, nil
}
