# Sentinel Ultrasonic Radar

A self-contained Arduino UNO + HC-SR04 + SG90 monitoring project. The browser dashboard includes a live semicircular radar, persistent in-session target tracks, live telemetry, a rolling range chart, detection history, adjustable detection range, Web Serial support, and a synthetic simulation mode.

> **Educational use only.** This project is not a navigation instrument or safety system. Ultrasonic readings vary with target shape, angle, material, temperature, and nearby reflections.

## Hardware and wiring

| Module | Arduino UNO |
| --- | --- |
| HC-SR04 TRIG | D6 |
| HC-SR04 ECHO | D7 |
| SG90 signal (orange/yellow) | D8 |
| HC-SR04 VCC | 5V |
| HC-SR04 GND | GND |
| SG90 red | 5V external supply recommended |
| SG90 brown/black | GND |

Keep the Arduino, sensor, and servo grounds connected together. The SG90 can draw more current than the UNO's 5V regulator or USB port can safely supply; use a regulated 5V supply for the servo when needed, with a shared ground. **Do not change the signal pin assignments**: TRIG D6, ECHO D7, servo signal D8.

## Load the firmware

1. Install the Arduino IDE and its bundled `Servo` library.
2. Connect the UNO over USB and open `firmware/ultrasonic_radar.ino`.
3. Select **Arduino Uno** and the matching serial port, then upload.
4. Open the IDE Serial Monitor at **9600 baud** to verify startup (`RADAR,1` and `STATUS,READY`). Close the Serial Monitor before using the dashboard because only one program can own the serial port at a time.

The firmware starts at 165°, sweeps down toward 15°, then reverses and repeats in 1° steps. On the dashboard, 165° is drawn at the right endpoint and 15° at the left endpoint, so the first sweep travels right-to-left. The servo's physical left/right direction depends on how its horn and sensor are mounted. Each position takes up to three ultrasonic echoes, spaced at least 60 ms apart to reduce echo interference. It returns the median when all three echoes are valid, averages two valid echoes, and discards a lone echo as unreliable. A no-echo or out-of-range reading is sent as `-1`. The timeout is 25 ms (about 4 m at room temperature); actual reliable HC-SR04 range depends on the target and environment.

## Run the dashboard

Web Serial requires a supported Chromium browser (Chrome or Edge) and a secure context. `localhost` counts as secure.

1. Serve the `dashboard` folder from this project, for example:

   ```sh
   cd dashboard
   python3 -m http.server 8000
   ```

2. Open `http://localhost:8000` in Chrome or Edge.
3. **Without hardware:** the simulation starts automatically. It provides three synthetic targets to exercise the radar and history; these are not physical measurements.
4. **With hardware:** click **Connect device**, choose the UNO's serial port, and allow access. Close the Arduino IDE Serial Monitor first. A successful connection replaces simulation with incoming sensor readings.
5. Adjust the detection-range slider (2–400 cm). The setting filters displayed detections and is sent to the Arduino while connected. The HC-SR04's nominal maximum range is approximately 400 cm.
6. Use **Clear** to remove retained tracks and the visible history.

## Serial protocol

The board transmits newline-terminated, comma-separated records at **9600 baud**:

```text
RADAR,1
STATUS,READY
DATA,<angle_degrees>,<distance_cm>
```

`DATA` uses `-1` for no valid echo or a reading beyond the active range gate. Optional status records include `SWEEP,FORWARD` and `SWEEP,REVERSE`. The dashboard can send `RANGE,<cm>` (2–400) and `PING`; the board acknowledges valid range changes with `RANGE,<cm>` and reports invalid or unknown commands with `ERROR,<reason>`.

## Project files

- `firmware/ultrasonic_radar.ino` — Arduino UNO firmware and serial protocol.
- `dashboard/index.html` — dashboard layout.
- `dashboard/styles.css` — responsive dark radar styling.
- `dashboard/app.js` — radar drawing, serial connection, telemetry, simulation, and history.

The dashboard uses browser-native Canvas and Web Serial APIs; no JavaScript package installation or cloud backend is required. System font fallbacks are included.
