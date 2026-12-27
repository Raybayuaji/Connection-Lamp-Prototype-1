// Synthetic body signals. Deliberately ugly: these stand in for dry electrodes
// and restless fingers, but they are NOT a substitute for real recordings.
#pragma once
#include <math.h>
#include <stdint.h>
#include <vector>

struct Rng {
  uint32_t s;
  explicit Rng(uint32_t seed) : s(seed * 2654435761u + 1) {}
  float uniform() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >> 8) / 16777216.0f; }
  float normal() {
    float u = uniform() + 1e-7f;
    return sqrtf(-2 * logf(u)) * cosf(6.2831853f * uniform());
  }
};

struct Body {
  float bpm = 70;
  float hrv = 0.03f;       // beat-to-beat jitter, 1 sigma
  float breath = 0.03f;    // breathing-linked swing in rate
  float signal = 1;        // 0 = no heart at all
  float mains = 0;         // 50 Hz, fraction of beat height
  float noise = 0.05f;     // white noise, fraction of beat height
  float wander = 0.3f;     // slow baseline drift, fraction of beat height
  float tWave = 0.25f;     // ECG only
  float dicrotic = 0.35f;  // PPG only
  int   jolts = 0;         // movement artefacts spread over the recording
  float dropBeats = 0;     // chance that a beat is too weak to see
  bool  chaotic = false;   // random spacing: pulses, but no rhythm
};

inline float bump(float t, float at, float w) { float z = (t - at) / w; return expf(-0.5f * z * z); }

inline std::vector<float> beatTimes(const Body& b, float seconds, Rng& r) {
  std::vector<float> v;
  float t = 0.2f + 0.5f * r.uniform();
  while (t < seconds + 2) {
    v.push_back(t);
    float iv = 60 / b.bpm;
    if (b.chaotic) iv = 0.35f + 0.95f * r.uniform();
    else iv *= 1 + b.hrv * r.normal() + b.breath * sinf(6.2831853f * 0.25f * t);
    t += iv;
  }
  return v;
}

inline std::vector<float> synth(bool ecg, const Body& b, float seconds, uint32_t seed) {
  Rng r(seed);
  const float fs = ecg ? 250 : 100;
  const float scale = ecg ? 400 : 1200;
  const float rest = ecg ? 1650 : -110000;
  std::vector<float> beats = beatTimes(b, seconds, r), gain(beats.size(), 1);
  for (float& g : gain) if (r.uniform() < b.dropBeats) g = 0.1f;
  std::vector<float> joltAt;
  for (int i = 0; i < b.jolts; i++) joltAt.push_back(2 + (seconds - 3) * (i + r.uniform()) / b.jolts);
  float phase = r.uniform() * 6.28f;
  std::vector<float> out((size_t)(seconds * fs));
  for (size_t i = 0; i < out.size(); i++) {
    float t = i / fs, x = 0;
    for (size_t k = 0; k < beats.size(); k++) {
      float d = t - beats[k], iv = k + 1 < beats.size() ? beats[k + 1] - beats[k] : 0.8f;
      if (d < -0.4f || d > 1.6f) continue;
      float sq = sqrtf(iv < 0.4f ? 0.4f : iv);  // QT shortens with rate
      if (ecg)
        x += gain[k] * (0.12f * bump(d, -0.16f * sq, 0.02f) - 0.12f * bump(d, -0.026f, 0.008f) +
                        bump(d, 0, 0.011f) - 0.2f * bump(d, 0.028f, 0.009f) +
                        b.tWave * bump(d, 0.30f * sq, 0.045f * sq));
      else {
        float w = iv > 1 ? 1 : iv;  // pulse shape compresses at speed
        float up = d < 0 ? 0 : d < 0.13f * w ? 0.5f - 0.5f * cosf(3.14159f * d / (0.13f * w))
                                             : expf(-(d - 0.13f * w) / (0.25f * w));
        x += gain[k] * (up + b.dicrotic * bump(d, 0.42f * w, 0.05f * w));
      }
    }
    x *= b.signal;
    x += b.mains * sinf(6.2831853f * 50.0f * t + phase);
    x += b.noise * r.normal() + b.wander * sinf(6.2831853f * 0.22f * t + phase);
    float v = rest + scale * x;
    for (float j : joltAt)
      if (t > j && t < j + 0.6f)
        v += (ecg ? 1300 : 30000) * expf(-(t - j) / 0.2f) * (r.uniform() > 0.5f ? 1 : -1);
    if (ecg) v = v < 0 ? 0 : v > 3300 ? 3300 : roundf(v);
    else v = roundf(v);
    out[i] = v;
  }
  return out;
}
