"use client";

import { useCallback, useEffect, useState } from "react";

/** Mesa del restaurante con su estado actual (GET /api/tables). */
export interface TableState {
  table_number: number;
  capacity: number;
  occupied: boolean;
}

/**
 * Mesas del restaurante y si están ocupadas, refrescadas cada 15 s (otro mesero o un pedido por QR
 * pueden cambiarlas). `toggle` marca una mesa ocupada/libre; `headers` lleva el token del mesero.
 */
export function useTables(headers?: () => Record<string, string>) {
  const [tables, setTables] = useState<TableState[] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tables", { cache: "no-store" });
      if (res.ok) setTables(await res.json());
      else setTables((prev) => prev ?? []);
    } catch {
      setTables((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [load]);

  const toggle = useCallback(
    async (n: number, occupied: boolean) => {
      // Optimista: el botón cambia al instante y se corrige si el servidor no acepta
      setTables((prev) => prev?.map((t) => (t.table_number === n ? { ...t, occupied } : t)) ?? prev);
      const res = await fetch("/api/tables", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(headers?.() ?? {}) },
        body: JSON.stringify({ table_number: n, occupied }),
      }).catch(() => null);
      if (!res?.ok) await load();
      return !!res?.ok;
    },
    [headers, load]
  );

  return { tables, reload: load, toggle };
}
