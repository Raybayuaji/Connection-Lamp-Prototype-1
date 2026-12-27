// Turns raw samples into one trustworthy average beat interval, or nothing.
//
//   raw -> artefact check -> 50 Hz notch -> band-pass -> slope -> energy
//       -> adaptive-threshold peaks -> agreeing intervals -> periodicity check
//
// It would rather say "didn't catch it" than return a guess.
#pragma once
#include <stdint.h>

struct DetectorTuning {
  float sampleHz;
  float highPassHz, lowPassHz;
  float smoothMs;        // energy smoothing window
  bool  risingOnly;      // PPG: only the systolic upstroke counts. ECG: any slope.
  float railLow, railHigh;  // raw samples outside are clipped
  float jumpLimit;       // raw change within 100 ms that can only be movement
  float minEnergy;       // energy below this is electronics noise, not a body
};

DetectorTuning ecgTuning();  // AD8232, ADC millivolts, 250 Hz
DetectorTuning ppgTuning();  // MAX30102, IR counts (inverted), 100 Hz

struct Biquad {
  float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z1 = 0, z2 = 0;
  void lowPass(float fs, float f);
  void highPass(float fs, float f);
  void notch(float fs, float f, float q);
  void settle(float x);  // preload as if x had been the input forever
  float run(float x);
};

class BeatDetector {
 public:
  explicit BeatDetector(const DetectorTuning& t) { reset(t); }
  void reset(const DetectorTuning& t);
  void push(float raw);
  void contactGap() { artefact(); }  // finger or hand lifted for a moment

  bool  ready() const { return intervalMs_ > 0; }
  float intervalMs() const { return intervalMs_; }
  float progress() const;        // 0..1, agreeing intervals so far
  int   beats() const { return totalBeats_; }
  int   artefacts() const { return artefacts_; }

 private:
  static constexpr int kIntervals = 16;
  static constexpr int kEnv = 512;       // 50 Hz energy history, ~10 s
  static constexpr int kSmooth = 64;
  static constexpr int kJump = 32;
  static constexpr int kPeaks = 8;

  void artefact();
  void peakAt(double ms, float height);
  void evaluate();
  float periodicity(float lagMs) const;
  float background() const;
  float typicalPeak() const;

  DetectorTuning t_;
  Biquad notch_, hp_, lp_, lp2_;
  bool primed_;
  uint32_t n_;
  float prev_;
  float smooth_[kSmooth]; int smoothLen_, smoothAt_; double smoothSum_;
  float jump_[kJump]; int jumpLen_, jumpAt_;
  float env_[kEnv]; int envCount_, envAt_, envDiv_; float envAcc_;
  double blankUntil_, warmUntil_;
  float peakHeight_; double peakMs_; bool climbing_;
  float e1_, e2_;
  float recentPeaks_[kPeaks]; int peakCount_;
  double lastBeat_; bool chain_;
  float iv_[kIntervals]; int ivCount_;
  int agree_, totalBeats_, artefacts_;
  float intervalMs_;
};
