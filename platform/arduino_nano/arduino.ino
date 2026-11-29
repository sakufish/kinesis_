#include <Wire.h>
#include <ArduinoBLE.h>
#include "MAX30105.h"
#include "heartRate.h"
#include "display.h"

#define BMX_CHIP_ID 0xD8
#define SAMPLE_MS 10
#define WIN_STEP_MS 100
#define WIN_SAMPLES 10
#define STABLE_WINDOWS 5
#define PRINT_MS 500

enum Axis : uint8_t { ROLL, PITCH };
enum Ex : uint8_t { IDLE, RAINBOW, WALL, SHOULDER, BICEP, NUM_EX };

struct Movement {
  const char *name;
  uint8_t axis;
  float low;
  float high;
};

const Movement moves[NUM_EX] = {
  {"Idle", PITCH, 0, 0},
  {"Arm rainbows", PITCH, 27, 58},
  {"Wall angels", PITCH, -0.4, 8.4},
  {"Shoulder press", PITCH, 6.5, 12.5},
  {"Bicep curl", ROLL, -27, -11},
};

uint8_t bmxAddr = 0x68;
bool sensorOK = false;
uint32_t readErrors = 0;
float ax, ay, az;
float gx, gy, gz;
float gyroBias[3] = {0, 0, 0};
float roll = 0, pitch = 0, yaw = 0;

float rollBuf[WIN_SAMPLES], pitchBuf[WIN_SAMPLES];
uint8_t wIdx = 0, wCount = 0;
uint8_t candEx = IDLE, candCount = 0;
uint8_t curEx = IDLE;

bool     inRep = false;
uint16_t repCount = 0;

uint32_t lastSample = 0, lastWin = 0, lastPrint = 0;

bool writeReg(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(bmxAddr);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

bool readRegs(uint8_t addr, uint8_t reg, uint8_t *buf, uint8_t n) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}

bool probeAddr(uint8_t addr) {
  uint8_t id = 0;
  if (!readRegs(addr, 0x00, &id, 1)) return false;
  Serial.print(F("Device at 0x")); Serial.print(addr, HEX);
  Serial.print(F(", CHIP_ID = 0x")); Serial.println(id, HEX);
  return id == BMX_CHIP_ID;
}

bool initSensor() {
  if (probeAddr(0x68)) bmxAddr = 0x68;
  else if (probeAddr(0x69)) bmxAddr = 0x69;
  else return false;

  writeReg(0x7E, 0x11); delay(50);
  writeReg(0x7E, 0x15); delay(100);
  writeReg(0x41, 0x05);
  writeReg(0x43, 0x02);
  delay(10);
  return true;
}

static int16_t toInt16(uint8_t lo, uint8_t hi) {
  return (int16_t)((hi << 8) | lo);
}

bool readSensors() {
  uint8_t b[12];
  if (!readRegs(bmxAddr, 0x0C, b, 12)) return false;
  gx = toInt16(b[0], b[1])/65.6 - gyroBias[0];
  gy = toInt16(b[2], b[3])/65.6 - gyroBias[1];
  gz = toInt16(b[4], b[5])/65.6 - gyroBias[2];
  ax = toInt16(b[6], b[7])/8192.0;
  ay = toInt16(b[8], b[9])/8192.0;
  az = toInt16(b[10], b[11])/8192.0;
  return true;
}

void calibrateGyro() {
  float sx = 0, sy = 0, sz = 0;
  const int N = 500;
  for (int i = 0; i < N; i++) {
    if (readSensors()) {
      sx += gx + gyroBias[0];
      sy += gy + gyroBias[1];
      sz += gz + gyroBias[2];
    }
    delay(2);
  }
  gyroBias[0] = sx / N;
  gyroBias[1] = sy / N;
  gyroBias[2] = sz / N;
}

void seedAngles() {
  if (!readSensors()) return;
  roll  = atan2(ay, az) * RAD_TO_DEG;
  pitch = atan2(-ax, sqrt(ay * ay + az * az)) * RAD_TO_DEG;
}

void updateAngles(float dt) {
  float accRoll  = atan2(ay, az) * RAD_TO_DEG;
  float accPitch = atan2(-ax, sqrt(ay * ay + az * az)) * RAD_TO_DEG;
  roll  = 0.98 * (roll  + gx * dt) + 0.02 * accRoll;
  pitch = 0.98 * (pitch + gy * dt) + 0.02 * accPitch;
  yaw  += gz * dt;
}

float angleOf(uint8_t axis) {
  return axis == ROLL ? roll : pitch;
}

Ex classify(float Rr, float Rp) {
  if (Rr < 6 && Rp < 6) return IDLE;
  if (Rr >= 25 && Rr > Rp) return BICEP;
  if (Rp >= 40 && Rp >= Rr) return RAINBOW;
  if (Rp >= 12 && Rr >= 12 && Rp <= 35) return WALL;
  if (Rp >= 8  && Rr < 12) return SHOULDER;
  return IDLE;
}

void updateWindow() {
  rollBuf[wIdx]  = roll;
  pitchBuf[wIdx] = pitch;
  wIdx = (wIdx + 1) % WIN_SAMPLES;
  if (wCount < WIN_SAMPLES) wCount++;
  if (wCount < 5) return;

  float rMin = 999, rMax = -999, pMin = 999, pMax = -999;
  for (uint8_t i = 0; i < wCount; i++) {
    if (rollBuf[i]  < rMin) rMin = rollBuf[i];
    if (rollBuf[i]  > rMax) rMax = rollBuf[i];
    if (pitchBuf[i] < pMin) pMin = pitchBuf[i];
    if (pitchBuf[i] > pMax) pMax = pitchBuf[i];
  }
  Ex ex = classify(rMax - rMin, pMax - pMin);

  if (ex == candEx) {
    candCount++;
  } else {
    candEx = ex;
    candCount = 1;
  }
  if (candCount >= STABLE_WINDOWS && candEx != curEx) {
    curEx = candEx;
    repCount = 0;
    inRep = false;
    Serial.println();
    Serial.print(F(">>> Detected: "));
    Serial.println(moves[curEx].name);
  }
}

