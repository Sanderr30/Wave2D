package main

import (
	"errors"
	"os"
)

// An item explicitly hidden everywhere must not reappear under "Вне курсов"
// or through an old link. Publishing the same resource in a different
// program still makes it public there. Standalone publications remain valid.
// Caller holds the slide store lock. Read the public snapshots, never drafts.
func (s *slideStore) hiddenMaterials() (map[string]bool, error) {
	blocked := map[string]bool{}
	if s.dir == "" {
		return blocked, nil
	}
	entries, err := os.ReadDir(s.courseDir(""))
	if os.IsNotExist(err) {
		return blocked, nil
	}
	if err != nil {
		return nil, err
	}
	programs := map[string][]courseItem{}
	for _, p := range s.programs {
		programs[p.ID] = p.Items
	}
	for _, e := range entries {
		if !e.IsDir() || !slideID.MatchString(e.Name()) {
			continue
		}
		v, err := s.publishedCourse(e.Name())
		var issue apiError
		if errors.As(err, &issue) && issue.status == 404 {
			continue
		}
		if err != nil {
			return nil, err
		}
		programs[v.ID] = v.Items
	}
	for _, items := range programs {
		for _, i := range items {
			if previous, exists := blocked[i.key()]; !exists || previous {
				blocked[i.key()] = i.Hidden
			}
		}
	}
	return blocked, nil
}

// A publication intended for a course cannot become a standalone link while
// the course is still a draft, or if adding it to the course fails.
func studentCanOpen(v deckVersion, blocked map[string]bool) bool {
	hidden, listed := blocked["deck/"+v.ID]
	return !hidden && (v.CourseID == "" || listed)
}

func (s *slideStore) publicationStatus(id string) (any, error) {
	v, err := s.public(id)
	if err != nil {
		return nil, err
	}
	blocked, err := s.hiddenMaterials()
	if err != nil {
		return nil, err
	}
	return map[string]any{"visible": studentCanOpen(v, blocked), "published": v.Revision, "hidden": blocked["deck/"+id]}, nil
}

func (s *slideStore) visibleDeck(id string) (deckVersion, error) {
	blocked, err := s.hiddenMaterials()
	if err != nil {
		return deckVersion{}, err
	}
	v, err := s.public(id)
	if err != nil {
		return deckVersion{}, err
	}
	if !studentCanOpen(v, blocked) {
		return deckVersion{}, apiError{404, "Материал не найден."}
	}
	return v, nil
}
