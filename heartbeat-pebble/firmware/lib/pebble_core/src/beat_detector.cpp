#include "beat_detector.h"
#include <math.h>
#include <string.h>
#include "pebble_config.h"

namespace {
constexpr float kPi = 3.14159265f;
constexpr float kWarmMs = 1500;     // learn signal size before trusting peaks
constexpr float kBlankMs = 500;     // ignore everything this long after a jolt
constexpr float kRefractoryMs = 260;  // under the 333 ms beat of 180 BPM; masks T waves

float medianOf(const float* v, int n) {
  float s[512];
  if (n > 512) n = 512;
  memcpy(s, v, n * sizeof(float));
  for (int gap = n / 2; gap > 0; gap /= 2)
    for (int i = gap; i < n; i++) {
      float x = s[i];
      int j = i;
      for (; j >= gap && s[j - gap] > x; j -= gap) s[j] = s[j - gap];
      s[j] = x;
    }
  if (n == 0) return 0;
  return n % 2 ? s[n / 2] : 0.5f * (s[n / 2 - 1] + s[n / 2]);
}
}  // namespace

DetectorTuning ecgTuning() { return {250, 8, 22, 90, false, 60, 3000, 900, 0.02f}; }
DetectorTuning ppgTuning() { return {100, 0.6f, 6, 110, true, -262000, -5000, 6000, 1.0f}; }

void Biquad::lowPass(float fs, float f) {
  float w = 2 * kPi * f / fs, c = cosf(w), a = sinf(w) * 0.70710678f, a0 = 1 + a;
  b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; a1 = -2 * c / a0; a2 = (1 - a) / a0;
}
void Biquad::highPass(float fs, float f) {
  float w = 2 * kPi * f / fs, c = cosf(w), a = sinf(w) * 0.70710678f, a0 = 1 + a;
  b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; a1 = -2 * c / a0; a2 = (1 - a) / a0;
}
void Biquad::notch(float fs, float f, float q) {
  if (f >= 0.45f * fs) { b0 = 1; b1 = b2 = a1 = a2 = 0; return; }  // low-pass handles it
  float w = 2 * kPi * f / fs, c = cosf(w), a = sinf(w) / (2 * q), a0 = 1 + a;
  b0 = b2 = 1 / a0; b1 = a1 = -2 * c / a0; a2 = (1 - a) / a0;
}
void Biquad::settle(float x) {
  float y = x * (b0 + b1 + b2) / (1 + a1 + a2);
  z2 = b2 * x - a2 * y;
  z1 = b1 * x - a1 * y + z2;
}
float Biquad::run(float x) {
  float y = b0 * x + z1;
  z1 = b1 * x - a1 * y + z2;
  z2 = b2 * x - a2 * y;
  return y;
}

void BeatDetector::reset(const DetectorTuning& t) {
  t_ = t;
  notch_ = Biquad(); hp_ = Biquad(); lp_ = Biquad(); lp2_ = Biquad();
  notch_.notch(t.sampleHz, 50, 5);
  hp_.highPass(t.sampleHz, t.highPassHz);
  lp_.lowPass(t.sampleHz, t.lowPassHz);
  lp2_.lowPass(t.sampleHz, t.lowPassHz);
  primed_ = false; n_ = 0; prev_ = 0;
  memset(smooth_, 0, sizeof smooth_); smoothSum_ = 0; smoothAt_ = 0;
  smoothLen_ = (int)(t.smoothMs * t.sampleHz / 1000 + 0.5f);
  if (smoothLen_ < 1) smoothLen_ = 1;
  if (smoothLen_ > kSmooth) smoothLen_ = kSmooth;
  jumpLen_ = (int)(0.1f * t.sampleHz);
  if (jumpLen_ > kJump) jumpLen_ = kJump;
  jumpAt_ = 0;
  envCount_ = envAt_ = envDiv_ = 0; envAcc_ = 0;
  blankUntil_ = 0; warmUntil_ = kWarmMs;
  peakHeight_ = 0; peakMs_ = 0; climbing_ = false; e1_ = e2_ = 0;
  peakCount_ = 0; lastBeat_ = -1e9; chain_ = false;
  ivCount_ = 0; agree_ = 0; totalBeats_ = 0; artefacts_ = 0; intervalMs_ = 0;
}

float BeatDetector::progress() const {
  if (ready()) return 1;
  float p = (float)agree_ / cfg::INTERVALS_NEEDED;
  return p > 1 ? 1 : p;
}

// A jolt makes the beats on either side of it unusable as an interval.
void BeatDetector::artefact() {
  double now = 1000.0 * n_ / t_.sampleHz;
  if (now >= blankUntil_) artefacts_++;
  blankUntil_ = now + kBlankMs;
  chain_ = false;
  climbing_ = false;
  peakHeight_ = 0;
}

float BeatDetector::background() const { return medianOf(env_, envCount_); }

float BeatDetector::typicalPeak() const {
  return medianOf(recentPeaks_, peakCount_ < kPeaks ? peakCount_ : kPeaks);
}

