// The one interface both sensors sit behind. Nothing above this layer knows
// whether a beat came from light in a fingertip or voltage between two hands.
#pragma once
#include <stddef.h>
#include "beat_detector.h"

class PulseSensor {
 public:
  virtual ~PulseSensor() {}
  virtual const char* name() const = 0;
  virtual bool begin() = 0;                 // false = not found
  virtual void standby() = 0;               // cheapest mode that still notices touch
  virtual void startCapture() = 0;
  virtual void shutdown() = 0;              // playback: sensing is off for good
  virtual bool touching() = 0;
  // Fill `out` with samples that arrived since the last call.
  virtual size_t read(float* out, size_t max) = 0;
  virtual DetectorTuning tuning() const = 0;
};
