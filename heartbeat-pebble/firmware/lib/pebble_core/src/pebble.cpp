#include "pebble.h"
#include <math.h>

void Pebble::enter(State s, uint32_t now) {
  state_ = s;
  since_ = now;
  if (s == State::Capturing) { detector_.reset(tuning_); glow_ = 0; lastTouch_ = now; }
}

float Pebble::beatPhaseMs(uint32_t now) const {
  uint32_t t = now - since_;
  if (t < cfg::CAUGHT_FADE_MS) return -1;
  return (float)fmod((double)(t - cfg::CAUGHT_FADE_MS), (double)interval_);
}

float Pebble::step(uint32_t now, bool touching, bool usb, bool sensorOk,
                   const float* samples, size_t count) {
  if (!started_) { started_ = true; since_ = lastStep_ = now; }
  uint32_t dt = now - lastStep_;
  lastStep_ = now;
  usb_ = usb;
  if (touching && !wasTouching_) touchSince_ = now;
  if (touching) lastTouch_ = now;
  if (!touching) mustRelease_ = false;
  wasTouching_ = touching;

  switch (state_) {
    case State::Boot: {  // one slow swell: "I'm on"
      const float total = 1200;
      float t = (float)(now - since_);
      if (t >= total) enter(State::WaitingForTouch, now);
      return 0.25f * (0.5f - 0.5f * cosf(6.2831853f * t / total));
    }

    case State::WaitingForTouch: {
      if (usb) { mustRelease_ = touching; return cfg::USB_LEVEL; }  // never capture on USB
      if (!sensorOk) return 0;  // dark, not a fake invitation to touch
      if (touching && !mustRelease_ && now - touchSince_ >= cfg::CONTACT_STABLE_MS) {
        enter(State::Capturing, now);
        return cfg::HOLD_LEVEL_MIN;
      }
      float t = fmodf((float)(now - since_), cfg::WAIT_PERIOD_MS) / cfg::WAIT_PERIOD_MS;
      return cfg::WAIT_LEVEL * (0.5f - 0.5f * cosf(6.2831853f * t));
    }

    case State::Capturing: {  // steady and rising. Never beats: nothing is caught yet.
      if (usb || now - lastTouch_ > cfg::CONTACT_LOST_MS ||
          now - since_ > cfg::CAPTURE_TIMEOUT_MS) {
        enter(State::FailedCapture, now);
        return 0;
      }
      if (!touching) detector_.contactGap();
      for (size_t i = 0; i < count; i++) detector_.push(samples[i]);
      if (detector_.ready()) {
        interval_ = detector_.intervalMs();
        enter(State::Playback, now);
        return glow_;
      }
      float want = cfg::HOLD_LEVEL_MIN +
                   (cfg::HOLD_LEVEL_MAX - cfg::HOLD_LEVEL_MIN) * detector_.progress();
      if (glow_ < cfg::HOLD_LEVEL_MIN) glow_ = cfg::HOLD_LEVEL_MIN;
      float k = dt / cfg::HOLD_EASE_MS;
      if (want > glow_) glow_ += (want - glow_) * (k > 1 ? 1 : k);  // only ever rises
      return glow_;
    }

    case State::Playback: {
      float ph = beatPhaseMs(now);
      if (ph < 0) {  // glow sinks into the ember, then the first lub
        float u = (float)(now - since_) / cfg::CAUGHT_FADE_MS;
        return glow_ + (shape.ember - glow_) * u * u * (3 - 2 * u);
      }
      return lubDub(ph, interval_, shape);
    }

    case State::FailedCapture: {
      uint32_t t = now - since_, cycle = cfg::FAIL_ON_MS + cfg::FAIL_OFF_MS;
      uint32_t blinks = cycle * cfg::FAIL_BLINKS;
      if (t >= blinks + cfg::FAIL_REST_MS) {
        mustRelease_ = touching;  // let go before trying again
        enter(State::WaitingForTouch, now);
        return 0;
      }
      return t < blinks && t % cycle >= cfg::FAIL_OFF_MS ? cfg::FAIL_LEVEL : 0;
    }
  }
  return 0;
}
