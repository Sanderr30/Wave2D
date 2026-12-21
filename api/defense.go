package main

import (
	"log"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
)

// Only the direct, standalone demo can infer an audience address. In a
// container or behind a proxy the interfaces belong to the wrong machine.
func (s *classroom) standaloneDemo(webDir, host string) bool {
	return webDir != "" && s.mockITMO && s.identityKey == "" && len(s.trustedProxies) == 0 &&
		(host == "0.0.0.0" || host == "127.0.0.1" || host == "localhost")
}

func audienceInterface(iface net.Interface) bool {
	if iface.Flags&net.FlagUp == 0 || iface.Flags&(net.FlagLoopback|net.FlagPointToPoint) != 0 {
		return false
	}
	name := strings.ToLower(iface.Name)
	for _, prefix := range []string{"docker", "veth", "virbr", "bridge", "br-", "vmnet", "vboxnet", "utun", "tun", "tailscale", "wg", "zt"} {
		if strings.HasPrefix(name, prefix) {
			return false
		}
	}
	return true
}

func audienceURLs(port string) []string {
	var urls []string
	interfaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	for _, iface := range interfaces {
		if !audienceInterface(iface) {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			subnet, ok := addr.(*net.IPNet)
			if !ok || subnet.IP.To4() == nil || !subnet.IP.IsPrivate() {
				continue
			}
			url := "http://" + net.JoinHostPort(subnet.IP.String(), port) + "/"
			if !slices.Contains(urls, url) {
				urls = append(urls, url)
			}
		}
	}
	return urls
}

func (s *classroom) announceDemo(host, port string) {
	presenter := "127.0.0.1"
	if host == "localhost" {
		presenter = host // The listener may be bound to ::1 only.
	}
	log.Printf("Ведущий на этом компьютере → http://%s/#author", net.JoinHostPort(presenter, port))
	if host == "0.0.0.0" && s.publicURL == "" {
		urls := audienceURLs(port)
		if len(urls) > 0 {
			s.publicURL = urls[0]
			for _, url := range urls[1:] {
				log.Printf("Другой адрес сети → WAVE2D_PUBLIC_URL=%s", url)
			}
		}
	}
	if s.publicURL != "" {
		log.Printf("Аудитория и QR → %s", s.publicURL)
	} else if host == "0.0.0.0" {
		log.Print("Нет адреса локальной сети для QR. Подключитесь к Wi-Fi и перезапустите или укажите WAVE2D_PUBLIC_URL.")
	} else {
		log.Print("Показ на одном компьютере. Для телефонов запустите HOST=0.0.0.0 ./start-defense.sh")
	}
}

// An invitation also opens in browsers behind desktop NAT, whose TCP
// endpoints can look local. This is a navigation hint ONLY. Never redirect
// an audience page or use this test to grant a role. localDemo is unchanged.
func (s *classroom) presenterHint(r *http.Request) bool {
	if !s.directLAN || r.Header.Get("Forwarded") != "" || r.Header.Get("X-Forwarded-For") != "" || r.Header.Get("X-Real-IP") != "" {
		return false
	}
	local, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if !ok {
		return false
	}
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	ip := local.AddrPort().Addr().Unmap()
	if err != nil || !ip.Is4() || peer.Addr().Unmap() != ip {
		return false
	}
	host, port, err := net.SplitHostPort(r.Host)
	if err != nil && local.Port == 80 {
		host, port = r.Host, "80"
	}
	return port == strconv.Itoa(local.Port) && (host == "0.0.0.0" || (ip.IsPrivate() && host == ip.String()))
}
