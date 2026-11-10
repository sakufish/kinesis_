#include <Wire.h>
#include "MAX30105.h"
#include "heartRate.h"

MAX30105 particleSensor;
const byte RATE_SIZE = 4;
byte rates[RATE_SIZE];
byte ratespot;
long lastBeat = 0;

float BeatPerMin;
int beatAvg;

void setup(){
  Serial.begin(9600);

  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)){
    Serial.println("not found");
    while (1)
      ;
  }

  particleSensor.setup();
  particleSensor.setPulseAmplitudeRed(0x0A);
  particleSensor.setPulseAmplitudeGreen(0);
}

void loop(){
  long irValue = particleSensor.getIR();
  if (checkForBeat(irValue) == true){
    long delta = millis()-lastBeat;
    lastBeat = millis();

    BeatPerMin = 60/(delta/1000.0);

    if (BeatPerMin<255 && BeatPerMin>20){
      rates[ratespot++] = (byte)BeatPerMin; //store in array
      ratespot %= RATE_SIZE; //reset

      //Averaging
      beatAvg = 0;
      for (byte x = 0; x < RATE_SIZE; x++){
        beatAvg += rates[x];
      }
      beatAvg /= RATE_SIZE;
    }
  }

  Serial.print("IR=");
  Serial.print(irValue);
  Serial.print(", BPM=");
  Serial.print(BeatPerMin);
  Serial.print(", Avg BPM=");
  Serial.print(beatAvg);

  if (irValue < 50000)
    Serial.print("No finger?");

  Serial.println();
}