void BeatDetector::push(float raw) {
  if (ready()) return;
  double now = 1000.0 * n_ / t_.sampleHz;
  if (!primed_) {
    notch_.settle(raw);
    hp_.settle(raw);  // removes the resting level, so the low-passes start at zero
    for (int i = 0; i < kJump; i++) jump_[i] = raw;
    primed_ = true;
  }

  float before = jump_[jumpAt_];
  jump_[jumpAt_] = raw;
  jumpAt_ = (jumpAt_ + 1) % jumpLen_;
  bool jolt = raw < t_.railLow || raw > t_.railHigh || fabsf(raw - before) > t_.jumpLimit;

  float y = lp2_.run(lp_.run(hp_.run(notch_.run(raw))));
  float d = (y - prev_) * t_.sampleHz / 100;  // same scale at any sample rate
  prev_ = y;
  n_++;
  if (n_ < 3) d = 0;
  if (t_.risingOnly && d < 0) d = 0;
  float sq = d * d;
  if (jolt) artefact();
  bool blank = now < blankUntil_;
  if (blank) sq = 0;

  smoothSum_ += sq - smooth_[smoothAt_];
  smooth_[smoothAt_] = sq;
  smoothAt_ = (smoothAt_ + 1) % smoothLen_;
  float e = sqrtf((float)(smoothSum_ > 0 ? smoothSum_ / smoothLen_ : 0));

  envAcc_ += e;
  if (++envDiv_ >= (int)(t_.sampleHz / 50 + 0.5f)) {
    env_[envAt_] = envAcc_ / envDiv_;
    envAt_ = (envAt_ + 1) % kEnv;
    if (envCount_ < kEnv) envCount_++;
    envAcc_ = 0; envDiv_ = 0;
  }
  if (blank) { e1_ = e2_ = e; return; }

  // Track one hill at a time; report it once we are clearly down the far side.
  if (e > peakHeight_) {
    peakHeight_ = e; peakMs_ = now; climbing_ = true;
  } else if (climbing_ && (e < 0.5f * peakHeight_ || now - peakMs_ > 200)) {
    climbing_ = false;
    peakAt(peakMs_, peakHeight_);
    peakHeight_ = e;
  } else if (!climbing_ && e < peakHeight_) {
    peakHeight_ = e;
  }
  e2_ = e1_; e1_ = e;
}

void BeatDetector::peakAt(double ms, float height) {
  if (height < t_.minEnergy) return;
  if (ms < warmUntil_) {  // learning: remember sizes only
    recentPeaks_[peakCount_++ % kPeaks] = height;
    return;
  }
  // Warm-up includes small hills, so start from the largest seen.
  float ref = typicalPeak();
  if (totalBeats_ < 3)
    for (int i = 0; i < (peakCount_ < kPeaks ? peakCount_ : kPeaks); i++)
      if (recentPeaks_[i] > ref) ref = recentPeaks_[i];
  double gap = ms - lastBeat_;
  float need = 0.5f * ref;
  if (totalBeats_ && gap > 1600) need *= 0.5f;  // lost it: listen harder
  if (!totalBeats_ && ms > warmUntil_ + 2500) need *= 0.4f;
  if (height < need) return;
  if (gap < kRefractoryMs) return;

  if (totalBeats_ == 0) peakCount_ = 0;  // forget warm-up sizes
  recentPeaks_[peakCount_++ % kPeaks] = height;
  totalBeats_++;
  if (chain_) {
    if (ivCount_ == kIntervals) {
      memmove(iv_, iv_ + 1, (kIntervals - 1) * sizeof(float));
      ivCount_--;
    }
    iv_[ivCount_++] = (float)gap;
  }
  lastBeat_ = ms;
  chain_ = true;
  evaluate();
}

void BeatDetector::evaluate() {
  int n = ivCount_ < cfg::INTERVAL_WINDOW ? ivCount_ : cfg::INTERVAL_WINDOW;
  const float* w = iv_ + ivCount_ - n;
  float med = medianOf(w, n), sum = 0;
  int good = 0;
  for (int i = 0; i < n; i++)
    if (fabsf(w[i] - med) <= cfg::INTERVAL_TOL * med) { sum += w[i]; good++; }
  agree_ = good;
  if (good < cfg::INTERVALS_NEEDED) return;

  float mean = sum / good;
  // 3% slack so a true 45 or 180 BPM is not rejected by rounding.
  if (mean < 60000 / cfg::BPM_MAX * 0.97f || mean > 60000 / cfg::BPM_MIN * 1.03f) return;
  if (typicalPeak() < cfg::MIN_PEAK_RATIO * background()) {
    // Fast hearts leave little quiet between beats, so periodicity must carry it.
    if (mean > 700 || periodicity(mean) < 0.75f) return;
  }
  float p = periodicity(mean);
  if (p < cfg::MIN_PERIODICITY) return;
  // If half the interval fits just as well we are counting every other beat.
  if (mean / 2 >= 60000 / cfg::BPM_MAX && periodicity(mean / 2) > 0.85f * p) return;
  intervalMs_ = mean;
}

// Best normalised autocorrelation of the energy history near one lag. Real
// rhythms vary beat to beat, so search a little to each side.
float BeatDetector::periodicity(float lagMs) const {
  static float x[kEnv];
  int len = envCount_;
  int start = envCount_ < kEnv ? 0 : envAt_;
  int skip = envCount_ < kEnv ? (int)(kWarmMs / 20 / 2) : 0;
  len -= skip;
  float mean = 0;
  for (int i = 0; i < len; i++) { x[i] = env_[(start + skip + i) % kEnv]; mean += x[i]; }
  mean /= len;
  for (int i = 0; i < len; i++) x[i] -= mean;
  float best = -1;
  int lo = (int)(lagMs * 0.92f / 20), hi = (int)(lagMs * 1.08f / 20 + 1);
  for (int lag = lo; lag <= hi; lag++) {
    if (lag < 1 || len - lag < 50) continue;
    float xy = 0, xx = 0, yy = 0;
    for (int i = 0; i + lag < len; i++) {
      xy += x[i] * x[i + lag]; xx += x[i] * x[i]; yy += x[i + lag] * x[i + lag];
    }
    float r = xy / (sqrtf(xx * yy) + 1e-9f);
    if (r > best) best = r;
  }
  return best;
}
