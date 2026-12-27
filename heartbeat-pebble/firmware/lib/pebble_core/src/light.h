#pragma once
#include <stdint.h>
#include "pebble_config.h"

// Everything that shapes one heartbeat, copied from pebble_config.h.
struct BeatShape {
  float lubPeak = cfg::LUB_PEAK, dubPeak = cfg::DUB_PEAK;
  float lubAttack = cfg::LUB_ATTACK_MS, lubDecay = cfg::LUB_DECAY_MS;
  float dubAttack = cfg::DUB_ATTACK_MS, dubDecay = cfg::DUB_DECAY_MS;
  float dubDelayFrac = cfg::DUB_DELAY_FRAC;
  float ember = cfg::EMBER;
};

// Perceived brightness 0..1 at `ms` into a beat lasting `intervalMs`.
float lubDub(float ms, float intervalMs, const BeatShape& s = BeatShape());

// Perceived brightness -> PWM duty 0..1.
float toDuty(float brightness);

// Keeps brightness steady as the battery sags; also dims, then stops, near empty.
float batteryScale(float vbat);
