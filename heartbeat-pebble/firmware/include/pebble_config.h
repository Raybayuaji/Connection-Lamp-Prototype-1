// Heartbeat Pebble V0.1: every tunable number lives in this file.
// The browser simulator is compiled from the same file, so what you tune
// there is what the firmware will run.
#pragma once
#include <stdint.h>

namespace cfg {

// ---------------------------------------------------------------- Light feel
// Brightness values are PERCEIVED brightness, 0..1. Gamma is applied later.
constexpr float LUB_PEAK        = 1.00f;  // first, stronger thump
constexpr float DUB_PEAK        = 0.50f;  // second, softer thump
constexpr float LUB_ATTACK_MS   = 90.0f;  // rise time; longer = softer
constexpr float LUB_DECAY_MS    = 65.0f; // fall time constant
constexpr float DUB_ATTACK_MS   = 80.0f;
constexpr float DUB_DECAY_MS    = 110.0f;
constexpr float DUB_DELAY_FRAC  = 0.34f;  // lub start -> dub start, fraction of beat
constexpr float DUB_DELAY_MIN_MS = 110.0f;
constexpr float DUB_DELAY_MAX_MS = 300.0f;
constexpr float EMBER           = 0.06f;  // glow that never goes out between beats
constexpr float SQUEEZE_BELOW_MS = 900.0f; // beats shorter than this compress the curve
constexpr float GAMMA           = 2.2f;
constexpr float MASTER          = 1.00f;  // overall brightness, 0..1

// ------------------------------------------------------- Light, other states
constexpr float WAIT_LEVEL      = 0.16f;  // slow idle breath, peak
constexpr float WAIT_PERIOD_MS  = 6000.0f;
constexpr float HOLD_LEVEL_MIN  = 0.18f;  // steady glow at first touch...
constexpr float HOLD_LEVEL_MAX  = 0.60f;  // ...rising to this as beats are accepted
constexpr float HOLD_EASE_MS    = 500.0f;
constexpr uint32_t CAUGHT_FADE_MS = 900;  // glow sinks to dark, then first lub
constexpr uint32_t FAIL_ON_MS   = 160;    // three even flutters = "no, try again"
constexpr uint32_t FAIL_OFF_MS  = 160;
constexpr uint32_t FAIL_BLINKS  = 3;
constexpr uint32_t FAIL_REST_MS = 900;
constexpr float FAIL_LEVEL      = 0.35f;
constexpr float USB_LEVEL       = 0.12f;  // flat, unmoving: "plugged in, won't capture"

// ------------------------------------------------------------------- Capture
constexpr float BPM_MIN         = 45.0f;
constexpr float BPM_MAX         = 180.0f;
constexpr uint32_t CONTACT_STABLE_MS = 300;   // touch must last this long to start
constexpr uint32_t CONTACT_LOST_MS   = 400;   // a gap longer than this fails the capture
constexpr uint32_t CAPTURE_TIMEOUT_MS = 25000;
constexpr int   INTERVAL_WINDOW = 8;      // look at the last N beat intervals
constexpr int   INTERVALS_NEEDED = 7;     // this many must agree...
constexpr float INTERVAL_TOL    = 0.18f;  // ...within this fraction of their median
constexpr float MIN_PERIODICITY = 0.50f;  // autocorrelation at the claimed interval
constexpr float MIN_PEAK_RATIO  = 4.0f;   // beat peak / typical background

// --------------------------------------------------------------------- Power
constexpr float LED_VF          = 2.90f;  // V at ~6 mA. MEASURE yours, then edit.
constexpr float LED_R_OHM       = 100.0f; // per-LED series resistor
constexpr float LED_TARGET_MA   = 6.0f;   // per LED at full brightness (PWM average)
constexpr float VBAT_WARN       = 3.45f;  // begin dimming
constexpr float VBAT_CUTOFF     = 3.30f;  // stop and deep-sleep to protect the cell
constexpr uint32_t FRAME_MS     = 16;     // light update period during playback

}  // namespace cfg
