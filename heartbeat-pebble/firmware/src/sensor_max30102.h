// MAX30102 fingertip sensor, infrared channel only (invisible to the eye).
// Register addresses cross-checked against SparkFun's MAX3010x library.
// UNTESTED ON HARDWARE.
#pragma once
#include <Arduino.h>
#include <Wire.h>
#include "pins.h"
#include "pulse_sensor.h"

class Max30102Sensor : public PulseSensor {
 public:
  const char* name() const override { return "MAX30102"; }

  bool begin() override {
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL, 400000);
    Wire.setTimeOut(20);
    if (get(0xFF) != 0x15) return false;  // part ID
    put(0x09, 0x40);                      // reset
    for (int i = 0; i < 50 && (get(0x09) & 0x40); i++) delay(2);
    put(0x08, 0x50);  // average 4, FIFO rolls over
    put(0x0A, 0x2F);  // 4096 nA range, 400 Hz (/4 = 100 Hz), 411 us = 18 bit
    standby();
    return true;
  }
  void standby() override { lastIr_ = 0; run(kIdleLed); }
  void startCapture() override { run(kCaptureLed); }
  void shutdown() override { put(0x09, 0x80); awake_ = false; }

  bool touching() override { return awake_ && lastIr_ > kFinger; }

  size_t read(float* out, size_t max) override {
    if (!awake_) return 0;
    int wr = get(0x04), rd = get(0x06);
    if (wr < 0 || rd < 0) { lastIr_ = 0; return 0; }  // bus fault = no finger
    size_t have = (wr - rd) & 0x1F, n = 0;
    while (n < have && n < max) {
      Wire.beginTransmission(kAddr);
      Wire.write(0x07);
      if (Wire.endTransmission(false) || Wire.requestFrom(kAddr, 6) != 6) break;
      for (int i = 0; i < 3; i++) Wire.read();  // red slot, LED off
      uint32_t ir = Wire.read() << 16;
      ir |= Wire.read() << 8;
      ir |= Wire.read();
      ir &= 0x3FFFF;
      lastIr_ = ir;
      out[n++] = -(float)ir;  // more blood = less light, so flip it
    }
    return n;
  }
  DetectorTuning tuning() const override { return ppgTuning(); }

 private:
  static constexpr uint8_t kAddr = 0x57;
  static constexpr uint8_t kIdleLed = 0x0A;     // ~2 mA pulses
  static constexpr uint8_t kCaptureLed = 0x24;  // ~7 mA pulses
  static constexpr uint32_t kFinger = 20000;    // counts. CHECK in bring-up: T4.
  uint32_t lastIr_ = 0;
  bool awake_ = false;

  void run(uint8_t irCurrent) {
    put(0x0C, 0);           // red off
    put(0x0D, irCurrent);   // infrared
    put(0x04, 0); put(0x05, 0); put(0x06, 0);  // empty the FIFO
    put(0x09, 0x03);        // red + IR mode, awake
    awake_ = true;
  }
  void put(uint8_t reg, uint8_t v) {
    Wire.beginTransmission(kAddr);
    Wire.write(reg); Wire.write(v);
    Wire.endTransmission();
  }
  int get(uint8_t reg) {
    Wire.beginTransmission(kAddr);
    Wire.write(reg);
    if (Wire.endTransmission(false) || Wire.requestFrom(kAddr, 1) != 1) return -1;
    return Wire.read();
  }
};