void updateReps() {
  if (curEx == IDLE) return;
  const Movement &m = moves[curEx];
  float a = angleOf(m.axis);

  if (!inRep && a > m.high) {
    inRep = true;
  } else if (inRep && a < m.low) {
    inRep = false;
    repCount++;
    Serial.print(F("Rep ")); Serial.print(repCount);
    Serial.print(F(" (")); Serial.print(m.name); Serial.println(F(")"));
  }
}

void printLive() {
  Serial.print(F("Exercise: ")); Serial.print(moves[curEx].name);
  Serial.print(F("   reps ")); Serial.print(repCount);
  Serial.print(F("   roll ")); Serial.print(roll, 1);
  Serial.print(F("   pitch ")); Serial.print(pitch, 1);
  Serial.print(F("   yaw ")); Serial.print(yaw, 1);
  Serial.print(F("   errors ")); Serial.println(readErrors);
}

void imuTick(uint32_t now) {
  if (!sensorOK) return;
  if (now - lastSample < SAMPLE_MS) return;
  float dt = (now - lastSample) / 1000.0;
  if (dt > 0.1) dt = 0.1;            // an OLED redraw can delay a pass; don't let dt jump
  lastSample = now;

  if (!readSensors()) {
    readErrors++;
    return;
  }
  updateAngles(dt);
  updateReps();

  if (now - lastWin >= WIN_STEP_MS) {
    lastWin = now;
    updateWindow();
  }
  if (now - lastPrint >= PRINT_MS) {
    lastPrint = now;
    printLive();
  }
}

MAX30105 particleSensor;
const byte RATE_SIZE = 4;
const long FINGER_HOLD = 50000;
byte rates[RATE_SIZE];
byte ratespot = 0;
byte ratefill = 0;
long lastBeat = 0;
float beatPerMin = 0;
int beatAvg = 0;

BLEService svc("19B10000-E8F2-537E-4F6C-D104768A1214");
BLECharacteristic vitals_char("19B10002-E8F2-537E-4F6C-D104768A1214", BLERead|BLENotify, 4);
BLECharacteristic motion_char("19B10003-E8F2-537E-4F6C-D104768A1214", BLERead|BLENotify, 6);

unsigned long lastDisplay = 0, lastvital = 0, lastMotion = 0;

void setup(){
  Serial.begin(115200);

  Wire.begin();
  Wire.setClock(400000);

  if (!displayBegin()) Serial.println("OLED not found (check wiring / address 0x3C vs 0x3D)");
  showMessage("Starting");

  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)) {
    Serial.println("MAX30102 N/A");
    showMessage("max30102", "not found");
    while (1);
  }
  particleSensor.setup();
  particleSensor.setPulseAmplitudeRed(0x0A);
  particleSensor.setPulseAmplitudeGreen(0);

  sensorOK = initSensor();
  if (sensorOK) {
    showMessage("Keep still", "calibrating...");
    calibrateGyro();
    seedAngles();
    lastSample = lastWin = lastPrint = millis();
    Serial.println(F("IMU ready"));
  } else {
    Serial.println(F("BMX160 not found. Check wiring."));
    showMessage("BMX160", "not found");
    delay(1500);
  }

  if (!BLE.begin()){
    Serial.println("bluetooth not starting");
    showMessage("BLE error");
    while(1);
  }
  BLE.setLocalName("FormTracker");
  BLE.setAdvertisedService(svc);
  svc.addCharacteristic(vitals_char);
  svc.addCharacteristic(motion_char);
  BLE.addService(svc);
  BLE.advertise();
  Serial.println("Advertising as FormTracker");
}

void loop(){
  BLE.poll();
  uint32_t now = millis();

  imuTick(now);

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
      rates[ratespot++] = (byte)beatPerMin;
      ratespot %= RATE_SIZE;
      if (ratefill < RATE_SIZE) ++ratefill;

      int sum = 0;
      for (byte i{0}; i<ratefill; ++i) sum += rates[i];
      beatAvg = sum/ratefill;
    }
  }

  bool connect = BLE.connected();
  bool bpm_valid = finger && ratefill >= 3;

  if (connect && now - lastvital >= 1000){
    lastvital = now;
    uint8_t v[4] = {(uint8_t)(bpm_valid ? beatAvg :0),0,(uint8_t)bpm_valid,0};
    vitals_char.writeValue(v,4);
  }

  if (connect && sensorOK && now - lastMotion >= 100){
    lastMotion = now;
    int16_t r = (int16_t)(roll * 10);
    int16_t p = (int16_t)(pitch * 10);
    uint8_t m[6] = {
      (uint8_t)(r & 0xFF), (uint8_t)((r >> 8) & 0xFF),
      (uint8_t)(p & 0xFF), (uint8_t)((p >> 8) & 0xFF),
      curEx,
      (uint8_t)(repCount > 255 ? 255 : repCount)
    };
    motion_char.writeValue(m, 6);
  }

  if(now - lastDisplay >= 500){
    lastDisplay = now;
    drawBPM(finger, bpm_valid, beatAvg, connect);
  }
}
