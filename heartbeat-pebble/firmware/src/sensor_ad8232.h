// AD8232 with one electrode per hand. The module MUST be reworked for
// two-electrode use first: hardware/WIRING.md. BATTERY POWER ONLY.
// UNTESTED ON HARDWARE.
#pragma once
#include <Arduino.h>
#include "esp_timer.h"
#include "pins.h"
#include "pulse_sensor.h"

// 1 = stock module wiring with a third (RL) electrode fitted.
#ifndef ECG_THREE_ELECTRODES
#define ECG_THREE_ELECTRODES 0
#endif

class Ad8232Sensor : public PulseSensor {
 public:
  const char* name() const override { return "AD8232"; }

  // An analogue part cannot identify itself; bring-up test T5 checks it.
  bool begin() override {
    pinMode(PIN_ECG_SDN, OUTPUT);
    // Pull-ups: a broken wire reads as "electrode off", not as contact.
    pinMode(PIN_ECG_LOP, INPUT_PULLUP);
    if (ECG_THREE_ELECTRODES) pinMode(PIN_ECG_LOM, INPUT_PULLUP);
    analogReadResolution(12);
    analogSetPinAttenuation(PIN_ECG_OUT, ADC_11db);
    esp_timer_create_args_t a = {};
    a.callback = &Ad8232Sensor::tick;
    a.arg = this;
    a.name = "ecg";
    if (esp_timer_create(&a, &timer_) != ESP_OK) return false;
    standby();
    return true;
  }
  void standby() override {
    digitalWrite(PIN_ECG_SDN, HIGH);
    start();
  }
  void startCapture() override { tail_ = head_; }
  void shutdown() override {
    if (running_) esp_timer_stop(timer_);
    running_ = false;
    digitalWrite(PIN_ECG_SDN, LOW);
  }
  bool touching() override {
    if (!running_) return false;
    if (digitalRead(PIN_ECG_LOP)) return false;
    return !ECG_THREE_ELECTRODES || !digitalRead(PIN_ECG_LOM);
  }
  size_t read(float* out, size_t max) override {
    size_t n = 0;
    while (tail_ != head_ && n < max) { out[n++] = ring_[tail_]; tail_ = (tail_ + 1) % kRing; }
    return n;
  }
  DetectorTuning tuning() const override { return ecgTuning(); }

 private:
  static constexpr int kRing = 128;  // half a second at 250 Hz
  static constexpr int kPerSample = 4;  // 1 kHz reads averaged down: softens ADC noise
  volatile uint16_t ring_[kRing] = {};
  volatile int head_ = 0;
  int tail_ = 0, count_ = 0;
  uint32_t sum_ = 0;
  bool running_ = false;
  esp_timer_handle_t timer_ = nullptr;

  void start() {
    if (running_) return;
    running_ = esp_timer_start_periodic(timer_, 1000) == ESP_OK;
  }
  static void tick(void* self) {
    auto* s = static_cast<Ad8232Sensor*>(self);
    s->sum_ += analogReadMilliVolts(PIN_ECG_OUT);
    if (++s->count_ < kPerSample) return;
    s->ring_[s->head_] = s->sum_ / kPerSample;
    s->head_ = (s->head_ + 1) % kRing;
    s->sum_ = 0; s->count_ = 0;
  }
};
