#pragma once
#include <Arduino.h>

bool displayBegin();
void drawBPM(bool finger, bool bpmValid, int bpm, bool connect);
void showMessage(const char* line1 = "", const char* line2 = "");