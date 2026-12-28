import { mealSlots, newAccessToken, isAccessToken, firstName, type TiqueteraMove } from "@/lib/tiquetera";

const d = (day: number) => `2026-12-${String(day).padStart(2, "0")}T17:00:00.000Z`;
const m = (tipo: TiqueteraMove["tipo"], day: number, cantidad = 1): TiqueteraMove => ({ tipo, cantidad, created_at: d(day) });

it("marca las comidas en orden con su fecha", () => {
  const slots = mealSlots(30, 2, [m("descuento", 3), m("descuento", 1)]);
  expect(slots).toHaveLength(30);
  expect(slots.slice(0, 3)).toEqual([
    { n: 1, eaten: true, date: d(1) },
    { n: 2, eaten: true, date: d(3) },
    { n: 3, eaten: false, date: null },
  ]);
});

it("una anulación desmarca la última; una recarga empieza de cero", () => {
  expect(mealSlots(30, 1, [m("descuento", 1), m("descuento", 2), m("anulacion", 3)])[0]).toEqual({ n: 1, eaten: true, date: d(1) });
  const afterRecharge = mealSlots(30, 1, [m("descuento", 1), m("descuento", 2), m("recarga", 5, 30), m("descuento", 6)]);
  expect(afterRecharge.filter((s) => s.eaten)).toEqual([{ n: 1, eaten: true, date: d(6) }]);
});

it("tiqueteras viejas sin historial: las usadas salen marcadas sin fecha", () => {
  const slots = mealSlots(30, 3, [m("descuento", 9)]);
  expect(slots.slice(0, 4).map((s) => [s.eaten, s.date])).toEqual([[true, null], [true, null], [true, d(9)], [false, null]]);
});

it("nunca marca más casillas que el total", () => {
  expect(mealSlots(30, 40, []).filter((s) => s.eaten)).toHaveLength(30);
});

it("token largo, aleatorio y validable; nombre corto", () => {
  const a = newAccessToken();
  expect(isAccessToken(a)).toBe(true);
  expect(a).not.toBe(newAccessToken());
  expect(isAccessToken("../../etc")).toBe(false);
  expect(firstName("  María José García ")).toBe("María");
});
