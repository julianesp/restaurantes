"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, X } from "lucide-react";
import { kitchenSoundReady, onKitchenSoundChange, playReadySound, unlockKitchenSound } from "@/lib/kitchen-sound";

const POLL_MS = 8_000;

/**
 * Avisos del mesero en TODAS sus pantallas (mesas, tomar pedido, chat): cuando la cocina marca uno de
 * sus pedidos como "listo", suena, vibra y aparece arriba "¡Mesa 3 lista para entregar!".
 * También muestra la franja para activar el sonido (el navegador no suena sin un toque antes).
 */
export default function WaiterAlerts({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [soundOn, setSoundOn] = useState(false);
  const [ready, setReady] = useState<string[]>([]);
  const last = useRef<Map<string, string> | null>(null);
  // logout cambia en cada render del padre: se guarda en una ref para no reiniciar el sondeo
  const expired = useRef(onExpired);
  expired.current = onExpired;

  useEffect(() => {
    setSoundOn(kitchenSoundReady());
    const off = onKitchenSoundChange(setSoundOn);
    const unlock = () => unlockKitchenSound();
    window.addEventListener("pointerdown", unlock);
    return () => { off(); window.removeEventListener("pointerdown", unlock); };
  }, []);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const res = await fetch("/api/orders/table?active=1", { headers: token ? { "X-Waiter-Token": token } : {} });
        if (res.status === 401) return expired.current();
        if (!res.ok || stop) return;
        const data = (await res.json()) as Array<{ id: string; status: string; table_id: string }>;
        if (last.current) {
          const nowReady = data.filter((o) => o.status === "ready" && last.current!.get(o.id) !== "ready").map((o) => o.table_id);
          if (nowReady.length) {
            playReadySound();
            setReady((prev) => [...new Set([...prev, ...nowReady])]);
          }
        }
        last.current = new Map(data.map((o) => [o.id, o.status]));
        // Lo que ya se entregó deja de avisarse
        setReady((prev) => prev.filter((table) => data.some((o) => o.table_id === table && o.status === "ready")));
      } catch { /* se reintenta */ }
    };
    check();
    const id = setInterval(check, POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, [token]);

  return (
    <>
      {!soundOn && (
        <button
          type="button"
          onClick={() => unlockKitchenSound()}
          className="flex w-full items-center justify-center gap-2 bg-yellow-300 px-4 py-2 text-sm font-bold text-gray-950 hover:bg-yellow-200"
        >
          <BellRing className="h-4 w-4 animate-pulse" />
          Toca aquí para activar el sonido cuando la cocina tenga tu pedido listo
        </button>
      )}
      {ready.length > 0 && (
        <div role="alert" className="sticky top-0 z-40 flex items-center gap-3 bg-green-600 px-4 py-3 text-white shadow-lg">
          <BellRing className="h-6 w-6 shrink-0 animate-bounce" />
          <Link href="/mesero" className="min-w-0 flex-1 font-bold">
            ¡{ready.length === 1 ? `Mesa ${ready[0]} lista` : `Mesas ${ready.join(", ")} listas`} para entregar!
            <span className="block text-xs font-medium text-white/90">Toca para ver y marcar como entregado</span>
          </Link>
          <button type="button" onClick={() => setReady([])} aria-label="Cerrar aviso" className="rounded-lg p-1.5 hover:bg-white/15">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
    </>
  );
}
