#include <Wire.h>
#include "MAX30105.h"
#include "heartRate.h"
#include "display.h"

MAX30105 particleSensor;
const byte RATE_SIZE = 4;
const long FINGER_HOLD = 50000;
byte rates[RATE_SIZE];
byte ratespot = 0;
byte ratefill = 0;
long lastBeat = 0;
float beatPerMin = 0;
int beatAvg = 0;

unsigned long lastDisplay = 0, lastSerial = 0;

void setup(){
  Serial.begin(115200);
  
  Wire.begin();
  Wire.setClock(400000);

  if (!displayBegin()) Serial.println("OLED not found (check wiring / address 0x3C vs 0x3D)");
  showMessage("Starting...");
  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)) {
    Serial.println("MAX30102 N/A");
    showMessage("max30102", "not found");
    while (1);
  }
  particleSensor.setup();
  particleSensor.setPulseAmplitudeRed(0x0A);
  particleSensor.setPulseAmplitudeGreen(0);
}

void loop(){
  long irValue = particleSensor.getIR();
  bool finger = irValue > FINGER_HOLD;

  if(!finger){
    ratespot = 0;
    ratefill = 0;
    beatAvg = 0;
  } else if (checkForBeat(irValue)){
    long delta = millis()-lastBeat;
    lastBeat = millis();
    beatPerMin = 60/(delta/1000.0);

    if(beatPerMin < 255 && beatPerMin > 20){
      rates[++ratespot] = (byte)beatPerMin;
      ratespot %= RATE_SIZE;
      if (ratefill < RATE_SIZE) ++ratefill;
      
      int sum = 0;
      for (byte i{0}; i<ratefill; ++i) sum += rates[i];
      beatAvg = sum/ratefill;
    }
  }
  unsigned long now = millis();

  if(now - lastDisplay >= 500){
    now = lastDisplay;
    drawBPM(finger, ratefill >= 3, beatAvg);
  }
}
