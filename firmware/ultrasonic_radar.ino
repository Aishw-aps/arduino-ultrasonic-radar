#include <Servo.h>
#include <stdlib.h>
#include <string.h>

const uint8_t TRIG_PIN = 6;
const uint8_t ECHO_PIN = 7;
const uint8_t SERVO_PIN = 8;

const uint8_t MIN_ANGLE = 15;
const uint8_t MAX_ANGLE = 165;
const uint8_t SAMPLE_COUNT = 3;
const unsigned long ECHO_TIMEOUT_US = 25000UL;
const unsigned long PING_INTERVAL_US = 60000UL;
const unsigned long SETTLE_TIME_MS = 15UL;
const unsigned long SERIAL_BAUD = 9600UL;

Servo radarServo;
int scanAngle = MAX_ANGLE;
int scanDirection = -1;
int detectionRangeCm = 400;
char commandBuffer[24];
uint8_t commandLength = 0;

unsigned int measureDistanceCm() {
  unsigned int samples[SAMPLE_COUNT];
  uint8_t validCount = 0;
  unsigned long lastTriggerAt = 0;

  for (uint8_t i = 0; i < SAMPLE_COUNT; ++i) {
    if (i > 0) {
      const unsigned long elapsed = micros() - lastTriggerAt;
      if (elapsed < PING_INTERVAL_US) {
        const unsigned long remaining = PING_INTERVAL_US - elapsed;
        delay(remaining / 1000UL);
        delayMicroseconds((unsigned int)(remaining % 1000UL));
      }
    }

    digitalWrite(TRIG_PIN, LOW);
    delayMicroseconds(3);
    digitalWrite(TRIG_PIN, HIGH);
    lastTriggerAt = micros();
    delayMicroseconds(10);
    digitalWrite(TRIG_PIN, LOW);

    const unsigned long duration = pulseIn(ECHO_PIN, HIGH, ECHO_TIMEOUT_US);
    if (duration > 0) {
      const unsigned int distance = (unsigned int)((duration + 29UL) / 58UL);
      if (distance >= 2 && distance <= 400) {
        samples[validCount++] = distance;
      }
    }

  }

  if (validCount < 2) {
    return 0;
  }

  // Sort the at-most-three valid echoes and return their median.
  for (uint8_t i = 1; i < validCount; ++i) {
    const unsigned int value = samples[i];
    int8_t j = (int8_t)i - 1;
    while (j >= 0 && samples[j] > value) {
      samples[j + 1] = samples[j];
      --j;
    }
    samples[j + 1] = value;
  }

  if (validCount == 2) {
    return (samples[0] + samples[1] + 1U) / 2U;
  }
  return samples[1];
}

void emitReading() {
  const unsigned int distance = measureDistanceCm();
  Serial.print(F("DATA,"));
  Serial.print(scanAngle);
  Serial.print(',');
  if (distance == 0 || distance > detectionRangeCm) {
    Serial.println(-1);
  } else {
    Serial.println(distance);
  }
}

void handleCommand(char *command) {
  if (strncmp(command, "RANGE,", 6) == 0) {
    const long requestedRange = atol(command + 6);
    if (requestedRange >= 2 && requestedRange <= 400) {
      detectionRangeCm = (int)requestedRange;
      Serial.print(F("RANGE,"));
      Serial.println(detectionRangeCm);
    } else {
      Serial.println(F("ERROR,RANGE_MUST_BE_2_TO_400"));
    }
  } else if (strcmp(command, "PING") == 0) {
    Serial.println(F("PONG"));
  } else if (command[0] != '\0') {
    Serial.println(F("ERROR,UNKNOWN_COMMAND"));
  }
}

void readSerialCommands() {
  while (Serial.available() > 0) {
    const char incoming = (char)Serial.read();
    if (incoming == '\n' || incoming == '\r') {
      if (commandLength > 0) {
        commandBuffer[commandLength] = '\0';
        handleCommand(commandBuffer);
        commandLength = 0;
      }
    } else if (commandLength < sizeof(commandBuffer) - 1) {
      commandBuffer[commandLength++] = incoming;
    } else {
      commandLength = 0;
      Serial.println(F("ERROR,COMMAND_TOO_LONG"));
    }
  }
}

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);

  radarServo.attach(SERVO_PIN);
  radarServo.write(scanAngle);

  Serial.begin(SERIAL_BAUD);
  Serial.println(F("RADAR,1"));
  Serial.println(F("STATUS,READY"));
}

void loop() {
  readSerialCommands();

  radarServo.write(scanAngle);
  delay(SETTLE_TIME_MS);
  emitReading();

  scanAngle += scanDirection;
  if (scanAngle >= MAX_ANGLE) {
    scanAngle = MAX_ANGLE;
    scanDirection = -1;
    Serial.println(F("SWEEP,REVERSE"));
  } else if (scanAngle <= MIN_ANGLE) {
    scanAngle = MIN_ANGLE;
    scanDirection = 1;
    Serial.println(F("SWEEP,FORWARD"));
  }
}
