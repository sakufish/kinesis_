#pragma once
#include <Arduino.h>

bool displayBegin();
void drawBPM(bool finger, bool bpmValid, int bpm);
void showMessage(const char* line1 = "", const char* line2 = "");