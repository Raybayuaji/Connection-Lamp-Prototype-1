// The behaviour of the object. No hardware in here, so it runs in the tests,
// in the browser simulator and on the board.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "beat_detector.h"
#include "light.h"

enum class State : uint8_t { Boot, WaitingForTouch, Capturing, Playback, FailedCapture };

class Pebble {
 public:
  explicit Pebble(const DetectorTuning& t) : tuning_(t), detector_(t) {}

  // Call often. Returns the perceived brightness to show, 0..1.
  // sensorOk: the sensor answered at boot.
  float step(uint32_t nowMs, bool touching, bool usb, bool sensorOk,
             const float* samples, size_t count);

  State state() const { return state_; }
  float intervalMs() const { return interval_; }  // RAM only. 0 until captured.
  bool  usbLocked() const { return usb_; }
  const BeatDetector& detector() const { return detector_; }
  // Position in the current beat, playback only; <0 during the lead-in.
  float beatPhaseMs(uint32_t nowMs) const;
  BeatShape shape;

 private:
  void enter(State s, uint32_t now);
  DetectorTuning tuning_;
  BeatDetector detector_;
  State state_ = State::Boot;
  uint32_t since_ = 0, touchSince_ = 0, lastTouch_ = 0, lastStep_ = 0;
  bool started_ = false, wasTouching_ = false, mustRelease_ = false, usb_ = false;
  float interval_ = 0, glow_ = 0;
};
