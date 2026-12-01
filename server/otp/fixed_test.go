package otp

import (
	"testing"
	"time"
)

func TestFixedCode(t *testing.T) {
	s := NewStore()
	s.Fixed = "000000"
	now := time.Now()
	c, err := s.NewCode("a@example.com", true, now)
	if err != nil || c != "000000" {
		t.Fatalf("code %q, %v", c, err)
	}
	if ok, _ := s.Check("a@example.com", "000000", now); !ok {
		t.Fatal("the fixed code didn't check out")
	}
	// Still one use per code asked for, like any other.
	if ok, _ := s.Check("a@example.com", "000000", now); ok {
		t.Fatal("a used code worked twice")
	}
}
