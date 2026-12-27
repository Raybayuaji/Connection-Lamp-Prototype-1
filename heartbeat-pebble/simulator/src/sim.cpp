// Compiles the real firmware logic to WebAssembly for the simulator.
#include <string.h>
#include "../../firmware/test/synth.h"
#include "pebble.h"
#define EXPORT(name) __attribute__((export_name(#name))) extern "C"

static bool ecg = false;
static Pebble* pebble = nullptr;
static Body body;
static std::vector<float> wave;
static size_t at = 0;
static float acc = 0, trace = 0;
static uint32_t seed = 1, now = 0;
static BeatShape shape;
static float pasted[8192];

EXPORT(power_on) void power_on(int useEcg) {
  ecg = useEcg;
  delete pebble;
  pebble = new Pebble(ecg ? ecgTuning() : ppgTuning());
  pebble->shape = shape;
  now = 0; wave.clear(); at = 0; acc = 0;
}
// who: 0 calm person, 1 fidgeting, 2 nobody's heart (a table, a glove)
EXPORT(touch_with) void touch_with(float bpm, int who, uint32_t s) {
  body = Body();
  body.bpm = bpm;
  body.mains = 0.4f;
  if (who == 1) body.jolts = 60;
  if (who == 2) body.signal = 0;
  seed = s;
  wave = synth(ecg, body, 40, seed);
  at = 0;
}
EXPORT(step) float step(float dt, int touching, int usb) {
  uint32_t ms = (uint32_t)dt;
  now += ms;
  float hz = ecg ? 250 : 100, buf[64];
  size_t n = 0;
  acc += ms * hz / 1000;
  while (acc >= 1 && n < 64) {
    acc -= 1;
    if (touching && !usb && !wave.empty()) { trace = wave[at++ % wave.size()]; buf[n++] = trace; }
  }
  return pebble->step(now, touching && !usb, usb, true, buf, n);
}
EXPORT(state) int state() { return (int)pebble->state(); }
EXPORT(interval) float interval() { return pebble->intervalMs(); }
EXPORT(progress) float progress() { return pebble->detector().progress(); }
EXPORT(raw) float raw() { return trace; }
EXPORT(duty) float duty(float b) { return toDuty(b); }
EXPORT(curve) float curve(float ms, float iv) { return lubDub(ms, iv, shape); }
EXPORT(tune) void tune(float dub, float la, float ld, float da, float dd, float gap, float ember) {
  shape.dubPeak = dub; shape.lubAttack = la; shape.lubDecay = ld;
  shape.dubAttack = da; shape.dubDecay = dd; shape.dubDelayFrac = gap; shape.ember = ember;
  if (pebble) pebble->shape = shape;
}
EXPORT(defaults) float defaults(int i) {
  const float v[] = {cfg::DUB_PEAK, cfg::LUB_ATTACK_MS, cfg::LUB_DECAY_MS, cfg::DUB_ATTACK_MS,
                     cfg::DUB_DECAY_MS, cfg::DUB_DELAY_FRAC, cfg::EMBER};
  return v[i];
}
// Replay a bench recording through the real detector. Returns BPM or 0.
EXPORT(paste_buffer) float* paste_buffer() { return pasted; }
EXPORT(replay) float replay(int n, int useEcg) {
  BeatDetector d(useEcg ? ecgTuning() : ppgTuning());
  for (int i = 0; i < n && !d.ready(); i++) d.push(pasted[i]);
  return d.ready() ? 60000 / d.intervalMs() : 0;
}
