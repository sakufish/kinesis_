#include <Wire.h>

#define BMX_CHIP_ID   0xD8
#define SAMPLE_MS     10      // 100 Hz filter and rep counting
#define WIN_STEP_MS   100     // classify every 100 ms
#define WIN_SAMPLES   10      // 10 x 100 ms = 1 s window
#define STABLE_WINDOWS 5      // exercise must match 5 windows (0.5 s) before switching
#define PRINT_MS      500

// Angle bands for each exercise, from the calibration guide
enum Axis : uint8_t { ROLL, PITCH };
enum Ex : uint8_t { IDLE, RAINBOW, WALL, SHOULDER, BICEP, NUM_EX };

struct Movement {
  const char *name;
  uint8_t axis;
  float low;
  float high;
};

const Movement moves[NUM_EX] = {
  {"Idle",           PITCH,   0,    0},
  {"Arm rainbows",   PITCH,  27,   58},
  {"Wall angels",    PITCH,  -0.4, 8.4},
  {"Shoulder press", PITCH,   6.5, 12.5},
  {"Bicep curl",     ROLL,  -27,  -11},
};

// ---------- Sensor state ----------
uint8_t  bmxAddr = 0x68;
bool     sensorOK = false;
uint32_t readErrors = 0;
float ax, ay, az;                    // g
float gx, gy, gz;                    // deg/s, bias corrected
float gyroBias[3] = {0, 0, 0};
float roll = 0, pitch = 0, yaw = 0;  // deg (yaw drifts, not used for detection)

// ---------- Detection state ----------
float rollBuf[WIN_SAMPLES], pitchBuf[WIN_SAMPLES];
uint8_t wIdx = 0, wCount = 0;
uint8_t candEx = IDLE, candCount = 0;
uint8_t curEx = IDLE;

// ---------- Rep state ----------
bool     inRep = false;
uint16_t repCount = 0;

uint32_t lastSample = 0, lastWin = 0, lastPrint = 0;

// ---------- I2C helpers ----------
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
  if (probeAddr(0x68))      bmxAddr = 0x68;
  else if (probeAddr(0x69)) bmxAddr = 0x69;
  else return false;

  writeReg(0x7E, 0x11); delay(50);     // accelerometer normal mode
  writeReg(0x7E, 0x15); delay(100);    // gyroscope normal mode
  writeReg(0x41, 0x05);                // accelerometer ±4 g
  writeReg(0x43, 0x02);                // gyroscope ±500 dps
  delay(10);
  return true;
}

static int16_t toInt16(uint8_t lo, uint8_t hi) {
  return (int16_t)((hi << 8) | lo);
}

bool readSensors() {
  uint8_t b[12];
  if (!readRegs(bmxAddr, 0x0C, b, 12)) return false;
  gx = toInt16(b[0],  b[1])  / 65.6 - gyroBias[0];
  gy = toInt16(b[2],  b[3])  / 65.6 - gyroBias[1];
  gz = toInt16(b[4],  b[5])  / 65.6 - gyroBias[2];
  ax = toInt16(b[6],  b[7])  / 8192.0;
  ay = toInt16(b[8],  b[9])  / 8192.0;
  az = toInt16(b[10], b[11]) / 8192.0;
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

// ---------- Orientation (complementary filter) ----------
void updateAngles(float dt) {
  float accRoll  = atan2(ay, az) * RAD_TO_DEG;
  float accPitch = atan2(-ax, sqrt(ay * ay + az * az)) * RAD_TO_DEG;
  roll  = 0.98 * (roll  + gx * dt) + 0.02 * accRoll;
  pitch = 0.98 * (pitch + gy * dt) + 0.02 * accPitch;
  yaw  += gz * dt;   // gyro only: drifts, so it is never used for detection
}

float angleOf(uint8_t axis) {
  return axis == ROLL ? roll : pitch;
}

// ---------- Classification from the 1 s window ----------
// Rr = roll range, Rp = pitch range (max minus min over the window).
Ex classify(float Rr, float Rp) {
  if (Rr < 6 && Rp < 6)                 return IDLE;      // not moving
  if (Rr >= 25 && Rr > Rp)              return BICEP;     // large roll-dominant motion
  if (Rp >= 40 && Rp >= Rr)             return RAINBOW;   // very large pitch motion
  if (Rp >= 12 && Rr >= 12 && Rp <= 35) return WALL;      // pitch and roll both moderate
  if (Rp >= 8  && Rr < 12)              return SHOULDER;  // pitch-dominant, little roll
  return IDLE;
}

void updateWindow() {
  rollBuf[wIdx]  = roll;
  pitchBuf[wIdx] = pitch;
  wIdx = (wIdx + 1) % WIN_SAMPLES;
  if (wCount < WIN_SAMPLES) wCount++;
  if (wCount < 5) return;               // need a few samples first

  float rMin = 999, rMax = -999, pMin = 999, pMax = -999;
  for (uint8_t i = 0; i < wCount; i++) {
    if (rollBuf[i]  < rMin) rMin = rollBuf[i];
    if (rollBuf[i]  > rMax) rMax = rollBuf[i];
    if (pitchBuf[i] < pMin) pMin = pitchBuf[i];
    if (pitchBuf[i] > pMax) pMax = pitchBuf[i];
  }
  Ex ex = classify(rMax - rMin, pMax - pMin);

  // Only switch exercises after the same result repeats for STABLE_WINDOWS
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

// ---------- Rep counting for the detected exercise ----------
void updateReps() {
  if (curEx == IDLE) return;
  const Movement &m = moves[curEx];
  float a = angleOf(m.axis);

  if (!inRep && a > m.high) {
    inRep = true;                         // angle went up through the high band
  } else if (inRep && a < m.low) {
    inRep = false;                        // came back down through the low band
    repCount++;
    Serial.print(F("Rep ")); Serial.print(repCount);
    Serial.print(F(" (")); Serial.print(m.name); Serial.println(F(")"));
  }
}

// ---------- Live output ----------
void printLive() {
  Serial.print(F("Exercise: ")); Serial.print(moves[curEx].name);
  Serial.print(F("   reps ")); Serial.print(repCount);
  Serial.print(F("   roll ")); Serial.print(roll, 1);
  Serial.print(F("   pitch ")); Serial.print(pitch, 1);
  Serial.print(F("   yaw ")); Serial.print(yaw, 1);
  Serial.print(F("   errors ")); Serial.println(readErrors);
}

// ---------- Arduino entry points ----------
void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000);

  Serial.println(F("Searching for BMX160..."));
  sensorOK = initSensor();
  if (!sensorOK) {
    Serial.println(F("ERROR: BMX160 not found. Check wiring and voltage."));
    return;
  }
  Serial.println(F("Sensor found. Keep it still for calibration..."));
  calibrateGyro();
  Serial.println(F("Ready. Start an exercise; it will be detected automatically."));
  lastSample = lastWin = lastPrint = millis();
}

void loop() {
  if (!sensorOK) return;

  uint32_t now = millis();
  if (now - lastSample < SAMPLE_MS) return;
  float dt = (now - lastSample) / 1000.0;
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