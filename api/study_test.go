package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func studyRequest(s *study, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "https://wave.example/api/study/"+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "https://wave.example")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}

func TestStudyUsesCourseBankAndChecksModelOutput(t *testing.T) {
	for _, test := range []struct {
		name, modelOutput string
		status            int
	}{
		{"complete", `{"questions":[
			{"prompt":"Условие A","options":["a","b","c"],"correct":0,"explanation":"Разбор A"},
			{"prompt":"Условие B","options":["a","b","c"],"correct":2,"explanation":"Разбор B"},
			{"prompt":"Условие C","options":["a","b","c"],"correct":1,"explanation":"Разбор C"}
		]}`, 200},
		{"incomplete", `{"questions":[{"prompt":"Условие","options":["a","b","c"],"correct":0,"explanation":"Разбор"}]}`, 502},
		{"missing answer", `{"questions":[
			{"prompt":"Условие A","options":["a","b","c"],"explanation":"Разбор A"},
			{"prompt":"Условие B","options":["a","b","c"],"correct":2,"explanation":"Разбор B"},
			{"prompt":"Условие C","options":["a","b","c"],"correct":1,"explanation":"Разбор C"}
		]}`, 502},
	} {
		t.Run(test.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "Bearer example-key" || r.Method != http.MethodPost {
					t.Error("expected a server-authenticated POST")
				}
				var body struct {
					Model    string
					Messages []struct{ Content string }
					Format   struct{ Type string } `json:"response_format"`
				}
				if json.NewDecoder(r.Body).Decode(&body) != nil || len(body.Messages) != 2 ||
					!strings.Contains(body.Messages[1].Content, "Закон Малюса") ||
					body.Model != "test/model" || body.Format.Type != "json_schema" {
					t.Errorf("unexpected course grounding: %+v", body)
				}
				sendJSON(w, 200, map[string]any{
					"choices": []any{map[string]any{"message": map[string]string{"content": test.modelOutput}}},
				})
			}))
			defer upstream.Close()
			s := newStudy(catalog{Practice: []practiceSeed{{ID: "polarizers", Title: "Закон Малюса"}}}, func(*http.Request) string { return "tester" }, aiProvider{name: "openrouter", key: "example-key", model: "test/model", endpoint: upstream.URL, format: "json_schema"})
			if w := studyRequest(s, "quiz", `{"topic":"polarizers"}`); w.Code != test.status {
				t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
			}
		})
	}
}

func TestStudyFallbackAndOrigin(t *testing.T) {
	s := newStudy(catalog{}, nil, aiProvider{})
	r := httptest.NewRequest(http.MethodGet, "/api/study/status", nil)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"available":false`) {
		t.Fatalf("unexpected status response: %d %s", w.Code, w.Body.String())
	}
	if w := studyRequest(s, "quiz", `{"topic":"polarizers"}`); w.Code != 503 {
		t.Errorf("disabled quiz returned %d", w.Code)
	}
	if w := studyRequest(s, "search", `{"query":"Квантовый барьер"}`); w.Code != 503 {
		t.Errorf("disabled lecture search returned %d", w.Code)
	}
	s = newStudy(catalog{}, nil, aiProvider{name: "openrouter", key: "key", model: "test/model", endpoint: "https://example.test", format: "json_schema"})
	if w := studyRequest(s, "search", `{"query":"Квантовый барьер"}`); w.Code != 503 {
		t.Errorf("search without a lecture index returned %d", w.Code)
	}
	req := httptest.NewRequest(http.MethodPost, "https://wave.example/api/study/ask", strings.NewReader(`{}`))
	req.Header.Set("Origin", "https://other.example")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, req)
	if w.Code != 403 {
		t.Errorf("cross-origin inference returned %d", w.Code)
	}
}

func TestStudyAskUsesSnapshot(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct{ Content string }
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || len(body.Messages) != 2 ||
			!strings.Contains(body.Messages[1].Content, `"kind":"graph"`) ||
			!strings.Contains(body.Messages[1].Content, "Почему минимум?") {
			t.Errorf("missing snapshot: %+v", body)
		}
		sendJSON(w, 200, map[string]any{
			"choices": []any{map[string]any{"message": map[string]string{"content": "Разбор графика"}}},
		})
	}))
	defer upstream.Close()
	s := newStudy(catalog{}, func(*http.Request) string { return "tester" }, aiProvider{name: "openrouter", key: "key", model: "test/model", endpoint: upstream.URL, format: "json_schema"})
	w := studyRequest(s, "ask", `{"question":"Почему минимум?","context":{"kind":"graph"}}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Разбор графика") {
		t.Errorf("unexpected answer: %d %s", w.Code, w.Body.String())
	}
}

func TestLectureSearchReturnsRankedCourseEntries(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct{ Content string }
			Format   struct{ Type string } `json:"response_format"`
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || len(body.Messages) != 2 ||
			!strings.Contains(body.Messages[1].Content, "сквозь преграду") ||
			!strings.Contains(body.Messages[1].Content, "Квантовое туннелирование") ||
			!strings.Contains(body.Messages[1].Content, "Прохождение через конечный барьер") ||
			body.Format.Type != "json_schema" {
			t.Errorf("search must send the course index and query with structured output: %+v", body)
		}
		sendJSON(w, 200, map[string]any{
			"choices": []any{map[string]any{"message": map[string]string{"content": `{"ids":[2,99,1,2]}`}}},
		})
	}))
	defer upstream.Close()
	data := catalog{Search: []lectureSearchEntry{
		{Title: "Потенциальная яма и барьер", Text: "Квантовое туннелирование", Href: "#materials/8"},
		{Title: "Прохождение через конечный барьер", Text: "Прохождение волнового пакета", Href: "#lecture/15?section=7"},
	}}
	s := newStudy(data, func(*http.Request) string { return "tester" }, aiProvider{name: "openrouter", key: "key", model: "test/model", endpoint: upstream.URL, format: "json_schema"})
	w := studyRequest(s, "search", `{"query":"Где частица проходит сквозь преграду?"}`)
	var result struct{ Results []lectureSearchEntry }
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || len(result.Results) != 2 {
		t.Fatalf("unexpected search results: %d %s", w.Code, w.Body.String())
	}
	if result.Results[0].Href != "#lecture/15?section=7" || result.Results[1].Href != "#materials/8" {
		t.Errorf("expected canonical course links in ranked order, got %+v", result.Results)
	}
}

func TestStudyPeerLimit(t *testing.T) {
	s := newStudy(catalog{}, nil, aiProvider{})
	now := time.Now()
	for i := 0; i < 6; i++ {
		if !s.admit("alice", now) {
			t.Fatal("legitimate request was blocked")
		}
	}
	if s.admit("alice", now) || !s.admit("bob", now) || !s.admit("alice", now.Add(time.Minute)) {
		t.Fatal("rate limit should be per peer and reset each minute")
	}
}
