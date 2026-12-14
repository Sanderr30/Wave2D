package main

import (
	"errors"
	"net/url"
	"strings"
)

type aiProvider struct {
	name, endpoint, model, key, format string
}

// Old OPENROUTER_* credentials are deliberately not inherited. Choosing another
// provider should never silently start billing an account from a local archive.
func providerConfig(getenv func(string) string) (aiProvider, error) {
	get := func(key string) string { return strings.TrimSpace(getenv("WAVE2D_AI_" + key)) }
	p := aiProvider{name: strings.ToLower(get("PROVIDER")), key: get("KEY"), model: get("MODEL"), format: get("FORMAT")}
	switch p.name {
	case "", "off":
		return aiProvider{}, nil
	case "openrouter":
		p.endpoint = "https://openrouter.ai/api/v1/chat/completions"
	case "openai":
		p.endpoint = "https://api.openai.com/v1/chat/completions"
	case "compatible":
		p.endpoint = get("URL")
		u, err := url.Parse(p.endpoint)
		if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path == "" || (u.Scheme != "https" && u.Scheme != "http") {
			return aiProvider{}, errors.New("WAVE2D_AI_URL must be an absolute chat completions URL without credentials, query or fragment")
		}
		if u.Scheme == "http" && p.key != "" && u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1" && u.Hostname() != "::1" {
			return aiProvider{}, errors.New("use HTTPS to send WAVE2D_AI_KEY outside loopback")
		}
	default:
		return aiProvider{}, errors.New("WAVE2D_AI_PROVIDER must be off, openrouter, openai or compatible")
	}
	if p.model == "" || (p.name != "compatible" && p.key == "") {
		return aiProvider{}, errors.New("configure WAVE2D_AI_MODEL and a provider key for hosted services")
	}
	if p.format == "" {
		p.format = "json_schema"
	}
	if p.format != "json_schema" && p.format != "json_object" && p.format != "prompt" {
		return aiProvider{}, errors.New("WAVE2D_AI_FORMAT must be json_schema, json_object or prompt")
	}
	return p, nil
}
