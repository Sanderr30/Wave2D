package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProviderSelection(t *testing.T) {
	env := map[string]string{"OPENROUTER_API_KEY": "old-secret", "OPENROUTER_MODEL": "old-model"}
	get := func(k string) string { return env[k] }
	cfg, err := providerConfig(get)
	if err != nil || cfg.endpoint != "" || cfg.key != "" {
		t.Fatal("old credentials activated a provider")
	}
	env["WAVE2D_AI_MODEL"] = "physics"
	env["WAVE2D_AI_PROVIDER"] = "compatible"
	for _, address := range []string{"", "/a", "ftp://example.invalid/chat", "https://user:pass@example.invalid/chat", "https://example.invalid/chat?x=y"} {
		env["WAVE2D_AI_URL"] = address
		if _, err := providerConfig(get); err == nil {
			t.Error("expected invalid endpoint")
		}
	}
	env["WAVE2D_AI_URL"] = "http://127.0.0.1:8000/v1/chat/completions"
	cfg, err = providerConfig(get)
	if err != nil || cfg.key != "" {
		t.Fatal("compatible inherited a credential")
	}
	env["WAVE2D_AI_KEY"] = "test-key"
	env["WAVE2D_AI_URL"] = "http://outside.invalid/chat"
	if _, err := providerConfig(get); err == nil {
		t.Fatal("insecure remote URL with bearer token")
	}
	for provider, domain := range map[string]string{"openai": "https://api.openai.com/", "openrouter": "https://openrouter.ai/"} {
		env["WAVE2D_AI_PROVIDER"] = provider
		cfg, err = providerConfig(get)
		if err != nil || !strings.HasPrefix(cfg.endpoint, domain) || cfg.key != "test-key" {
			t.Error(provider)
		}
	}
}
func TestProviderWireFormats(t *testing.T) {
	for _, tc := range []struct{ name, format, key string }{{"openrouter", "json_schema", "mock-only"}, {"openai", "json_schema", "mock-only"}, {"compatible", "json_object", "mock-only"}, {"compatible", "prompt", ""}} {
		t.Run(tc.name+" "+tc.format, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var in map[string]any
				if json.NewDecoder(r.Body).Decode(&in) != nil {
					t.Error("invalid provider body")
				}
				if in["model"] != "physics" || (in["provider"] != nil) != (tc.name == "openrouter") {
					t.Error("provider routing")
				}
				if (in["max_tokens"] != nil) != (tc.name == "compatible") {
					t.Error("unexpected token limit field")
				}
				if tc.key == "" && r.Header.Get("Authorization") != "" || tc.key != "" && r.Header.Get("Authorization") != "Bearer "+tc.key {
					t.Error("incorrect provider authorization")
				}
				format, _ := in["response_format"].(map[string]any)
				if tc.format == "prompt" && format != nil || tc.format != "prompt" && format["type"] != tc.format {
					t.Error("unexpected response format")
				}
				sendJSON(w, 200, map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": `{"ids":[1]}`}}}})
			}))
			defer upstream.Close()
			data := catalog{Search: []lectureSearchEntry{{Href: "#lecture/14", Title: "Test"}}}
			s := newStudy(data, func(*http.Request) string { return "test" }, aiProvider{tc.name, upstream.URL, "physics", tc.key, tc.format})
			w := studyRequest(s, "search", `{"query":"physics"}`)
			if w.Code != 200 || !strings.Contains(w.Body.String(), "#lecture/14") {
				t.Errorf("search failed: %d", w.Code)
			}
			req := httptest.NewRequest("GET", "/api/study/status", nil)
			out := httptest.NewRecorder()
			s.ServeHTTP(out, req)
			if strings.Contains(out.Body.String(), "mock-only") || strings.Contains(out.Body.String(), upstream.URL) {
				t.Error("configuration in public response")
			}
		})
	}
}
