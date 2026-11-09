#include <Wire.h>
#include "MAX30105.h"

MAX30105 particleSensor;

void setup(){
  Serial.begin(9600);

  if (particleSensor.begin() == false){
    Serial.println("not found");
    while (1)
      ;
  }

  particleSensor.setup();
}

void loop(){
  Serial.print(particleSensor.getRed());
  Serial.print(", ");
  Serial.println(particleSensor.getIR());
}