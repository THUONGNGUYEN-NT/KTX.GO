export type KtxRingtoneId = "ktxgo" | "messenger" | "classic" | "gentle";

export interface KtxRingtoneOption {
  id: KtxRingtoneId;
  name: string;
}

export const KTX_RINGTONE_STORAGE_KEY = "ktxgo_ringtone";

export const KTX_RINGTONES: KtxRingtoneOption[] = [
  { id: "ktxgo", name: "Chuông KTXGo (Mặc định)" },
  { id: "messenger", name: "Chuông Sáng (Messenger)" },
  { id: "classic", name: "Chuông Điện Thoại Cổ Điển" },
  { id: "gentle", name: "Chuông Nhẹ Nhàng" },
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

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volume = 0.5,
  type: OscillatorType = "sine"
) {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/**
 * Âm thanh thông báo tin nhắn mới.
 */
export function playMessageSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 660, 0, 0.12, 0.35, "sine");
    playTone(ctx, 880, 0.09, 0.18, 0.38, "sine");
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
      playTone(ctx, 880, 0, 0.16, 0.55, "triangle");
      playTone(ctx, 1174.66, 0.16, 0.22, 0.58, "triangle");
      playTone(ctx, 880, 0.45, 0.16, 0.55, "triangle");
      playTone(ctx, 1318.51, 0.61, 0.28, 0.6, "triangle");
      return;
    }

    if (id === "classic") {
      for (let i = 0; i < 6; i += 1) {
        playTone(ctx, 480, i * 0.1, 0.09, 0.45, "square");
        playTone(ctx, 620, i * 0.1 + 0.04, 0.09, 0.45, "square");
      }
      return;
    }

    if (id === "gentle") {
      playTone(ctx, 349.23, 0, 0.26, 0.45, "sine");
      playTone(ctx, 440, 0.14, 0.26, 0.48, "sine");
      playTone(ctx, 523.25, 0.28, 0.28, 0.5, "sine");
      playTone(ctx, 659.25, 0.42, 0.4, 0.52, "sine");
      return;
    }

    // Default "ktxgo": Giai điệu 4 nốt to, rõ ràng
    playTone(ctx, 523.25, 0, 0.18, 0.55, "triangle");
    playTone(ctx, 659.25, 0.15, 0.18, 0.58, "triangle");
    playTone(ctx, 783.99, 0.3, 0.2, 0.6, "triangle");
    playTone(ctx, 1046.5, 0.48, 0.38, 0.62, "triangle");
  } catch {
    // Ignore autoplay restriction
  }
}

/**
 * Bắt đầu đổ chuông cuộc gọi đến (âm lượng lớn, rõ ràng).
 */
export function startRingtone(ringtoneId?: KtxRingtoneId) {
  stopRingtone();
  playRingtoneBurst(ringtoneId);
  ringInterval = setInterval(() => playRingtoneBurst(ringtoneId), 1600);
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
    playTone(ctx, 440, 0, 0.75, 0.28, "sine");
  } catch {
    // Ignore
  }
}

/**
 * Tiếng "tút... tút..." chờ máy cho phía người gọi.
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
