#include "display.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SCREEN_W 128
#define SCREEN_H 64
#define OLED_ADDRESS 0x3C

static Adafruit_SSD1306 oled(SCREEN_W, SCREEN_H, &Wire, -1);
static bool oledOk = false;

bool displayBegin(){
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS);
  return oledOk;
}

void showMessage(const char* line1, const char* line2) {
  if (!oledOk) return;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println(line1);
  oled.println(line2);
  oled.display();
}

void drawBPM(bool finger, bool bpmValid, int bpm, bool connect){
  if (!oledOk) return;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);

  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.print("BPM");
  oled.setCursor(86,0);
  oled.print(connect ? "BLE: on" : "BLE: --");

  if (!finger) {
    oled.setTextSize(2);
    oled.setCursor(0, 28);
    oled.print("N/A");
  } else {
    oled.setTextSize(4);
    oled.setCursor(0, 22);
    if (bpmValid) oled.print(bpm);
    else oled.print("--");
  }
  oled.display();
}