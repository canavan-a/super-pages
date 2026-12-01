package config

import (
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	ListenAddr string
	DataDir    string
	DBPath     string
	BlobDir    string
	// PublicOrigin is the https origin share links and emails point at, e.g.
	// https://pages.superbadger.io.
	PublicOrigin string
	// AndroidCertSHA256 lists the release-key fingerprints served in
	// /.well-known/assetlinks.json so Android opens share links in the app.
	AndroidCertSHA256 []string
	MaxBlobBytes      int64
	// TrustProxy keys rate limits on the rightmost X-Forwarded-For entry of
	// requests arriving over loopback (the Super Matrix relay, cloudflared). See
	// api.clientIP.
	TrustProxy bool
	// StaticDir, when set, serves the built web client on the same listener
	// as the API (anything that isn't an API route).
	StaticDir string

	// SMTP for sign-in codes and share notices (Gmail + app password by
	// default, as in super-matrix).
	SMTPHost        string
	SMTPPort        int
	SMTPEmail       string
	SMTPAppPassword string
	// LogCodes prints sign-in codes to the log when SMTP isn't set up. Dev
	// only: anyone who can read the log can sign in as anyone.
	LogCodes bool
	// DevCode, when set, is the sign-in code for every address instead of a
	// random one, so local dev never needs the log. Only allowed with
	// LogCodes on and a loopback ListenAddr (see DevCodeProblem).
	DevCode string

	// PrereleaseCode, when set, is the one invite code an address without
	// an account must give before a sign-in code is emailed to it. Existing
	// accounts sign in without it. Matching ignores case, spaces and dashes.
	PrereleaseCode string
}

func Load() Config {
	dataDir := getEnv("SUPERPAGES_DATA_DIR", ".data")
	maxMB, _ := strconv.Atoi(getEnv("SUPERPAGES_MAX_BLOB_MB", "25"))
	smtpPort, _ := strconv.Atoi(getEnv("SUPERPAGES_SMTP_PORT", "587"))
	return Config{
		ListenAddr:        getEnv("SUPERPAGES_LISTEN_ADDR", ":8080"),
		DataDir:           dataDir,
		DBPath:            getEnv("SUPERPAGES_DB_PATH", filepath.Join(dataDir, "superpages.db")),
		BlobDir:           filepath.Join(dataDir, "blobs"),
		PublicOrigin:      strings.TrimRight(os.Getenv("SUPERPAGES_PUBLIC_ORIGIN"), "/"),
		AndroidCertSHA256: splitList(os.Getenv("SUPERPAGES_ANDROID_CERT_SHA256")),
		MaxBlobBytes:      int64(maxMB) << 20,
		TrustProxy:        os.Getenv("SUPERPAGES_TRUST_PROXY") == "1",
		StaticDir:         os.Getenv("SUPERPAGES_STATIC_DIR"),
		SMTPHost:          getEnv("SUPERPAGES_SMTP_HOST", "smtp.gmail.com"),
		SMTPPort:          smtpPort,
		SMTPEmail:         os.Getenv("SUPERPAGES_SMTP_EMAIL"),
		SMTPAppPassword:   os.Getenv("SUPERPAGES_SMTP_APP_PASSWORD"),
		LogCodes:          os.Getenv("SUPERPAGES_LOG_CODES") == "1",
		DevCode:           strings.TrimSpace(os.Getenv("SUPERPAGES_DEV_CODE")),
		PrereleaseCode:    strings.TrimSpace(os.Getenv("SUPERPAGES_PRERELEASE_CODE")),
	}
}

// DevCodeProblem says why DevCode can't be used here ("" if it can, or isn't
// set). A fixed code lets anyone sign in as anyone, so it's only for a
// server that's reachable from this machine alone and already in dev mode.
func (c Config) DevCodeProblem() string {
	if c.DevCode == "" {
		return ""
	}
	if len(c.DevCode) != 6 || strings.Trim(c.DevCode, "0123456789") != "" {
		return "SUPERPAGES_DEV_CODE must be 6 digits"
	}
	if !c.LogCodes {
		return "SUPERPAGES_DEV_CODE needs SUPERPAGES_LOG_CODES=1 (dev only)"
	}
	host, _, err := net.SplitHostPort(c.ListenAddr)
	if err != nil {
		return "SUPERPAGES_DEV_CODE: can't read SUPERPAGES_LISTEN_ADDR"
	}
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return "SUPERPAGES_DEV_CODE needs SUPERPAGES_LISTEN_ADDR on loopback (127.0.0.1:…), not " + c.ListenAddr
	}
	return ""
}

// splitList splits a comma-separated env value, dropping blanks.
func splitList(s string) []string {
	var out []string
	for _, v := range strings.Split(s, ",") {
		if v = strings.TrimSpace(v); v != "" {
			out = append(out, v)
		}
	}
	return out
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
