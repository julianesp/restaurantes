"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Flame, RefreshCw, Search } from "lucide-react";
import type { KitchenDish } from "@/app/api/kitchen/dishes/route";
import type { PrepDish } from "@/app/api/kitchen/prep/route";

const hourLabel = (h: number) => {
  const hh = ((h % 24) + 24) % 24;
  const suffix = hh < 12 ? "a. m." : "p. m.";
  return `${hh % 12 === 0 ? 12 : hh % 12} ${suffix}`;
};

/** Cocina: "Para tener listo hoy" (lo que más se pide) y el interruptor "Hay / Se acabó" de cada plato. */
export default function KitchenDishes() {
  const [dishes, setDishes] = useState<KitchenDish[] | null>(null);
  const [prep, setPrep] = useState<PrepDish[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [d, p] = await Promise.all([
      fetch("/api/kitchen/dishes", { cache: "no-store" }).catch(() => null),
      fetch("/api/kitchen/prep", { cache: "no-store" }).catch(() => null),
    ]);
    if (d?.ok) setDishes(await d.json()); else setDishes((prev) => prev ?? []);
    if (p?.ok) setPrep(await p.json()); else setPrep((prev) => prev ?? []);
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  const toggle = async (dish: KitchenDish) => {
    const available = !dish.available;
    setError("");
    setDishes((prev) => prev?.map((x) => (x.kind === dish.kind && x.id === dish.id ? { ...x, available } : x)) ?? prev);
    const res = await fetch("/api/kitchen/dishes", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: dish.kind, id: dish.id, available }),
    }).catch(() => null);
    if (!res?.ok) {
      setError(`No se pudo cambiar "${dish.name}". Intenta de nuevo.`);
      load();
    }
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, KitchenDish[]>();
    for (const d of dishes ?? []) {
      if (q && !d.name.toLowerCase().includes(q)) continue;
      map.set(d.group, [...(map.get(d.group) ?? []), d]);
    }
    return [...map.entries()];
  }, [dishes, query]);
  const soldOut = (dishes ?? []).filter((d) => !d.available).length;

  return (
    <div className="space-y-8">
      {/* Para tener listo hoy */}
      <section aria-labelledby="prep-title" className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 id="prep-title" className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-white">
            <Flame className="h-5 w-5 text-primary-500" /> Para tener listo hoy
          </h2>
          <button onClick={load} aria-label="Actualizar" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
          Lo que más se pide (últimos 30 días, mesas y domicilios). La cantidad sugerida es el promedio de un día con pedidos, más un 20 %.
        </p>
        {prep === null ? (
          <p className="text-sm text-gray-500">Cargando…</p>
        ) : prep.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Todavía no hay pedidos suficientes. Aparecerán aquí a medida que lleguen.</p>
        ) : (
          <ol className="grid gap-3 sm:grid-cols-2">
            {prep.map((d, i) => {
              const pct = Math.min(100, Math.round((d.sold_today / Math.max(1, d.recommended)) * 100));
              return (
                <li key={d.item_id} className="rounded-xl border border-gray-100 p-3 dark:border-gray-700">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold text-gray-900 dark:text-white"><span className="mr-1.5 text-gray-400">{i + 1}.</span>{d.item_name}</p>
                    <p className="shrink-0 text-sm font-bold text-primary-600 dark:text-primary-400">Ten {d.recommended}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Más pedido de {hourLabel(d.peak_start)} a {hourLabel(d.peak_end)} · se pidió {d.days_ordered} {d.days_ordered === 1 ? "día" : "días"} de 30
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden>
                      <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
                    </div>
                    <span>{d.sold_today} hoy</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Se acabó */}
      <section aria-labelledby="soldout-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="soldout-title" className="text-lg font-bold text-gray-900 dark:text-white">¿Se acabó algo?</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Toca el plato para marcarlo agotado. {soldOut > 0 && <strong className="text-red-600 dark:text-red-400">{soldOut} {soldOut === 1 ? "agotado" : "agotados"} ahora.</strong>}
            </p>
          </div>
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Buscar plato</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar plato" className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white" />
          </label>
        </div>
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
        {dishes === null ? (
          <p className="text-sm text-gray-500">Cargando platos…</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{query ? "Ningún plato con ese nombre." : "Este restaurante todavía no tiene platos."}</p>
        ) : (
          <div className="space-y-5">
            {groups.map(([group, list]) => (
              <div key={group}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{group}</h3>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((d) => (
                    <li key={`${d.kind}:${d.id}`}>
                      <button
                        onClick={() => toggle(d)}
                        aria-pressed={!d.available}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition-colors ${
                          d.available
                            ? "border-gray-200 bg-white hover:border-red-300 dark:border-gray-700 dark:bg-gray-800"
                            : "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40"
                        }`}
                      >
                        <span className={`font-medium ${d.available ? "text-gray-900 dark:text-white" : "text-red-700 line-through dark:text-red-300"}`}>{d.name}</span>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${d.available ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" : "bg-red-600 text-white"}`}>
                          {d.available ? "Hay" : "Se acabó"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
