#include <stdlib.h>
#include "../check.h"
#include "../synth.h"
#include "pebble.h"

struct Result { bool ok; float bpm; float seconds; };

static Result detect(bool ecg, const Body& b, uint32_t seed, float seconds = 25) {
  DetectorTuning t = ecg ? ecgTuning() : ppgTuning();
  BeatDetector d(t);
  std::vector<float> x = synth(ecg, b, seconds, seed);
  for (size_t i = 0; i < x.size(); i++) {
    d.push(x[i]);
    if (d.ready()) return {true, 60000 / d.intervalMs(), i / t.sampleHz};
  }
  return {false, 0, seconds};
}

// Every BPM from 45 to 180 in steps of 5, several people each.
// `needRate`: fraction that must be caught. Wrong answers are never allowed.
static void sweep(Body b, float needRate, float tolerance) {
  for (int ecg = 0; ecg < 2; ecg++) {
    int caught = 0, total = 0; float worst = 0, slowest = 0;
    for (int bpm = 45; bpm <= 180; bpm += 5)
      for (uint32_t seed = 1; seed <= 12; seed++) {
        b.bpm = bpm;
        Result r = detect(ecg, b, seed * 1000 + bpm);
        total++;
        if (!r.ok) continue;
        caught++;
        float err = fabsf(r.bpm - bpm) / bpm;
        if (err > worst) worst = err;
        if (r.seconds > slowest) slowest = r.seconds;
        CHECK(err <= tolerance, "%s at %d BPM returned %.1f", ecg ? "ECG" : "PPG", bpm, r.bpm);
      }
    printf("     %s caught %d/%d, worst error %.1f%%, slowest %.1f s\n", ecg ? "ECG" : "PPG",
           caught, total, worst * 100, slowest);
    CHECK(caught >= needRate * total, "%s caught only %d of %d", ecg ? "ECG" : "PPG", caught, total);
  }
}

static void never(const Body& b, float seconds = 25) {
  for (int ecg = 0; ecg < 2; ecg++)
    for (uint32_t seed = 1; seed <= 300; seed++) {
      Result r = detect(ecg, b, seed, seconds);
      CHECK(!r.ok, "%s seed %u invented %.0f BPM", ecg ? "ECG" : "PPG", seed, r.bpm);
    }
}

// --------------------------------------------------------------- real hearts
void clean_signal_45_to_180() { Body b; b.hrv = 0.01f; b.breath = 0; sweep(b, 1.0f, 0.02f); }
void natural_variation() { sweep(Body(), 0.98f, 0.06f); }
void mains_hum_twice_the_beat() { Body b; b.mains = 2.0f; sweep(b, 0.98f, 0.06f); }
void noisy_contact() { Body b; b.noise = 0.12f; b.wander = 0.8f; sweep(b, 0.90f, 0.06f); }
void movement_during_capture() { Body b; b.jolts = 2; sweep(b, 0.90f, 0.06f); }
void missed_beats_are_outliers() { Body b; b.dropBeats = 0.08f; sweep(b, 0.90f, 0.06f); }
void tall_t_wave_not_counted_twice() { Body b; b.tWave = 0.6f; sweep(b, 0.95f, 0.06f); }
void strong_dicrotic_notch() { Body b; b.dicrotic = 0.5f; sweep(b, 0.90f, 0.06f); }

// ----------------------------------------------- things that are not a heart
void silence_gives_nothing() { Body b; b.signal = b.noise = b.wander = 0; never(b); }
void noise_gives_nothing() { Body b; b.signal = 0; b.noise = 0.3f; never(b); }
void mains_alone_gives_nothing() { Body b; b.signal = 0; b.mains = 1.5f; b.noise = 0.02f; never(b); }
void fidgeting_gives_nothing() { Body b; b.signal = 0; b.jolts = 20; never(b); }

// Random spacing can look regular by luck for a few beats, so this one is a
// measured rate, not "never". See DECISIONS.md.
void chaotic_pulses_rarely_pass() {
  Body b; b.chaotic = true;
  for (int ecg = 0; ecg < 2; ecg++) {
    int bad = 0;
    for (uint32_t s = 1; s <= 500; s++) bad += detect(ecg, b, s).ok;
    printf("     %s accepted %d/500 random-rhythm recordings\n", ecg ? "ECG" : "PPG", bad);
    CHECK(bad <= 15, "%s accepted %d of 500", ecg ? "ECG" : "PPG", bad);
  }
}

// --------------------------------------------------------------------- light
void lub_dub_shape() {
  for (int bpm = 45; bpm <= 180; bpm++) {
    float iv = 60000.0f / bpm, prev = lubDub(0, iv), top = 0, topAt = 0, low = 1;
    int peaks = 0; float last = 0;
    for (float t = 1; t <= iv; t++) {
      float v = lubDub(t, iv);
      CHECK(v >= 0 && v <= 1, "out of range at %d BPM", bpm);
      CHECK(fabsf(v - prev) < 0.06f, "hard edge at %d BPM, %.0f ms", bpm, t);
      if (v - prev <= 0 && last > 0) peaks++;
      if (v != prev) last = v - prev;
      if (v > top) { top = v; topAt = t; }
      if (v < low) low = v;
      prev = v;
    }
    CHECK(top > 0.98f && topAt < iv / 3, "lub is not the strongest at %d BPM", bpm);
    CHECK(peaks == 2, "%d peaks at %d BPM", peaks, bpm);
    CHECK(low < 0.4f, "never gets dim at %d BPM (%.2f)", bpm, low);
    CHECK(fabsf(lubDub(0, iv) - lubDub(iv, iv)) < 0.02f, "jump at the loop, %d BPM", bpm);
  }
}

