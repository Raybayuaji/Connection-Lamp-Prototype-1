// XIAO ESP32-C3 pin map. GPIO2/8/9 are strapping pins and stay unconnected.
#pragma once

constexpr int PIN_ECG_OUT   = 3;   // D1, ADC1: AD8232 OUTPUT
constexpr int PIN_VBAT      = 4;   // D2, ADC1: battery through 220k/220k
constexpr int PIN_USB_SENSE = 5;   // D3: 5V pin through 4.7k/6.8k, internal pull-up ON
constexpr int PIN_LED       = 10;  // D10: MOSFET gate

// D4/D5 are shared: fit ONE sensor at a time.
constexpr int PIN_I2C_SDA   = 6;   // D4: MAX30102 SDA
constexpr int PIN_I2C_SCL   = 7;   // D5: MAX30102 SCL
constexpr int PIN_ECG_LOP   = 20;  // D7: AD8232 LO+
constexpr int PIN_ECG_LOM   = 6;   // D4: AD8232 LO- (three-electrode wiring only)
constexpr int PIN_ECG_SDN   = 21;  // D6: AD8232 SDN, LOW = shut down
