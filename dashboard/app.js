(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const radarCanvas = $('#radar-canvas');
  const chartCanvas = $('#chart-canvas');
  const radarContext = radarCanvas.getContext('2d');
  const chartContext = chartCanvas.getContext('2d');
  const state = {
    mode: 'simulation',
    serialPort: null,
    reader: null,
    writer: null,
    angle: 165,
    distance: null,
    range: 250,
    tracks: new Map(),
    history: [],
    samples: [],
    profile: new Map(),
    allSamples: 0,
    lastSampleAt: 0,
    sampleTimes: [],
    sweepDirection: -1,
    firmwareReady: false,
    mockTimer: null,
    toastTimer: null,
    signal: 0
  };
  const maxHistory = 7;
  const maxSamples = 150;
  const rangeSlider = $('#range-slider');

  function radarPoint(angle, distance, cx, cy) {
    const radians = (angle - 90) * Math.PI / 180;
    return {
      x: cx + Math.sin(radians) * distance,
      y: cy - Math.cos(radians) * distance
    };
  }

  function resizeCanvas(canvas, context) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = window.devicePixelRatio || 1;
    const width = Math.round(rect.width * scale);
    const height = Math.round(rect.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }
  }

  function drawRadar() {
    const ctx = radarContext;
    const width = radarCanvas.clientWidth;
    const height = radarCanvas.clientHeight;
    if (!width || !height) return;
    resizeCanvas(radarCanvas, ctx);
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height - 23;
    const radius = Math.min(width * 0.47, height - 42);
    const rings = [0.25, 0.5, 0.75, 1];
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(107, 165, 104, .28)';
    rings.forEach((fraction) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * fraction, Math.PI, 0);
      ctx.stroke();
    });

    ctx.strokeStyle = 'rgba(91, 132, 89, .22)';
    [15, 45, 90, 135, 165].forEach((degrees) => {
      const point = radarPoint(degrees, radius, cx, cy);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    });

    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = 'rgba(125, 163, 113, .17)';
    for (let angle = 15; angle <= 165; angle += 15) {
      const point = radarPoint(angle, radius, cx, cy);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const beamRadius = radius;
    const sweepGradient = ctx.createRadialGradient(cx, cy, 2, cx, cy, beamRadius);
    sweepGradient.addColorStop(0, 'rgba(183, 255, 95, .18)');
    sweepGradient.addColorStop(1, 'rgba(183, 255, 95, 0)');
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const beamAngle = (state.angle - 180) * Math.PI / 180;
    ctx.arc(cx, cy, beamRadius, beamAngle - .075, beamAngle + .075);
    ctx.closePath();
    ctx.fillStyle = sweepGradient;
    ctx.fill();

    const beamPoint = radarPoint(state.angle, radius, cx, cy);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(beamPoint.x, beamPoint.y);
    ctx.strokeStyle = 'rgba(191, 255, 116, .8)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#b7ff5f';
    ctx.shadowBlur = 7;
    ctx.stroke();
    ctx.shadowBlur = 0;

    rings.forEach((fraction, index) => {
      const label = Math.round(state.range * fraction);
      ctx.fillStyle = 'rgba(158, 183, 159, .68)';
      ctx.font = '8px "DM Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${label}cm`, cx + 5, cy - radius * fraction - 4);
    });
    ctx.fillStyle = '#b7ff5f';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
    ctx.fill();

    state.tracks.forEach((track) => {
      const normalized = Math.min(track.distance / state.range, 1);
      const trackRadius = normalized * radius;
      const point = radarPoint(track.angle, trackRadius, cx, cy);
      const age = Date.now() - track.lastSeen;
      const alpha = Math.max(.45, 1 - age / 90000);
      ctx.beginPath();
      ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 186, 104, ${alpha * .15})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 198, 124, ${alpha})`;
      ctx.shadowColor = '#ffba68';
      ctx.shadowBlur = 9;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    const labels = [
      { text: '165°', angle: 165 }, { text: '135°', angle: 135 }, { text: '90°', angle: 90 },
      { text: '45°', angle: 45 }, { text: '15°', angle: 15 }
    ];
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillStyle = 'rgba(129, 154, 134, .8)';
    labels.forEach(({ text, angle }) => {
      const labelRadius = radius + 12;
      const point = radarPoint(angle, labelRadius, cx, cy);
      ctx.textAlign = point.x < cx - 10 ? 'left' : point.x > cx + 10 ? 'right' : 'center';
      ctx.fillText(text, point.x, point.y + 3);
    });
  }

  function drawChart() {
    const ctx = chartContext;
    const width = chartCanvas.clientWidth;
    const height = chartCanvas.clientHeight;
    if (!width || !height) return;
    resizeCanvas(chartCanvas, ctx);
    ctx.clearRect(0, 0, width, height);
    const pad = { left: 30, right: 9, top: 7, bottom: 19 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;

    ctx.font = '8px "DM Mono", monospace';
    ctx.textAlign = 'right';
    [0, .5, 1].forEach((fraction) => {
      const y = pad.top + plotHeight * fraction;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.strokeStyle = 'rgba(103, 133, 108, .19)';
      ctx.stroke();
      ctx.fillStyle = '#708477';
      ctx.fillText(`${Math.round(400 * (1 - fraction))}`, pad.left - 7, y + 3);
    });

    const gateY = pad.top + plotHeight * (1 - Math.min(state.range, 400) / 400);
    ctx.beginPath();
    ctx.moveTo(pad.left, gateY);
    ctx.lineTo(width - pad.right, gateY);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(122, 176, 93, .6)';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    let drawingLine = false;
    const profile = [...state.profile.values()].sort((a, b) => a.angle - b.angle);
    profile.forEach((sample) => {
      const x = pad.left + ((sample.angle - 15) / 150) * plotWidth;
      if (sample.distance === null) {
        drawingLine = false;
        return;
      }
      const y = pad.top + plotHeight * (1 - Math.min(sample.distance, 400) / 400);
      if (!drawingLine) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      drawingLine = true;
    });
    if (profile.some((sample) => sample.distance !== null)) {
      ctx.strokeStyle = '#b7ff5f';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = 'rgba(183, 255, 95, .45)';
      ctx.shadowBlur = 5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (state.distance !== null) {
      const x = pad.left + ((state.angle - 15) / 150) * plotWidth;
      const y = pad.top + plotHeight * (1 - Math.min(state.distance, 400) / 400);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d4ff91';
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#708477';
    ctx.fillText('15°', pad.left, height - 3);
    ctx.textAlign = 'center';
    ctx.fillText('BEARING', pad.left + plotWidth / 2, height - 3);
    ctx.textAlign = 'right';
    ctx.fillText('165°', width - pad.right, height - 3);
  }

  function updateReadouts() {
    $('#angle-readout').innerHTML = `${Math.round(state.angle)}<small>°</small>`;
    $('#telemetry-angle').innerHTML = `${Math.round(state.angle)}<small>°</small>`;
    $('#radar-track-count').textContent = String(state.tracks.size).padStart(2, '0');
    $('#retained-count').textContent = `${state.tracks.size} RETAINED`;
    $('#history-count').textContent = String(state.history.length).padStart(2, '0');
    $('#range-value').textContent = String(state.range);
    $('#radar-range').innerHTML = `${state.range}<span>cm</span>`;
    $('#sample-count').textContent = `${state.allSamples} SAMPLES`;
    $('#distance-readout').innerHTML = state.distance === null ? `---<small>cm</small>` : `${state.distance}<small>cm</small>`;
    $('#nearest-readout').innerHTML = nearestTrack() === null ? `---<small>cm</small>` : `${nearestTrack()}<small>cm</small>`;
    const now = Date.now();
    state.sampleTimes = state.sampleTimes.filter((time) => now - time < 60000);
    $('#sweep-rate').innerHTML = `${state.sampleTimes.length}<small>pts/m</small>`;
    $('#signal-quality').innerHTML = `${state.signal}<small>%</small>`;
    $('#signal-bars').querySelectorAll('i').forEach((bar, index) => {
      bar.classList.toggle('active', index < Math.round(state.signal / 100 * 16));
    });
    if (state.distance !== null) {
      $('#radar-coordinates').textContent = `BEARING ${String(Math.round(state.angle)).padStart(3, '0')}° / RANGE ${String(state.distance).padStart(3, '0')} CM`;
      $('#chart-current').textContent = `${Math.round(state.angle)}° / ${state.distance} CM`;
    } else {
      $('#radar-coordinates').textContent = `BEARING ${String(Math.round(state.angle)).padStart(3, '0')}° / RANGE --- CM`;
    }
    if (state.lastSampleAt) {
      $('#last-update').textContent = `UPDATED ${new Date(state.lastSampleAt).toLocaleTimeString([], { hour12: false })}`;
    }
  }

  function nearestTrack() {
    let nearest = null;
    state.tracks.forEach((track) => {
      if (nearest === null || track.distance < nearest) nearest = track.distance;
    });
    return nearest;
  }

  function addHistory(angle, distance) {
    const time = new Date();
    const stamp = time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    state.history.unshift({ stamp, angle, distance });
    state.history = state.history.slice(0, maxHistory);
    const tbody = $('#history-body');
    tbody.innerHTML = state.history.map((entry) => `<tr><td>${entry.stamp}</td><td>${String(entry.angle).padStart(3, '0')}°</td><td>${entry.distance} CM</td><td><span class="track-status">● TRACKED</span></td></tr>`).join('');
  }

  function addSample(angle, distance) {
    const valid = Number.isFinite(distance) && distance >= 2 && distance <= state.range;
    state.angle = Math.max(15, Math.min(165, angle));
    state.distance = valid ? Math.round(distance) : null;
    state.allSamples += 1;
    state.lastSampleAt = Date.now();
    state.sampleTimes.push(state.lastSampleAt);
    state.samples.push({ angle: state.angle, distance: valid ? state.distance : null });
    if (state.samples.length > maxSamples) state.samples.shift();
    state.profile.set(Math.round(state.angle), { angle: state.angle, distance: valid ? state.distance : null });
    const validReturns = state.samples.filter((sample) => sample.distance !== null).length;
    state.signal = Math.round(validReturns / state.samples.length * 100);
    if (valid) {
      const key = String(Math.round(state.angle / 3) * 3);
      const prior = state.tracks.get(key);
      state.tracks.set(key, {
        angle: prior ? prior.angle * .35 + state.angle * .65 : state.angle,
        distance: prior ? Math.round(prior.distance * .35 + state.distance * .65) : state.distance,
        lastSeen: Date.now()
      });
      if (!prior || Math.abs(prior.distance - state.distance) >= 8 || Date.now() - prior.lastSeen > 1800) {
        addHistory(Math.round(state.angle), state.distance);
      }
    }
    updateReadouts();
    drawRadar();
    drawChart();
  }

  function setConnection(status, detail, mode) {
    $('#connection-text').textContent = status;
    $('#connection-detail').textContent = detail;
    $('#mode-label').textContent = mode;
    const indicator = $('#status-indicator');
    indicator.classList.toggle('offline', mode === 'DISCONNECTED');
    indicator.classList.toggle('hardware', mode === 'USB SERIAL');
    $('#feed-status').textContent = state.mode === 'paused'
      ? 'FEED PAUSED'
      : mode === 'USB SERIAL'
        ? 'LIVE ECHO FEED'
        : mode === 'DISCONNECTED'
          ? 'NO DEVICE LINK'
          : 'SYNTHETIC FEED';
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
  }

  function simulateDistance(angle) {
    const objects = [
      { angle: 43, distance: 94, width: 5 },
      { angle: 82, distance: 176, width: 8 },
      { angle: 128, distance: 63, width: 4 }
    ];
    const target = objects.find((object) => Math.abs(angle - object.angle) <= object.width);
    if (!target) return Math.random() > .96 ? Math.round(200 + Math.random() * 45) : null;
    return Math.max(2, target.distance + Math.round((Math.random() - .5) * 5));
  }

  function startSimulation() {
    stopSimulation();
    state.mode = 'simulation';
    state.serialPort = null;
    $('#simulation-button').innerHTML = '<span class="button-icon">Ⅱ</span> Stop simulation';
    $('#connect-button').disabled = false;
    setConnection('SIMULATION ACTIVE', 'Synthetic target field · 9600 baud interface', 'SIMULATION');
    $('#simulation-button').setAttribute('aria-pressed', 'true');
    state.mockTimer = setInterval(() => {
      if (state.mode !== 'simulation') return;
      const angle = state.angle + state.sweepDirection * 2;
      if (angle >= 165) {
        state.angle = 165;
        state.sweepDirection = -1;
      } else if (angle <= 15) {
        state.angle = 15;
        state.sweepDirection = 1;
      } else {
        state.angle = angle;
      }
      addSample(state.angle, simulateDistance(state.angle));
    }, 55);
  }

  function stopSimulation() {
    if (state.mockTimer) clearInterval(state.mockTimer);
    state.mockTimer = null;
  }

  function toggleSimulation() {
    if (state.mode === 'simulation' && state.mockTimer) {
      stopSimulation();
      state.mode = 'paused';
      $('#simulation-button').innerHTML = '<span class="button-icon">▶</span> Start simulation';
      $('#simulation-button').setAttribute('aria-pressed', 'false');
      setConnection('SIMULATION PAUSED', 'No live readings · connect a device or resume simulation', 'SIMULATION');
    } else {
      startSimulation();
      showToast('Simulation resumed with three synthetic targets.');
    }
  }

  async function writeCommand(command) {
    if (!state.writer) return;
    try {
      await state.writer.write(new TextEncoder().encode(`${command}\n`));
    } catch (error) {
      showToast(`Serial write failed: ${error.message}`);
      disconnectDevice();
    }
  }

  async function readSerial(port) {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (port.readable && state.serialPort === port) {
        state.reader = port.readable.getReader();
        try {
          while (true) {
            const { value, done } = await state.reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let newline = buffer.indexOf('\n');
            while (newline !== -1) {
              const line = buffer.slice(0, newline).trim();
              buffer = buffer.slice(newline + 1);
              if (line) handleSerialLine(line);
              newline = buffer.indexOf('\n');
            }
            if (buffer.length > 128) buffer = '';
          }
        } finally {
          state.reader.releaseLock();
          state.reader = null;
        }
      }
    } catch (error) {
      if (state.serialPort === port) {
        setConnection('SERIAL ERROR', error.message || 'Device read failed', 'DISCONNECTED');
        showToast(`Serial connection lost: ${error.message}`);
      }
    } finally {
      if (state.serialPort === port) disconnectDevice();
    }
  }

  function handleSerialLine(line) {
    if (line.startsWith('DATA,')) {
      const fields = line.split(',');
      const angle = Number(fields[1]);
      const distance = Number(fields[2]);
      if (Number.isFinite(angle) && Number.isFinite(distance)) addSample(angle, distance < 0 ? null : distance);
    } else if (line.startsWith('ERROR,')) {
      showToast(`Arduino reported ${line.slice(6).replaceAll('_', ' ').toLowerCase()}.`);
    } else if (line === 'STATUS,READY' || line === 'RADAR,1') {
      setConnection('DEVICE CONNECTED', 'Arduino UNO · HC-SR04 · 9600 baud', 'USB SERIAL');
      if (line === 'STATUS,READY' && !state.firmwareReady) {
        state.firmwareReady = true;
        writeCommand(`RANGE,${state.range}`);
      }
    } else if (line === 'SWEEP,REVERSE') {
      state.sweepDirection = -1;
    } else if (line === 'SWEEP,FORWARD') {
      state.sweepDirection = 1;
    } else if (line.startsWith('RANGE,')) {
      showToast(`Arduino detection gate set to ${line.slice(6)} cm.`);
    }
  }

  async function connectDevice() {
    if (!('serial' in navigator)) {
      showToast('Web Serial is unavailable. Use Chrome or Edge on localhost, or run the simulation.');
      return;
    }
    try {
      stopSimulation();
      if (state.serialPort) await disconnectDevice();
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 9600 });
      state.serialPort = port;
      state.mode = 'hardware';
      state.firmwareReady = false;
      state.writer = port.writable.getWriter();
      $('#connect-button').innerHTML = '<span class="button-icon">✓</span> Device connected';
      $('#simulation-button').innerHTML = '<span class="button-icon">▶</span> Start simulation';
      $('#simulation-button').setAttribute('aria-pressed', 'false');
      setConnection('DEVICE CONNECTED', 'Arduino UNO · HC-SR04 · 9600 baud', 'USB SERIAL');
      readSerial(port);
      showToast('Arduino connected at 9600 baud. Live scan started.');
    } catch (error) {
      if (error.name === 'NotFoundError') {
        setConnection('SIMULATION ACTIVE', 'No serial device selected · synthetic target field', 'SIMULATION');
        startSimulation();
        return;
      }
      const reason = error.message || 'Could not open serial device';
      if (state.serialPort) await disconnectDevice();
      startSimulation();
      setConnection('SIMULATION ACTIVE', `Connection failed: ${reason} · synthetic target field`, 'SIMULATION');
      showToast(`Could not connect: ${reason}`);
    }
  }

  async function disconnectDevice() {
    const port = state.serialPort;
    state.serialPort = null;
    if (state.writer) {
      const writer = state.writer;
      state.writer = null;
      try { await writer.close(); } catch (_) { /* Port may already be closed. */ }
      try { writer.releaseLock(); } catch (_) { /* Writer may already be released. */ }
    }
    if (state.reader) {
      try { await state.reader.cancel(); } catch (_) { /* Reader may already be released. */ }
    }
    if (port) {
      try { await port.close(); } catch (_) { /* Device may have disconnected. */ }
    }
    state.mode = 'paused';
    $('#connect-button').innerHTML = '<span class="button-icon">↗</span> Connect device';
    setConnection('DISCONNECTED', 'No active USB device · simulation available', 'DISCONNECTED');
  }

  async function setRange(value) {
    state.range = Number(value);
    updateReadouts();
    drawRadar();
    drawChart();
    if (state.mode === 'hardware') await writeCommand(`RANGE,${state.range}`);
  }

  function clearDetections() {
    state.tracks.clear();
    state.history = [];
    state.samples = [];
    state.profile.clear();
    $('#history-body').innerHTML = '<tr class="empty-row"><td colspan="4"><span class="empty-mark">⌖</span> No contacts registered <small>Targets inside the range gate will appear here</small></td></tr>';
    updateReadouts();
    drawRadar();
    drawChart();
    showToast('Track memory and detection history cleared.');
  }

  function tickClock() {
    $('#clock').textContent = new Date().toLocaleTimeString([], { hour12: false });
  }

  $('#connect-button').addEventListener('click', connectDevice);
  $('#simulation-button').addEventListener('click', toggleSimulation);
  $('#clear-button').addEventListener('click', clearDetections);
  rangeSlider.addEventListener('input', () => {
    $('#range-value').textContent = rangeSlider.value;
    $('#radar-range').innerHTML = `${rangeSlider.value}<span>cm</span>`;
  });
  rangeSlider.addEventListener('change', () => setRange(rangeSlider.value));
  window.addEventListener('resize', () => { drawRadar(); drawChart(); });
  if ('serial' in navigator) {
    navigator.serial.addEventListener('disconnect', (event) => {
      if (state.serialPort === event.target) {
        disconnectDevice();
        showToast('USB device disconnected.');
      }
    });
  }

  state.range = Number(rangeSlider.value);
  tickClock();
  setInterval(tickClock, 1000);
  drawRadar();
  drawChart();
  startSimulation();
})();
