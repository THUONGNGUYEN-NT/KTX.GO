export type KtxRingtoneId = "ktxgo" | "messenger" | "classic" | "gentle";

export interface KtxRingtoneOption {
  id: KtxRingtoneId;
  name: string;
}

export const KTX_RINGTONE_STORAGE_KEY = "ktxgo_ringtone";

export const KTX_RINGTONES: KtxRingtoneOption[] = [
  { id: "ktxgo", name: "Reflection (Hiện đại kiểu iPhone)" },
  { id: "messenger", name: "Chill Pop (Kiểu Messenger / Zalo)" },
  { id: "gentle", name: "Kalimba Ấm Áp (Nhẹ nhàng)" },
  { id: "classic", name: "KTXGo Pluck (Tươi vui)" },
];

let audioCtx: AudioContext | null = null;
let ringInterval: ReturnType<typeof setInterval> | null = null;
let ringbackInterval: ReturnType<typeof setInterval> | null = null;

export function getSavedRingtone(): KtxRingtoneId {
  if (typeof window === "undefined") return "ktxgo";
  const saved = window.localStorage.getItem(KTX_RINGTONE_STORAGE_KEY);
  if (KTX_RINGTONES.some((r) => r.id === saved)) {
    return saved as KtxRingtoneId;
  }
  return "ktxgo";
}

export function saveRingtone(id: KtxRingtoneId) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KTX_RINGTONE_STORAGE_KEY, id);
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Tạo tiếng chuông/marimba hiện đại có hòa âm, bộ lọc ấm và tiếng vang nhẹ (reverb/delay).
 */
function playModernChime(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volume = 0.45,
  warmCutoff = 3200
) {
  const start = ctx.currentTime + startOffsetSec;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(warmCutoff, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(700, warmCutoff * 0.4), start + durationSec);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, start);
  masterGain.gain.linearRampToValueAtTime(volume, start + 0.012);
  masterGain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  // Echo nhẹ tạo chiều sâu hiện đại
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.16;
  const echoGain = ctx.createGain();
  echoGain.gain.value = 0.22;

  // Fundamental + harmonic 2x & 3x cho tiếng marimba/bell tròn âm
  const harmonics: Array<{ mult: number; amp: number; type: OscillatorType }> = [
    { mult: 1, amp: 1.0, type: "sine" },
    { mult: 2, amp: 0.28, type: "triangle" },
    { mult: 3, amp: 0.1, type: "sine" },
  ];

  for (const h of harmonics) {
    const osc = ctx.createOscillator();
    const hGain = ctx.createGain();
    osc.type = h.type;
    osc.frequency.setValueAtTime(freq * h.mult, start);
    hGain.gain.value = h.amp;
    osc.connect(hGain);
    hGain.connect(filter);
    osc.start(start);
    osc.stop(start + durationSec + 0.05);
  }

  filter.connect(masterGain);
  masterGain.connect(ctx.destination);
  masterGain.connect(delay);
  delay.connect(echoGain);
  echoGain.connect(ctx.destination);
}

/**
 * Âm thanh thông báo tin nhắn mới (êm, hiện đại).
 */
export function playMessageSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playModernChime(ctx, 783.99, 0, 0.22, 0.28, 3600);
    playModernChime(ctx, 1174.66, 0.08, 0.3, 0.32, 4200);
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

export function playRingtoneBurst(ringtoneId?: KtxRingtoneId) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const id = ringtoneId ?? getSavedRingtone();

    if (id === "messenger") {
      // Chill Pop (kiểu Messenger / Zalo hiện đại)
      playModernChime(ctx, 659.25, 0.0, 0.42, 0.42, 3400); // E5
      playModernChime(ctx, 830.61, 0.13, 0.42, 0.42, 3600); // G#5
      playModernChime(ctx, 987.77, 0.26, 0.48, 0.46, 3800); // B5
      playModernChime(ctx, 1318.51, 0.4, 0.65, 0.5, 4200); // E6
      playModernChime(ctx, 1108.73, 0.65, 0.55, 0.42, 3600); // C#6
      playModernChime(ctx, 987.77, 0.85, 0.65, 0.42, 3400); // B5
      return;
    }

    if (id === "gentle") {
      // Kalimba ấm áp (hợp âm Cmaj9)
      playModernChime(ctx, 523.25, 0.0, 0.55, 0.4, 2400); // C5
      playModernChime(ctx, 659.25, 0.16, 0.55, 0.42, 2600); // E5
      playModernChime(ctx, 783.99, 0.32, 0.55, 0.42, 2800); // G5
      playModernChime(ctx, 987.77, 0.48, 0.6, 0.45, 3000); // B5
      playModernChime(ctx, 880.0, 0.72, 0.55, 0.4, 2600); // A5
      playModernChime(ctx, 783.99, 0.9, 0.7, 0.4, 2400); // G5
      return;
    }

    if (id === "classic") {
      // KTXGo Pluck tươi vui (hợp âm D major)
      playModernChime(ctx, 587.33, 0.0, 0.36, 0.45, 3600); // D5
      playModernChime(ctx, 739.99, 0.14, 0.36, 0.45, 3800); // F#5
      playModernChime(ctx, 880.0, 0.28, 0.4, 0.48, 4000); // A5
      playModernChime(ctx, 1174.66, 0.42, 0.55, 0.52, 4400); // D6
      playModernChime(ctx, 880.0, 0.68, 0.4, 0.42, 3600); // A5
      playModernChime(ctx, 1174.66, 0.84, 0.65, 0.48, 4200); // D6
      return;
    }

    // Default "ktxgo": Reflection (Marimba hiện đại kiểu iPhone)
    playModernChime(ctx, 783.99, 0.0, 0.45, 0.46, 3600); // G5
    playModernChime(ctx, 987.77, 0.15, 0.45, 0.46, 3800); // B5
    playModernChime(ctx, 1174.66, 0.3, 0.5, 0.48, 4000); // D6
    playModernChime(ctx, 1567.98, 0.46, 0.62, 0.52, 4400); // G6
    playModernChime(ctx, 1479.98, 0.7, 0.48, 0.46, 4000); // F#6
    playModernChime(ctx, 1174.66, 0.88, 0.55, 0.44, 3600); // D6
    playModernChime(ctx, 987.77, 1.06, 0.7, 0.42, 3200); // B5
  } catch {
    // Ignore autoplay restriction
  }
}

/**
 * Bắt đầu đổ chuông cuộc gọi đến.
 */
export function startRingtone(ringtoneId?: KtxRingtoneId) {
  stopRingtone();
  playRingtoneBurst(ringtoneId);
  ringInterval = setInterval(() => playRingtoneBurst(ringtoneId), 2300);
}

/**
 * Dừng đổ chuông cuộc gọi đến.
 */
export function stopRingtone() {
  if (ringInterval) {
    clearInterval(ringInterval);
    ringInterval = null;
  }
}

function playRingbackBurst() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playModernChime(ctx, 440, 0, 0.65, 0.22, 1800);
  } catch {
    // Ignore
  }
}

/**
 * Tiếng "tút... tút..." êm ái chờ máy cho phía người gọi.
 */
export function startRingbackTone() {
  stopRingbackTone();
  playRingbackBurst();
  ringbackInterval = setInterval(playRingbackBurst, 2200);
}

export function stopRingbackTone() {
  if (ringbackInterval) {
    clearInterval(ringbackInterval);
    ringbackInterval = null;
  }
}
