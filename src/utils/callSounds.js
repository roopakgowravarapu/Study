let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockCallAudio() {
  getAudioContext();
}

function playToneBurst(freqs, durationSec, volume = 0.08) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  gain.connect(ctx.destination);

  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }
}

export function startRingbackTone() {
  const ringOnce = () => playToneBurst([440, 480], 0.9, 0.06);
  ringOnce();
  const id = setInterval(ringOnce, 2800);
  return () => clearInterval(id);
}

export function startIncomingRingtone() {
  const ringOnce = () => {
    playToneBurst([523.25, 659.25], 0.35, 0.1);
    setTimeout(() => playToneBurst([659.25, 783.99], 0.45, 0.1), 380);
  };
  ringOnce();
  const id = setInterval(ringOnce, 2000);
  return () => clearInterval(id);
}

export function playMessageChime() {
  playToneBurst([587.33, 880], 0.22, 0.07);
}

export function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

export function showBrowserNotification({ title, body, tag, onClick }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;
  try {
    const notif = new Notification(title, { body, tag });
    notif.onclick = () => {
      window.focus();
      notif.close();
      onClick?.();
    };
    return notif;
  } catch {
    return null;
  }
}
