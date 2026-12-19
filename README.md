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

1. Install the Arduino IDE from [arduino.cc/en/software](https://www.arduino.cc/en/software). The IDE's bundled `Servo` library is used; no extra library installation is normally needed.
2. Connect the UNO to the computer with a USB data cable.
3. In Arduino IDE, choose **File → Open**, browse to the extracted project folder, and open `firmware\ultrasonic_radar.ino`.
4. Choose **Tools → Board → Arduino AVR Boards → Arduino Uno** (install the AVR board package if prompted). Under **Tools → Port**, select the port that appeared when you connected the UNO. On Windows this is usually a `COM` port such as `COM5`; check **Device Manager → Ports (COM & LPT)** if unsure.
5. Click **Upload**. When the IDE reports “Done uploading,” the firmware is on the board.
6. To check startup, open **Tools → Serial Monitor** and set it to **9600 baud**. You should see `RADAR,1` and `STATUS,READY`. Close the Serial Monitor before connecting from the dashboard; only one app can use the serial port at a time.

The firmware starts at 165°, sweeps down toward 15°, then reverses and repeats in 1° steps. On the dashboard, 165° is drawn at the right endpoint and 15° at the left endpoint, so the first sweep travels right-to-left. The servo's physical left/right direction depends on how its horn and sensor are mounted. Each position takes up to three ultrasonic echoes, spaced at least 60 ms apart to reduce echo interference. It returns the median when all three echoes are valid, averages two valid echoes, and discards a lone echo as unreliable. A no-echo or out-of-range reading is sent as `-1`. The timeout is 25 ms (about 4 m at room temperature); actual reliable HC-SR04 range depends on the target and environment.

## Windows: start from download

1. Open the public [project repository](https://github.com/Aishw-aps/arduino-ultrasonic-radar) in your browser. Select **Code → Download ZIP**.
2. In Windows File Explorer, open **Downloads**, right-click the downloaded ZIP, and choose **Extract All**. Keep the extracted project folder somewhere easy to find, such as Downloads.
3. To upload the Arduino sketch, follow the firmware steps above. The sketch is inside the extracted folder at `firmware\ultrasonic_radar.ino`.
4. In File Explorer, open the extracted project folder, then open its `dashboard` folder. Click the address bar, type `powershell`, and press **Enter**. This opens PowerShell in the right folder.
5. Check whether Python is installed:

   ```powershell
   py --version
   ```

   If `py` is not recognized, install Python from PowerShell using Windows Package Manager:

   ```powershell
   winget install -e --id Python.Python.3.13
   ```

   When installation finishes, close and reopen PowerShell, then check `py --version` again. If `winget` is unavailable or cannot find the package, install Python from [python.org/downloads](https://www.python.org/downloads/) and enable **Add python.exe to PATH** during setup.
6. Start the dashboard server:

   ```powershell
   py -m http.server 8000
   ```

   If `py` is still not recognized but Python is installed, try `python -m http.server 8000`. Leave this PowerShell window open while using the dashboard.
7. In Chrome or Edge on the same computer, go to **http://localhost:8000**. The simulation starts automatically. For hardware readings, close Serial Monitor, click **Connect device**, and select the UNO's COM port. If port 8000 is busy, stop the other server or start this one with `py -m http.server 8001` and open **http://localhost:8001** instead.

## Run the dashboard on other computers

The dashboard requires a web server. Open PowerShell/Terminal in the project's `dashboard` folder and run `python -m http.server 8000` (on macOS/Linux, `python3 -m http.server 8000` also works). Open **http://localhost:8000** in Chrome or Edge on that computer.

Web Serial requires a supported Chromium browser (Chrome or Edge) and a secure context; `localhost` counts as secure. Android can run the dashboard simulation through Termux, but Android Chrome generally cannot connect to the UNO using this dashboard's Web Serial interface.

- **Simulation:** starts automatically and shows three synthetic targets; they are not physical measurements.
- **Hardware:** click **Connect device**, choose the UNO's serial port, and allow access. Close Arduino IDE Serial Monitor first. A successful connection replaces the simulation with sensor readings.
- Adjust the detection range (2–400 cm). This setting filters detections and is sent to the Arduino when connected. The HC-SR04's nominal maximum is approximately 400 cm; practical range varies by target and surroundings.
- Use **Clear** to remove retained tracks and the visible history.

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
