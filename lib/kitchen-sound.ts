// Sonido de "pedido nuevo" para la cocina (cliente). Un solo AudioContext para toda la página:
// el navegador lo deja sonar solo después de un toque del usuario (unlockKitchenSound), así que la
// vista de cocina muestra un aviso para activarlo. El timbre es fuerte y largo (cocina ruidosa) y
// el celular vibra si puede.

let ctx: AudioContext | null = null;
const listeners = new Set<(on: boolean) => void>();

// Se avisa un momento después: si la franja "activar sonido" se ocultara en el mismo toque, la
// página se correría y el toque caería en otro botón.
const notify = () => {
  setTimeout(() => {
    const on = kitchenSoundReady();
    listeners.forEach((fn) => fn(on));
  }, 600);
};

export function kitchenSoundReady(): boolean {
  return !!ctx && ctx.state === "running";
}

/** Llamar dentro de un toque/clic del usuario: crea y reanuda el audio. */
export function unlockKitchenSound(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().then(notify, notify);
    else notify();
    ctx.onstatechange = notify;
  } catch { /* sin audio en este navegador */ }
}

/** Avisa cuando el sonido queda activo (o deja de estarlo). */
export function onKitchenSoundChange(fn: (on: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Timbre de pedido nuevo: tres tonos ascendentes, dos veces (~1,6 s), y vibración. */
export function playNewOrderSound(): void {
  try {
    navigator.vibrate?.([300, 120, 300, 120, 500]);
  } catch { /* sin vibración */ }
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") void ctx.resume();
    const notes = [880, 1108.7, 1318.5];
    [0, 0.8].forEach((round) => {
      notes.forEach((freq, i) => {
        const t = ctx!.currentTime + round + i * 0.2;
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(ctx!.destination);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    });
  } catch { /* sin audio */ }
}

/** Aviso al mesero de "pedido listo": dos tonos descendentes repetidos y vibración larga. */
export function playReadySound(): void {
  try {
    navigator.vibrate?.([500, 150, 500, 150, 500]);
  } catch { /* sin vibración */ }
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") void ctx.resume();
    [0, 0.6, 1.2].forEach((round) => {
      [1046.5, 784].forEach((freq, i) => {
        const t = ctx!.currentTime + round + i * 0.22;
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(ctx!.destination);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        osc.start(t);
        osc.stop(t + 0.31);
      });
    });
  } catch { /* sin audio */ }
}
