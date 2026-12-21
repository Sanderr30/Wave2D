package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"regexp"
	"strings"
)

var isuNumber = regexp.MustCompile(`^[0-9]{5,10}$`)
var adminOnly = apiError{403, "Требуются права администратора курса."}
var presenterOnly = apiError{403, "Показ вопросов доступен преподавателю."}

type identity struct {
	isu             string // Only verified identities can populate the ISU field.
	demo, demoLogin bool   // Local profile and opt-in presentation mode, never a site identity.
	lecturer, admin bool
}

func (id identity) role() string {
	switch {
	case id.admin:
		return "admin"
	case id.lecturer:
		return "teacher"
	case id.isu != "" || id.demo:
		return "student"
	default:
		return "guest"
	}
}

func (cfg *settings) configureAccess(env func(string) string) error {
	if raw := env("WAVE2D_PUBLIC_URL"); raw != "" {
		u, err := url.Parse(raw)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			return errors.New("WAVE2D_PUBLIC_URL must be an HTTP(S) base URL without credentials, query or fragment")
		}
		cfg.publicURL = strings.TrimRight(u.String(), "/") + "/"
	}
	cfg.identityKey = env("WAVE2D_IDENTITY_KEY")
	if key := cfg.identityKey; key != "" && !regexp.MustCompile(`^[!-~]{32,256}$`).MatchString(key) {
		return errors.New("WAVE2D_IDENTITY_KEY must contain 32 to 256 printable ASCII characters without spaces")
	}
	cfg.admins = make(map[string]bool)
	if ids := env("WAVE2D_ADMIN_ISU"); ids != "" {
		for _, value := range strings.Split(ids, ",") {
			id := strings.TrimSpace(value)
			if !isuNumber.MatchString(id) {
				return errors.New("WAVE2D_ADMIN_ISU must be a comma-separated list of 5–10 digit ISU numbers")
			}
			cfg.admins[id] = true
		}
		if cfg.identityKey == "" {
			return errors.New("WAVE2D_ADMIN_ISU requires a trusted identity gateway (WAVE2D_IDENTITY_KEY)")
		}
	}
	switch env("WAVE2D_MOCK_ITMO") {
	case "", "0":
		cfg.mockITMO = false
	case "1":
		if cfg.identityKey != "" {
			return errors.New("WAVE2D_MOCK_ITMO cannot be combined with a site identity gateway")
		}
		cfg.mockITMO = true
	default:
		return errors.New("WAVE2D_MOCK_ITMO must be 0 or 1")
	}
	return nil
}

// The normal public nginx listener always clears the local marker. Only the
// separate loopback port of compose.local.yaml can set it. A Host header alone
// cannot turn a LAN/public request into an authenticated local request.
func (s *classroom) localDemo(r *http.Request) bool {
	if !s.mockITMO || s.identityKey != "" {
		return false
	}
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		host = r.Host
	}
	switch strings.ToLower(host) {
	case "localhost", "127.0.0.1", "::1", "[::1]":
	default:
		return false
	}
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip, err := netip.ParseAddr(peer)
	if err != nil {
		return false
	}
	if ip.Unmap().IsLoopback() {
		return true
	}
	return s.trustsProxy(ip) && r.Header.Get("X-Wave2D-Local") == "1"
}

func (s *classroom) trustsProxy(ip netip.Addr) bool {
	for _, network := range s.trustedProxies {
		if network.Contains(ip) {
			return true
		}
	}
	return false
}

// Only the site's authenticated gateway may assert a role or an ISU number.
// The gateway never accepts these headers from a browser. Admin access is
// separately restricted to the server's ISU allowlist, even for site staff.
func (s *classroom) identityFor(r *http.Request) identity {
	if s.localDemo(r) {
		demonstration := r.Header.Get("X-Wave2D-Audience-Demo") == "1"
		switch r.Header.Get("X-Wave2D-Demo") {
		case "admin":
			return identity{admin: true, lecturer: true, demo: true, demoLogin: demonstration}
		case "teacher":
			return identity{lecturer: true, demo: true, demoLogin: demonstration}
		case "student":
			return identity{demo: true}
		}
	}
	if s.identityKey == "" {
		return identity{}
	}
	got := sha256.Sum256([]byte(r.Header.Get("X-Wave2D-Identity-Key")))
	want := sha256.Sum256([]byte(s.identityKey))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		return identity{}
	}
	isu := r.Header.Get("X-Wave2D-ISU")
	role := r.Header.Get("X-Wave2D-Role")
	if !isuNumber.MatchString(isu) || role != "student" && role != "teacher" && role != "admin" {
		return identity{}
	}
	admin := s.admins[isu]
	return identity{isu: isu, admin: admin, lecturer: admin || role == "teacher" || role == "admin"}
}

func (s *classroom) accessStatus(r *http.Request, enabled bool) map[string]any {
	id := s.identityFor(r)
	mock := s.localDemo(r)

	status := map[string]any{
		"enabled": enabled, "publicURL": s.publicURL,
		"legacyArchive": id.admin && os.Getenv("WAVE2D_LEGACY_LESSONS") != "",
		"mock":          mock, "role": id.role(), "isu": id.isu,
	}
	if !mock && s.presenterHint(r) {
		status["localPresenter"] = true
	}
	return status
}
