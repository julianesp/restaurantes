// lib/daily-meal.ts: el almuerzo armado no debe aceptar datos raros del panel ni precios del cliente.

import {
  decodeSelection, defaultSelection, encodeSelection, mealFromRow, mealOrderMessage, orderPath,
  parseMealInput, parseSections, priceSelection, dailyMenuShareText, clampQuantity, selectionDetails, NONE_OPTION, mealNotesText, cleanMealNote, type DailyMeal,
} from "@/lib/daily-meal";

let n = 0;
const seqId = () => `id${String(++n).padStart(4, "0")}`;

const meal: DailyMeal = {
  id: "meal1",
  name: "Almuerzo del día",
  description: null,
  price: 15000,
  image: null,
  available: true,
  sections: [
    { id: "sopa", title: "Sopa", mode: "optional", options: [{ id: "arro", name: "Sopa de arrocillo", image: null, extra: 0 }] },
    { id: "band", title: "Bandeja", mode: "included", options: [{ id: "arroz", name: "Arroz", image: null, extra: 0 }, { id: "ensa", name: "Ensalada dulce", image: null, extra: 0 }] },
    { id: "prot", title: "Proteína", mode: "one", options: [{ id: "poll", name: "Pollo apanado", image: "/media/r/p.webp", extra: 0 }, { id: "res1", name: "Carne de res", image: null, extra: 3000 }] },
    { id: "adic", title: "Adicionales", mode: "many", options: [{ id: "huev", name: "Huevo", image: null, extra: 2000 }, { id: "maduro", name: "Maduro", image: null, extra: 1500 }] },
  ],
};

describe("parseSections", () => {
  it("limpia textos, descarta opciones y secciones vacías y rechaza URLs de imagen peligrosas", () => {
    const out = parseSections(
      [
        { id: "ok12", title: "  Proteína   a elegir ", mode: "one", options: [
          { name: "Pollo", extra: "2.000", image: "javascript:alert(1)" },
          { name: "  ", extra: 5 },
          { name: "Res", extra: -10, image: "/media/r/res.webp" },
        ] },
        { title: "Vacía", mode: "one", options: [] },
        { title: "", mode: "one", options: [{ name: "Sin título" }] },
        { title: "Bandeja", mode: "raro", options: [{ name: "Arroz", extra: 999 }] },
        { title: "Incluido", mode: "included", options: [{ name: "Arroz", extra: 999 }] },
      ],
      seqId
    );
    expect(out.map((s) => [s.title, s.mode])).toEqual([["Proteína a elegir", "one"], ["Bandeja", "one"], ["Incluido", "included"]]);
    expect(out[0].id).toBe("ok12");
    expect(out[0].options).toEqual([
      { id: expect.any(String), name: "Pollo", image: null, extra: 2000 },
      { id: expect.any(String), name: "Res", image: "/media/r/res.webp", extra: 0 },
    ]);
    // Lo incluido nunca cobra recargo
    expect(out[2].options[0].extra).toBe(0);
  });

  it("no repite ids aunque el panel mande duplicados", () => {
    const out = parseSections([{ id: "dup1", title: "A", options: [{ id: "dup1", name: "x" }, { id: "dup1", name: "y" }] }], seqId);
    const ids = [out[0].id, ...out[0].options.map((o) => o.id)];
    expect(new Set(ids).size).toBe(3);
  });

  it("parseMealInput exige nombre, precio y al menos una sección", () => {
    expect(parseMealInput({ name: "", price: 1000, sections: meal.sections }).ok).toBe(false);
    expect(parseMealInput({ name: "A", price: 0, sections: meal.sections }).ok).toBe(false);
    expect(parseMealInput({ name: "A", price: "$15.000", sections: [] }).ok).toBe(false);
    const ok = parseMealInput({ name: "Almuerzo", price: "$15.000", sections: meal.sections, image: "data:image/png;base64,xx" });
    expect(ok).toMatchObject({ ok: true, value: { price: 15000, image: null } });
  });

  it("mealFromRow lee la fila de D1 y conserva los ids guardados", () => {
    const m = mealFromRow({ id: "x", name: "A", price: 15000, available: 1, sections: JSON.stringify(meal.sections) });
    expect(m.sections.map((s) => s.id)).toEqual(["sopa", "band", "prot", "adic"]);
    expect(m.available).toBe(true);
    expect(mealFromRow({ id: "x", name: "A", price: 1, sections: "{roto" }).sections).toEqual([]);
  });
});

