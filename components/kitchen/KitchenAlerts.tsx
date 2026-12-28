"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BellRing } from "lucide-react";
import { kitchenSoundReady, onKitchenSoundChange, playNewOrderSound, unlockKitchenSound } from "@/lib/kitchen-sound";

/**
 * Avisos de la cocina en todas sus pantallas:
 * - Franja para activar el sonido (el navegador no deja sonar hasta que alguien toca la pantalla).
 * - Fuera del tablero (/cocina/platos, chat) vigila los pedidos y suena si llega uno nuevo; en el
 *   tablero ya lo hace OrdersBoard.
 * - Mantiene la pantalla encendida mientras la cocina está abierta (si el navegador lo permite),
 *   porque con la pantalla apagada el navegador deja de revisar pedidos.
 */
export default function KitchenAlerts() {
  const pathname = usePathname();
  const onBoard = pathname === "/cocina";
  const [soundOn, setSoundOn] = useState(false);
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    setSoundOn(kitchenSoundReady());
    const off = onKitchenSoundChange(setSoundOn);
    const unlock = () => unlockKitchenSound();
    window.addEventListener("pointerdown", unlock);
    return () => { off(); window.removeEventListener("pointerdown", unlock); };
  }, []);

  // Pantalla siempre encendida (Wake Lock); se pide de nuevo al volver a la pestaña
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    let lock: Sentinel | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    const request = () => {
      if (document.visibilityState === "visible" && nav.wakeLock) nav.wakeLock.request("screen").then((l) => { lock = l; }).catch(() => {});
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => { document.removeEventListener("visibilitychange", request); lock?.release().catch(() => {}); };
  }, []);

  // Fuera del tablero: revisar pedidos cada 10 s y sonar con los nuevos
  useEffect(() => {
    if (onBoard) { known.current = null; return; }
    let stop = false;
    const check = async () => {
      try {
        const [t, d] = await Promise.all([
          fetch("/api/orders/table?active=1").then((r) => (r.ok ? r.json() : [])).catch(() => []),
          fetch("/api/orders/delivery?active=1").then((r) => (r.ok ? r.json() : [])).catch(() => []),
        ]);
        if (stop) return;
        const ids = [...(t as Array<{ id: string }>).map((o) => o.id), ...(d as Array<{ id: string }>).map((o) => `d:${o.id}`)];
        if (known.current && ids.some((id) => !known.current!.has(id))) playNewOrderSound();
        known.current = new Set([...(known.current ?? []), ...ids]);
      } catch { /* se reintenta */ }
    };
    check();
    const id = setInterval(check, 10_000);
    return () => { stop = true; clearInterval(id); };
  }, [onBoard]);

  if (soundOn) return null;
  return (
    <button
      type="button"
      onClick={() => { unlockKitchenSound(); playNewOrderSound(); }}
      className="flex w-full items-center justify-center gap-2 bg-yellow-300 px-4 py-2.5 text-sm font-bold text-gray-950 hover:bg-yellow-200"
    >
      <BellRing className="h-4 w-4 animate-pulse" />
      Toca aquí para activar el sonido de los pedidos nuevos
    </button>
  );
}
