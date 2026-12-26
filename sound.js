// Hệ thống âm thanh tổng hợp bằng Web Audio API (không cần file âm thanh ngoài)
export function createGameSound() {
  let ctx = null;
  let masterGain = null;
  let engineOsc = null;
  let engineSubOsc = null;
  let engineGain = null;
  let driftGain = null;
  let noiseBuffer = null;
  let enabled = true;
  let active = false;
  let initialized = false;

  function createNoiseBuffer(audioCtx) {
    const bufferSize = audioCtx.sampleRate * 1.0;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') {
        ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = enabled ? 0.35 : 0;
    masterGain.connect(ctx.destination);

    noiseBuffer = createNoiseBuffer(ctx);

    // 1. Tiếng động cơ (2 oscillator tạo độ dày tiếng máy)
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;

    engineSubOsc = ctx.createOscillator();
    engineSubOsc.type = 'triangle';
    engineSubOsc.frequency.value = 110;

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 340;

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    engineOsc.connect(engineFilter);
    engineSubOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(masterGain);

    engineOsc.start();
    engineSubOsc.start();

    // 2. Tiếng rít lốp khi drift
    const driftNoise = ctx.createBufferSource();
    driftNoise.buffer = noiseBuffer;
    driftNoise.loop = true;

    const driftFilter = ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 1450;
    driftFilter.Q.value = 3.2;

    driftGain = ctx.createGain();
    driftGain.gain.value = 0;

    driftNoise.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(masterGain);
    driftNoise.start();

    initialized = true;
  }

  function setActive(isActive) {
    active = Boolean(isActive);
    if (!initialized || !ctx || ctx.state !== 'running') return;
    if (!active) {
      const now = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, now, 0.02);
      driftGain.gain.setTargetAtTime(0, now, 0.02);
    }
  }

  function update({ speedKmh, throttle, isDrifting, slipAngle, grounded }) {
    if (!initialized || !ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (!active || !enabled) {
      engineGain.gain.setTargetAtTime(0, now, 0.03);
      driftGain.gain.setTargetAtTime(0, now, 0.03);
      return;
    }

    const absSpeed = Math.abs(speedKmh);
    const speedRatio = Math.min(1, absSpeed / 190);
    const revFactor = throttle > 0 ? 0.28 : 0.08;
    const targetFreq = 48 + speedRatio * 145 + (throttle > 0 ? 22 : 0);

    engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
    engineSubOsc.frequency.setTargetAtTime(targetFreq * 2, now, 0.06);

    const targetEngineVol = Math.min(
      0.24,
      0.03 + speedRatio * 0.12 + (throttle > 0 ? revFactor * 0.12 : 0)
    );
    engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08);

    const shouldScreech =
      grounded && isDrifting && absSpeed > 24 && Math.abs(slipAngle) > 0.16;
    const targetDriftVol = shouldScreech
      ? Math.min(0.28, 0.08 + Math.min(1, Math.abs(slipAngle) / 0.65) * 0.2)
      : 0;
    driftGain.gain.setTargetAtTime(targetDriftVol, now, 0.05);
  }

  function playImpact(intensity = 0.6) {
    if (!initialized || !ctx || ctx.state !== 'running' || !enabled || !active || !noiseBuffer) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, intensity));

    // Tiếng trầm va đập
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.18);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.45 * clamped, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // Tiếng vỡ/rít ngắn từ noise
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900 * clamped + 250, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28 * clamped, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  function toggleMute() {
    enabled = !enabled;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(enabled ? 0.35 : 0, ctx.currentTime, 0.04);
    }
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  return {
    init,
    setActive,
    update,
    playImpact,
    toggleMute,
    isEnabled
  };
}