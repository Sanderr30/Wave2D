package main

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPresenterHintNeverGrantsRoles(t *testing.T) {
	const (
		lan      = "192.168.10.24:18173"
		loopback = "127.0.0.1:18173"
	)
	for _, tc := range []struct {
		name, host, local, peer string
		want, forwarded         bool
	}{
		{"own wifi", lan, lan, "192.168.10.24:48900", true, false},
		{"mapped IPv4", lan, lan, "[::ffff:192.168.10.24]:48900", true, false},
		{"bind address", "0.0.0.0:18173", loopback, "127.0.0.1:49000", true, false},
		{"phone", lan, lan, "192.168.10.25:48900", false, false},
		{"other origin", "example.org:18173", lan, "192.168.10.24:48900", false, false},
		{"other port", "192.168.10.24:8080", lan, "192.168.10.24:48900", false, false},
		{"proxy", lan, lan, "192.168.10.24:48900", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			addr, err := net.ResolveTCPAddr("tcp", tc.local)
			if err != nil {
				t.Fatal(err)
			}
			ctx := context.WithValue(t.Context(), http.LocalAddrContextKey, addr)
			r := httptest.NewRequestWithContext(ctx, http.MethodGet, "http://"+tc.host+"/api/slides/status", nil)
			r.RemoteAddr = tc.peer
			if tc.forwarded {
				r.Header.Set("X-Forwarded-For", "192.168.10.25")
			}
			demo := newClassroom(catalog{}, settings{mockITMO: true})
			if demo.presenterHint(r) {
				t.Fatal("unexpected hint without standalone demo")
			}
			demo.directLAN = true
			r.Header.Set("X-Wave2D-Demo", "admin")
			status := demo.accessStatus(r, true)
			if (status["localPresenter"] == true) != tc.want {
				t.Fatalf("unexpected hint: %#v", status)
			}
			if status["mock"] != false || status["role"] != "guest" {
				t.Fatal("non-loopback origin got demo access")
			}
		})
	}
}

func TestStandaloneAddresses(t *testing.T) {
	const explicit = "https://physics.example.org/class/"
	demo := newClassroom(catalog{}, settings{mockITMO: true, publicURL: explicit})
	if !demo.standaloneDemo("dist", "0.0.0.0") || demo.standaloneDemo("", "0.0.0.0") || demo.standaloneDemo("dist", "192.168.10.24") {
		t.Fatal("unexpected demo listener")
	}
	demo.announceDemo("0.0.0.0", "18173")
	if demo.publicURL != explicit {
		t.Fatal("configured public URL lost")
	}
	demo.publicURL = ""
	demo.announceDemo("127.0.0.1", "18173")
	if demo.publicURL != "" {
		t.Fatal("loopback-only demo would advertise a LAN QR")
	}
	demo.mockITMO = false
	if demo.standaloneDemo("dist", "0.0.0.0") {
		t.Fatal("unexpected demo with roles disabled")
	}
	cfg, err := parseSettings("", "172.16.0.0/12")
	if err != nil {
		t.Fatal(err)
	}
	cfg.mockITMO = true
	if newClassroom(catalog{}, cfg).standaloneDemo("dist", "0.0.0.0") {
		t.Fatal("proxy deployment cannot guess a public URL")
	}
	for _, tc := range []struct {
		name  string
		flags net.Flags
		want  bool
	}{
		{"en0", net.FlagUp, true}, {"eth0", net.FlagUp, true}, {"wlan0", net.FlagUp, true},
		{"en2", 0, false}, {"lo0", net.FlagUp | net.FlagLoopback, false},
		{"docker0", net.FlagUp, false}, {"br-11", net.FlagUp, false}, {"utun7", net.FlagUp, false},
		{"vpn", net.FlagUp | net.FlagPointToPoint, false},
	} {
		if audienceInterface(net.Interface{Name: tc.name, Flags: tc.flags}) != tc.want {
			t.Errorf("wrong candidate %s", tc.name)
		}
	}
}
