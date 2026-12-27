#include "light.h"
#include <math.h>

namespace {
float thump(float ms, float attack, float decay) {
  if (ms <= 0) return 0;
  if (ms < attack) return 0.5f - 0.5f * cosf(3.14159265f * ms / attack);
  float d = (ms - attack) / decay;
  return (1 + d) * expf(-d);  // zero slope at the top, long soft tail
}
float clamp01(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
}  // namespace

float lubDub(float ms, float interval, const BeatShape& s) {
  float k = interval < cfg::SQUEEZE_BELOW_MS ? interval / cfg::SQUEEZE_BELOW_MS : 1;
  float delay = s.dubDelayFrac * interval;
  if (delay < cfg::DUB_DELAY_MIN_MS) delay = cfg::DUB_DELAY_MIN_MS;
  if (delay > cfg::DUB_DELAY_MAX_MS) delay = cfg::DUB_DELAY_MAX_MS;
  float v = 0;
  // The previous beat's tail keeps the loop seamless.
  for (int beat = 0; beat < 2; beat++) {
    float t = ms + beat * interval;
    float lub = s.lubPeak * thump(t, s.lubAttack * k, s.lubDecay * k);
    float dub = s.dubPeak * thump(t - delay, s.dubAttack * k, s.dubDecay * k);
    v = 1 - (1 - v) * (1 - lub) * (1 - dub);  // blend like overlapping light, no corners
  }
  return clamp01(s.ember + (1 - s.ember) * clamp01(v));
}

float toDuty(float b) { return powf(clamp01(b * cfg::MASTER), cfg::GAMMA); }

float batteryScale(float vbat) {
  float mA = (vbat - cfg::LED_VF) / cfg::LED_R_OHM * 1000;
  if (mA <= 0 || vbat <= cfg::VBAT_CUTOFF) return 0;
  float k = cfg::LED_TARGET_MA / mA;
  if (k > 1) k = 1;
  if (vbat < cfg::VBAT_WARN) k *= (vbat - cfg::VBAT_CUTOFF) / (cfg::VBAT_WARN - cfg::VBAT_CUTOFF);
  return k;
}
