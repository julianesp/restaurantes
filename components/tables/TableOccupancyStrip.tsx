"use client";

import type { TableState } from "./useTables";

/** Franja de mesas para marcar, con un toque, cuáles están ocupadas (lo ve el cliente al reservar). */
export default function TableOccupancyStrip({
  tables, occupiedCount, onToggle,
}: {
  tables: TableState[];
  occupiedCount: number;
  onToggle: (n: number, occupied: boolean) => void;
}) {
  return (
    <section className="mb-6 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800" aria-labelledby="occupancy-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="occupancy-title" className="font-semibold text-gray-900 dark:text-white">Mesas ahora</h2>
        <p className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-300">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green-500" />{tables.length - occupiedCount} {tables.length - occupiedCount === 1 ? "libre" : "libres"}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />{occupiedCount} {occupiedCount === 1 ? "ocupada" : "ocupadas"}</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tables.map(({ table_number: n, occupied }) => (
          <button
            key={n}
            onClick={() => onToggle(n, !occupied)}
            aria-pressed={occupied}
            aria-label={`Mesa ${n}: ${occupied ? "ocupada, tocar para liberar" : "libre, tocar para ocupar"}`}
            className={`min-w-[3rem] rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors ${
              occupied
                ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                : "border-green-300 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        Toca una mesa para cambiarla. Un pedido desde la mesa la marca ocupada sola; cuando se vayan, libérala. Los clientes que reservan ven cuáles están libres.
      </p>
    </section>
  );
}
