// Heartbeat Pebble V0.1. Compiles; NOT YET TESTED ON HARDWARE.
// All behaviour is in lib/pebble_core. This file only connects it to the board.
#include <Arduino.h>
#include "driver/gpio.h"
#include "driver/ledc.h"
#include "esp_sleep.h"
#include "soc/usb_serial_jtag_struct.h"
#include "pebble.h"
#include "pins.h"

#if defined(SENSOR_AD8232)
#include "sensor_ad8232.h"
static Ad8232Sensor sensor;
#else
#include "sensor_max30102.h"
static Max30102Sensor sensor;
#endif

static Pebble pebble(sensor.tuning());
static bool sensorOk = false;
static float vbat = 0;
static uint32_t vbatAt = 0;
static int lowCount = 0;

// ------------------------------------------------------------------ the light
// 12-bit PWM from the RC oscillator, because that clock survives light sleep.
static void lightBegin() {
  ledc_timer_config_t t = {};
  t.speed_mode = LEDC_LOW_SPEED_MODE;
  t.duty_resolution = LEDC_TIMER_12_BIT;
  t.timer_num = LEDC_TIMER_0;
  t.freq_hz = 2000;
  t.clk_cfg = LEDC_USE_RC_FAST_CLK;
  ESP_ERROR_CHECK(ledc_timer_config(&t));
  ledc_channel_config_t c = {};
  c.gpio_num = PIN_LED;
  c.speed_mode = LEDC_LOW_SPEED_MODE;
  c.channel = LEDC_CHANNEL_0;
  c.timer_sel = LEDC_TIMER_0;
  c.sleep_mode = LEDC_SLEEP_MODE_KEEP_ALIVE;
  ESP_ERROR_CHECK(ledc_channel_config(&c));
  // Keep driving these pins during light sleep instead of letting them float.
  gpio_sleep_sel_dis((gpio_num_t)PIN_LED);
  gpio_sleep_sel_dis((gpio_num_t)PIN_ECG_SDN);
}
static void lightSet(float brightness) {
  uint32_t duty = lroundf(toDuty(brightness) * batteryScale(vbat) * 4095);
  ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, duty);
  ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0);
}

// --------------------------------------------------------------- power inputs
// Two independent signs of USB; either one blocks capture. The pull-up makes a
// broken sense wire read as "USB present", which is the safe direction.
static bool usbPresent() {
  static uint32_t lastFrame = 0, movedAt = 0;
  static bool seen = false;
  uint32_t f = USB_SERIAL_JTAG.fram_num.sof_frame_index;  // host heartbeat, 1 kHz
  if (f != lastFrame) { lastFrame = f; movedAt = millis(); seen = true; }
  bool host = seen && millis() - movedAt < 100;
  return host || digitalRead(PIN_USB_SENSE);
}

static void batteryRead() {
  if (vbat && millis() - vbatAt < 2000) return;
  uint32_t mv = 0;
  for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_VBAT);
  float v = 2 * mv / 16 / 1000.0f;
  vbat = vbat ? vbat + 0.2f * (v - vbat) : v;
  vbatAt = millis();
}

static void sleepForever() {
  sensor.shutdown();
  lightSet(0);
  ledc_stop(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, 0);
  esp_deep_sleep_start();  // only the power switch wakes it
}

#ifdef BRINGUP
// USB is off-limits while anyone is touching the sensor, so nothing can be
// watched live. Instead the last 20 s are kept in RAM and printed as CSV once
// USB is plugged in, hands off. Paste that into the simulator to replay it.
static constexpr int kRecord = 5000;
static float record[kRecord];
static uint32_t recorded = 0;
static void remember(const float* x, size_t n) {
  for (size_t i = 0; i < n; i++) record[recorded++ % kRecord] = x[i];
}
static void dump() {
  uint32_t n = recorded < kRecord ? recorded : kRecord;
  Serial.printf("# %s, %.0f Hz, %lu samples\n", sensor.name(), sensor.tuning().sampleHz, n);
  for (uint32_t i = 0; i < n; i++) Serial.printf(i % 25 == 24 ? "%.0f\n" : "%.0f,", record[(recorded - n + i) % kRecord]);
  Serial.println("\n# end");
}
#endif

void setup() {
  lightBegin();
  pinMode(PIN_USB_SENSE, INPUT_PULLUP);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_VBAT, ADC_11db);
  Serial.begin(115200);
#ifndef BRINGUP
  Serial.setTxTimeoutMs(0);  // never let logging stall the light
#endif
  delay(20);
  batteryRead();
  sensorOk = sensor.begin();
  Serial.printf("Heartbeat Pebble V0.1, %s %s\n", sensor.name(), sensorOk ? "ready" : "NOT FOUND");
}

void loop() {
  static State was = State::Boot;
  static bool sensing = true;
  float samples[32];

  bool usb = usbPresent();
  batteryRead();
  if (!usb && vbat <= cfg::VBAT_CUTOFF) { if (++lowCount > 100) sleepForever(); }
  else lowCount = 0;

  // On USB the sensor is off, so nothing is measured through a mains-tied body.
  bool wanted = sensorOk && !usb && pebble.state() != State::Playback;
  if (wanted != sensing && sensorOk) { wanted ? sensor.standby() : sensor.shutdown(); sensing = wanted; }

  size_t n = sensing ? sensor.read(samples, 32) : 0;
  bool touch = sensing && sensor.touching();
  lightSet(pebble.step(millis(), touch, usb, sensorOk, samples, n));

  State now = pebble.state();
  if (now != was) {
    if (now == State::Capturing) sensor.startCapture();
    if (was == State::Capturing && now != State::Playback && sensing) sensor.standby();
    static const char* names[] = {"boot", "waiting", "capturing", "playback", "failed"};
    Serial.printf("state: %s\n", names[(int)now]);
    if (now == State::Playback)
      Serial.printf("caught %.0f ms = %.1f BPM\n", pebble.intervalMs(), 60000 / pebble.intervalMs());
    was = now;
  }

#ifdef BRINGUP
  if (now == State::Capturing) remember(samples, n);
  static uint32_t said = 0;
  if (usb && millis() - said >= 1000) {
    said = millis();
    Serial.printf("sensor=%d usb_pin=%d vbat=%.2f state=%d samples=%lu  (send d to dump)\n", sensorOk,
                  digitalRead(PIN_USB_SENSE), vbat, (int)now, recorded);
  }
  if (Serial.available() && Serial.read() == 'd') dump();
  delay(8);
#else
  if (now == State::Playback && !usb) {
    // The PWM keeps running while the processor naps between light steps.
    esp_sleep_enable_timer_wakeup(cfg::FRAME_MS * 1000);
    esp_light_sleep_start();
  } else {
    delay(8);
  }
#endif
}