void battery_scale() {
  float full = batteryScale(4.2f) * (4.2f - cfg::LED_VF);
  float mid = batteryScale(3.7f) * (3.7f - cfg::LED_VF);
  CHECK(fabsf(full - mid) < 0.01f, "brightness changes with charge");
  CHECK(batteryScale(cfg::VBAT_CUTOFF) == 0, "still lit at cutoff");
  CHECK(batteryScale(2.0f) == 0, "bad reading lights LEDs");
}

// ----------------------------------------------------------------- behaviour
struct Rig {
  Pebble p{ecgTuning()};
  std::vector<float> x; size_t at = 0; uint32_t now = 0; float light = 0;
  bool usb = false, sensor = true;
  explicit Rig(const Body& b, uint32_t seed = 7) : x(synth(true, b, 60, seed)) {}
  void run(uint32_t ms, bool touch) {
    for (uint32_t end = now + ms; now < end; now += 20) {
      float s[5]; for (float& v : s) v = x[at++ % x.size()];
      light = p.step(now, touch, usb, sensor, s, 5);
    }
  }
};

void capture_then_playback_forever() {
  Rig r{Body()};
  r.run(2000, false); CHECK(r.p.state() == State::WaitingForTouch, "not waiting after boot");
  r.run(20000, true); CHECK(r.p.state() == State::Playback, "did not reach playback");
  float iv = r.p.intervalMs();
  CHECK(fabsf(60000 / iv - 70) < 5, "%.1f BPM", 60000 / iv);
  r.run(3600000, false); CHECK(r.p.state() == State::Playback && r.p.intervalMs() == iv, "drifted");
  r.run(5000, true); CHECK(r.p.intervalMs() == iv, "touch changed a stored beat");
}
void letting_go_fails_then_retries() {
  Rig r{Body()};
  r.run(2000, false); r.run(3000, true); CHECK(r.p.state() == State::Capturing, "not capturing");
  r.run(600, false); CHECK(r.p.state() == State::FailedCapture, "did not fail");
  CHECK(r.p.intervalMs() == 0, "kept a beat it never caught");
  r.run(3000, false); CHECK(r.p.state() == State::WaitingForTouch, "did not reset");
  r.run(20000, true); CHECK(r.p.state() == State::Playback, "second try failed");
}
void no_heart_times_out() {
  Body b; b.signal = 0; Rig r(b);
  r.run(2000, false); r.run(26500, true);
  CHECK(r.p.state() == State::FailedCapture, "did not time out");
  r.run(20000, true); CHECK(r.p.state() == State::WaitingForTouch, "retried without letting go");
  CHECK(r.p.intervalMs() == 0, "invented a beat");
}
void usb_blocks_capture() {
  Rig r{Body()}; r.usb = true;
  r.run(2000, false); r.run(20000, true);
  CHECK(r.p.state() == State::WaitingForTouch && r.p.intervalMs() == 0, "captured on USB");
  r.usb = false; r.run(1000, true);
  CHECK(r.p.state() == State::WaitingForTouch, "unplugging mid-hold started a capture");
}
void usb_aborts_capture() {
  Rig r{Body()};
  r.run(2000, false); r.run(3000, true); r.usb = true; r.run(40, true);
  CHECK(r.p.state() == State::FailedCapture, "kept sensing after USB arrived");
}
void holding_light_never_pulses() {
  Rig r{Body()}; r.run(2000, false); r.run(400, true);
  float prev = 0;
  while (r.p.state() == State::Capturing) {
    CHECK(r.light >= prev, "glow dipped during capture"); prev = r.light; r.run(20, true);
  }
  CHECK(r.p.state() == State::Playback, "did not finish");
}
void missing_sensor_stays_dark() {
  Rig r{Body()}; r.sensor = false; r.run(10000, true);
  CHECK(r.p.state() == State::WaitingForTouch && r.light == 0, "lit with no sensor");
}

int main() {
  RUN(clean_signal_45_to_180); RUN(natural_variation); RUN(mains_hum_twice_the_beat);
  RUN(noisy_contact); RUN(movement_during_capture); RUN(missed_beats_are_outliers);
  RUN(tall_t_wave_not_counted_twice); RUN(strong_dicrotic_notch);
  RUN(silence_gives_nothing); RUN(noise_gives_nothing); RUN(mains_alone_gives_nothing);
  RUN(fidgeting_gives_nothing); RUN(chaotic_pulses_rarely_pass);
  RUN(lub_dub_shape); RUN(battery_scale);
  RUN(capture_then_playback_forever); RUN(letting_go_fails_then_retries); RUN(no_heart_times_out);
  RUN(usb_blocks_capture); RUN(usb_aborts_capture); RUN(holding_light_never_pulses);
  RUN(missing_sensor_stays_dark);
  printf("DONE %d failed\n", g_failed);
  return g_failed ? 1 : 0;
}
