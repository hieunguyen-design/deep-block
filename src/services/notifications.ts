import { TimeBlock } from '../types';

export type NotificationPermissionState =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

/**
 * Plays a warm, non-startling 3-note ascending chime via Web Audio API.
 * Safe for ADHD sensory sensitivity (gentle attack & soft exponential decay).
 */
export function playGentleBlockChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 major triad
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.14 + 0.85);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.9);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1800);
  } catch {
    // Ignore audio context errors if autoplay policy blocks sound
  }
}

export function triggerBlockEndNotification(
  block: TimeBlock,
  options: {
    soundEnabled: boolean;
    onNotificationClick?: (block: TimeBlock) => void;
  }
): void {
  if (options.soundEnabled) {
    playGentleBlockChime();
  }

  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      const notif = new Notification(`Time's up: ${block.plannedJob}`, {
        body: `Tap to log how it went (${block.startTime}–${block.endTime}).`,
        tag: `deepblock-end-${block.id}`,
      });
      notif.onclick = () => {
        window.focus();
        options.onNotificationClick?.(block);
        notif.close();
      };
    } catch {
      // Fallback handled by in-app Check-In modal & title flash
    }
  }
}
