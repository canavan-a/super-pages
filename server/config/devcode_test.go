package config

import "testing"

func TestDevCodeProblem(t *testing.T) {
	ok := Config{DevCode: "000000", LogCodes: true, ListenAddr: "127.0.0.1:8080"}
	cases := []struct {
		name string
		c    Config
		bad  bool
	}{
		{"unset", Config{ListenAddr: ":8080"}, false},
		{"loopback", ok, false},
		{"localhost", Config{DevCode: "123456", LogCodes: true, ListenAddr: "localhost:1"}, false},
		{"ipv6 loopback", Config{DevCode: "123456", LogCodes: true, ListenAddr: "[::1]:1"}, false},
		{"all interfaces", Config{DevCode: "000000", LogCodes: true, ListenAddr: ":8080"}, true},
		{"lan address", Config{DevCode: "000000", LogCodes: true, ListenAddr: "192.168.1.5:8080"}, true},
		{"without log codes", Config{DevCode: "000000", ListenAddr: "127.0.0.1:8080"}, true},
		{"not six digits", Config{DevCode: "abc", LogCodes: true, ListenAddr: "127.0.0.1:8080"}, true},
	}
	for _, tc := range cases {
		if got := tc.c.DevCodeProblem() != ""; got != tc.bad {
			t.Errorf("%s: problem=%v, want %v (%q)", tc.name, got, tc.bad, tc.c.DevCodeProblem())
		}
	}
}