describe("priceSelection", () => {
  it("suma los recargos de lo elegido; lo incluido va completo y gratis", () => {
    const r = priceSelection(meal, { sopa: ["arro"], prot: ["res1"], adic: ["huev", "maduro"] });
    expect(r).toMatchObject({ ok: true, unitPrice: 15000 + 3000 + 2000 + 1500 });
    if (!r.ok) throw new Error();
    expect(r.lines.find((l) => l.section === "Bandeja")!.options).toHaveLength(2);
  });

  it("de lo incluido se pueden quitar cosas sueltas sin cambiar el precio; quitarlo todo = 'Sin …'", () => {
    const r = priceSelection(meal, { prot: ["poll"], band: ["ensa", "inventada"] });
    expect(r).toMatchObject({ ok: true, unitPrice: 15000 });
    if (!r.ok) throw new Error();
    expect(selectionDetails(r.lines)).toContain("Bandeja: Ensalada dulce (sin arroz)");
    const none = priceSelection(meal, { prot: ["poll"], band: ["inventada"] });
    if (!none.ok) throw new Error();
    expect(selectionDetails(none.lines)).toContain("Sin bandeja");
  });

  it("notas por parte del plato: limpias, cortas y en el orden del almuerzo", () => {
    expect(mealNotesText(meal, { prot: "  bien   asada ", sopa: "sin cilantro", otra: "x" })).toBe("Sopa: sin cilantro · Proteína: bien asada");
    expect(cleanMealNote("a".repeat(200))).toHaveLength(80);
  });

  it("exige la proteína, una sola sopa y opciones que existan", () => {
    expect(priceSelection(meal, { prot: [] })).toMatchObject({ ok: false });
    expect(priceSelection(meal, { prot: ["poll", "res1"] })).toMatchObject({ ok: false });
    expect(priceSelection(meal, { prot: ["poll"], sopa: ["arro", "otra"] })).toMatchObject({ ok: false });
    expect(priceSelection(meal, { prot: ["inventada"] })).toMatchObject({ ok: false });
  });

  it("'Sin …': el cliente quita una parte (aunque sea incluida) sin cambiar el precio; viaja en el enlace", () => {
    const sel = { sopa: [NONE_OPTION], band: [NONE_OPTION], prot: ["res1"] };
    const r = priceSelection(meal, sel);
    expect(r).toMatchObject({ ok: true, unitPrice: 18000 });
    if (!r.ok) throw new Error();
    expect(selectionDetails(r.lines)).toEqual(["Sin sopa", "Sin bandeja", "Proteína: Carne de res (+$3.000)"]);
    expect(decodeSelection(encodeSelection(sel))).toEqual(sel);
    // Nadie puede llamar "nada" a una opción real
    expect(parseSections([{ title: "Bebida", mode: "one", options: [{ id: NONE_OPTION, name: "Jugo" }] }], seqId)[0].options[0].id).not.toBe(NONE_OPTION);
  });

  it("la selección por defecto es válida y cuesta el precio base", () => {
    expect(priceSelection(meal, defaultSelection(meal))).toMatchObject({ ok: true, unitPrice: 15000 });
  });
});

describe("enlace del pedido", () => {
  it("codifica y decodifica la selección e ignora basura", () => {
    const sel = { sopa: ["arro"], prot: ["poll"], adic: ["huev", "maduro"], vacia: [] };
    const enc = encodeSelection(sel);
    expect(decodeSelection(enc)).toEqual({ sopa: ["arro"], prot: ["poll"], adic: ["huev", "maduro"] });
    expect(decodeSelection("<script>.x~prot.poll-../../")).toEqual({ prot: ["poll"] });
    expect(decodeSelection(null)).toEqual({});
  });

  it("orderPath limita la cantidad", () => {
    expect(orderPath("meal1", { prot: ["poll"] }, 500)).toBe("/hoy/pedido?m=meal1&s=prot.poll&n=50");
    expect(clampQuantity("abc")).toBe(1);
  });
});

describe("mensajes", () => {
  it("el pedido del cliente lleva el detalle, el total y el enlace con fotos", () => {
    const r = priceSelection(meal, { prot: ["res1"], adic: ["huev"] });
    if (!r.ok) throw new Error();
    const msg = mealOrderMessage({ restaurant: "Fogón", meal, lines: r.lines, unitPrice: r.unitPrice, quantity: 2, url: "https://x.brasaya.com/hoy/pedido?m=meal1" });
    expect(msg).toContain("2 almuerzos");
    expect(msg).toContain("• Proteína: Carne de res (+$3.000)");
    expect(msg).toContain("• Bandeja: Arroz, Ensalada dulce");
    expect(msg).toContain("*Total: $40.000*");
    expect(msg).toContain("https://x.brasaya.com/hoy/pedido?m=meal1");
  });

  it("el texto para compartir resume lo de hoy y lleva a /hoy", () => {
    const txt = dailyMenuShareText({ restaurant: "Fogón", dateLabel: "lunes 1 de diciembre", meals: [meal], specials: [{ name: "Bandeja paisa", price: "$28.000" }], url: "https://x.brasaya.com/hoy" });
    expect(txt).toContain("🍛 *Almuerzo del día* – $15.000");
    expect(txt).toContain("• Proteína (elige una): Pollo apanado, Carne de res +$3.000");
    expect(txt).toContain("• Bandeja paisa – $28.000");
    expect(txt.trim().endsWith("https://x.brasaya.com/hoy")).toBe(true);
  });
});
