/**
 * Almuerzo armado del día (tabla daily_meals): el restaurante define secciones (sopa, principio,
 * proteína a elegir, adicionales…) con fotos, y el cliente arma su plato en /hoy. Puro: lo usan la
 * API, las páginas y el navegador.
 */

/**
 * Cómo se elige en una sección:
 * - included: viene en el plato, el cliente no elige (se muestra con su foto)
 * - one: elige exactamente una opción (p. ej. la proteína)
 * - optional: elige una o ninguna (p. ej. la sopa)
 * - many: elige las que quiera (adicionales, porciones extra)
 */
export type SectionMode = "included" | "one" | "optional" | "many";

export const SECTION_MODES: Record<SectionMode, string> = {
  included: "Incluido (no se elige)",
  one: "Elige una (obligatorio)",
  optional: "Elige una (opcional)",
  many: "Elige varias (adicionales)",
};

export interface MealOption {
  id: string;
  name: string;
  image: string | null;
  /** Recargo en pesos sobre el precio base (0 si no cuesta más). */
  extra: number;
}

export interface MealSection {
  id: string;
  title: string;
  mode: SectionMode;
  options: MealOption[];
}

export interface DailyMeal {
  id: string;
  name: string;
  description: string | null;
  /** Precio base en pesos. */
  price: number;
  image: string | null;
  sections: MealSection[];
  available: boolean;
}

/** Opciones elegidas por sección: { [sectionId]: [optionId, …] } */
export type MealSelection = Record<string, string[]>;

export const LIMITS = { sections: 10, options: 16, title: 60, name: 80, description: 300, extra: 200_000, price: 2_000_000, quantity: 50 };

const ID_RE = /^[a-z0-9]{4,16}$/;

/**
 * Opción reservada "sin esta parte": `{ [sección]: ["nada"] }` = el cliente no quiere esa parte del
 * plato (sin sopa, sin principio, sin jugo). No cambia el precio y va a la cocina como "Sin sopa".
 */
export const NONE_OPTION = "nada";

/** Identificador corto para secciones y opciones (va en el enlace del pedido). */
export function shortId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const money = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : 0;
};
/** Solo fotos subidas al sitio (/media/…) o https: nada de javascript: ni data: */
const imageUrl = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= 500 && (s.startsWith("/media/") || s.startsWith("https://")) ? s : null;
};

/**
 * Valida y limpia las secciones que manda el panel. Descarta opciones sin nombre y secciones vacías,
 * recorta textos, normaliza recargos y asigna ids que falten o vengan mal formados.
 */
export function parseSections(input: unknown, newId: () => string = shortId): MealSection[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const id = (v: unknown) => {
    let out = typeof v === "string" && ID_RE.test(v) && v !== NONE_OPTION && !seen.has(v) ? v : newId();
    while (seen.has(out) || out === NONE_OPTION) out = newId();
    seen.add(out);
    return out;
  };

  const sections: MealSection[] = [];
  for (const raw of input.slice(0, LIMITS.sections)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const title = text(r.title, LIMITS.title);
    const mode: SectionMode = (Object.keys(SECTION_MODES) as SectionMode[]).includes(r.mode as SectionMode) ? (r.mode as SectionMode) : "one";
    const options: MealOption[] = [];
    for (const o of Array.isArray(r.options) ? r.options.slice(0, LIMITS.options) : []) {
      if (!o || typeof o !== "object") continue;
      const op = o as Record<string, unknown>;
      const name = text(op.name, LIMITS.name);
      if (!name) continue;
      options.push({ id: id(op.id), name, image: imageUrl(op.image), extra: mode === "included" ? 0 : money(op.extra, LIMITS.extra) });
    }
    if (!title || options.length === 0) continue;
    sections.push({ id: id(r.id), title, mode, options });
  }
  return sections;
}

/** Datos del almuerzo que manda el panel (POST/PATCH). Devuelve un error legible si falta algo. */
export function parseMealInput(body: Record<string, unknown>):
  | { ok: true; value: { name: string; description: string | null; price: number; image: string | null; sections: MealSection[] } }
  | { ok: false; error: string } {
  const name = text(body.name, LIMITS.name);
  if (!name) return { ok: false, error: "Ponle un nombre, por ejemplo \"Almuerzo del día\"." };
  const price = money(body.price, LIMITS.price);
  if (price <= 0) return { ok: false, error: "Escribe el precio del almuerzo." };
  const sections = parseSections(body.sections);
  if (sections.length === 0) return { ok: false, error: "Agrega al menos una sección con una opción (por ejemplo, la proteína)." };
  return {
    ok: true,
    value: { name, description: text(body.description, LIMITS.description) || null, price, image: imageUrl(body.image), sections },
  };
}

/** Fila de D1 → DailyMeal (sections viene como texto JSON). */
export function mealFromRow(row: Record<string, unknown>): DailyMeal {
  let sections: unknown = [];
  try {
    sections = typeof row.sections === "string" ? JSON.parse(row.sections) : row.sections;
  } catch {
    sections = [];
  }
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: (row.description as string | null) ?? null,
    price: Number(row.price) || 0,
    image: (row.image as string | null) ?? null,
    // Lo guardado ya pasó por parseSections: se conservan los ids tal cual
    sections: parseSections(sections, () => "x" + shortId()),
    available: row.available === true || row.available === 1,
  };
}

// ---------------------------------------------------------------------------
// Selección del cliente
// ---------------------------------------------------------------------------

/** Selección inicial: la primera opción en las secciones "elige una"; nada en las demás. */
export function defaultSelection(meal: DailyMeal): MealSelection {
  const sel: MealSelection = {};
  for (const s of meal.sections) sel[s.id] = s.mode === "one" ? [s.options[0].id] : [];
  return sel;
}

export interface PricedLine {
  section: string;
  mode: SectionMode;
  options: MealOption[];
  /** El cliente no quiere esta parte ("Sin sopa") */
  removed?: boolean;
  /** Parte incluida a la que el cliente le quitó cosas: lo que NO quiere ("sin frijoles") */
  without?: MealOption[];
}

export type PricedMeal =
  | { ok: true; unitPrice: number; lines: PricedLine[] }
  | { ok: false; error: string };

/**
 * Valida la selección contra el almuerzo y calcula el precio por plato (base + recargos). En las
 * secciones "incluido" la selección es lo que el cliente SÍ quiere (vacía = todo): puede quitar cosas
 * sueltas ("sin frijoles") sin que cambie el precio.
 */
export function priceSelection(meal: DailyMeal, selection: MealSelection): PricedMeal {
  let unitPrice = meal.price;
  const lines: PricedLine[] = [];
  for (const s of meal.sections) {
    if ((selection[s.id] ?? []).includes(NONE_OPTION)) {
      lines.push({ section: s.title, mode: s.mode, options: [], removed: true });
      continue;
    }
    if (s.mode === "included") {
      const keep = selection[s.id] ?? [];
      const kept = keep.length ? s.options.filter((o) => keep.includes(o.id)) : s.options;
      if (kept.length === 0) lines.push({ section: s.title, mode: s.mode, options: [], removed: true });
      else {
        const without = s.options.filter((o) => !kept.includes(o));
        lines.push({ section: s.title, mode: s.mode, options: kept, ...(without.length ? { without } : {}) });
      }
      continue;
    }
    const ids = [...new Set(selection[s.id] ?? [])];
    const chosen = ids.map((id) => s.options.find((o) => o.id === id));
    if (chosen.some((o) => !o)) return { ok: false, error: `Esa opción de "${s.title}" ya no está disponible.` };
    const opts = chosen as MealOption[];
    if (s.mode === "one" && opts.length !== 1) return { ok: false, error: `Elige una opción de "${s.title}".` };
    if (s.mode === "optional" && opts.length > 1) return { ok: false, error: `Solo puedes elegir una opción de "${s.title}".` };
    unitPrice += opts.reduce((sum, o) => sum + o.extra, 0);
    if (opts.length) lines.push({ section: s.title, mode: s.mode, options: opts });
  }
  return { ok: true, unitPrice, lines };
}

/** Líneas legibles del plato armado: "Proteína: Pollo apanado (+$2.000)". */
export function selectionDetails(lines: PricedLine[]): string[] {
  return lines.map((l) =>
    l.removed
      ? `Sin ${l.section.charAt(0).toLowerCase()}${l.section.slice(1)}`
      : `${l.section}: ${l.options.map((o) => (o.extra ? `${o.name} (+${cop(o.extra)})` : o.name)).join(", ")}` +
        (l.without?.length ? ` (${l.without.map((o) => `sin ${o.name.charAt(0).toLowerCase()}${o.name.slice(1)}`).join(", ")})` : "")
  );
}

/** Lo que el comensal escribe en una parte del plato ("aromática", "poquito arroz"): texto limpio y corto. */
export const MEAL_NOTE_MAX = 80;
export const cleanMealNote = (v: unknown, max = MEAL_NOTE_MAX) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Notas por parte del plato → "Bebida: aromática · Sopa: sin cilantro" (secciones en el orden del almuerzo). */
export function mealNotesText(meal: DailyMeal, notes: Record<string, string>): string {
  return meal.sections
    .map((s) => [s.title, cleanMealNote(notes[s.id])] as const)
    .filter(([, n]) => n)
    .map(([t, n]) => `${t}: ${n}`)
    .join(" · ");
}

// Enlace del pedido (/hoy/pedido?m=<meal>&s=<sección>.<opción>-<opción>~…&n=<cantidad>): solo ids de
// platos, nunca datos del cliente.

export function encodeSelection(selection: MealSelection): string {
  return Object.entries(selection)
    .filter(([, ids]) => ids.length > 0)
    .map(([sec, ids]) => `${sec}.${ids.join("-")}`)
    .join("~");
}

export function decodeSelection(raw: string | null | undefined): MealSelection {
  const sel: MealSelection = {};
  for (const part of (raw ?? "").split("~").slice(0, LIMITS.sections)) {
    const [sec, ids] = part.split(".");
    if (!sec || !ID_RE.test(sec) || !ids) continue;
    sel[sec] = ids.split("-").filter((id) => ID_RE.test(id)).slice(0, LIMITS.options);
  }
  return sel;
}

export const clampQuantity = (n: unknown) => Math.min(Math.max(Math.floor(Number(n)) || 1, 1), LIMITS.quantity);

export function orderPath(mealId: string, selection: MealSelection, quantity: number): string {
  const q = new URLSearchParams({ m: mealId, s: encodeSelection(selection), n: String(clampQuantity(quantity)) });
  return `/hoy/pedido?${q.toString()}`;
}

// ---------------------------------------------------------------------------
// Textos para WhatsApp
// ---------------------------------------------------------------------------

export const cop = (n: number) => `$${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(n)}`;

/** Mensaje del cliente al restaurante con su plato armado y el enlace para verlo con fotos. */
export function mealOrderMessage(opts: {
  restaurant: string;
  meal: DailyMeal;
  lines: PricedLine[];
  unitPrice: number;
  quantity: number;
  url: string;
  service?: string;
  /** Lo que el cliente escribió por parte del plato (mealNotesText) */
  notes?: string;
}): string {
  const { meal, quantity, unitPrice } = opts;
  return [
    `🍽️ ¡Hola, ${opts.restaurant}! Quiero ${quantity === 1 ? "este almuerzo" : `${quantity} almuerzos así`}:`,
    "",
    `*${meal.name}*${quantity > 1 ? ` x ${quantity}` : ""}`,
    ...selectionDetails(opts.lines).map((d) => `• ${d}`),
    ...(opts.notes ? [`📝 ${opts.notes}`] : []),
    "",
    `*Total: ${cop(unitPrice * quantity)}*`,
    ...(opts.service ? [`🚚 ${opts.service}`] : []),
    "",
    `📷 Mi plato con fotos: ${opts.url}`,
  ].join("\n");
}

/** Texto que el restaurante comparte con quien le escribe: lo que hay hoy y el enlace para armar el plato. */
export function dailyMenuShareText(opts: {
  restaurant: string;
  dateLabel: string;
  meals: DailyMeal[];
  specials: Array<{ name: string; price: string | null }>;
  url: string;
}): string {
  const out = [`*Menú de hoy – ${opts.restaurant}*`, `_${opts.dateLabel}_`, ""];
  for (const m of opts.meals) {
    out.push(`🍛 *${m.name}* – ${cop(m.price)}`);
    for (const s of m.sections) {
      const label = s.mode === "one" ? `${s.title} (elige una)` : s.mode === "optional" ? `${s.title} (opcional)` : s.title;
      out.push(`• ${label}: ${s.options.map((o) => (o.extra ? `${o.name} +${cop(o.extra)}` : o.name)).join(", ")}`);
    }
    out.push("");
  }
  if (opts.specials.length) {
    out.push("⭐ *También hoy*");
    for (const s of opts.specials) out.push(`• ${s.name}${s.price ? ` – ${s.price}` : ""}`);
    out.push("");
  }
  out.push(`👉 Arma tu plato y mira las fotos aquí: ${opts.url}`);
  return out.join("\n");
}

/** Plantilla para empezar: el corrientazo típico (el restaurante cambia nombres y agrega fotos). */
export function corrientazoTemplate(): MealSection[] {
  const opt = (name: string, extra = 0): MealOption => ({ id: shortId(), name, image: null, extra });
  return [
    { id: shortId(), title: "Sopa", mode: "optional", options: [opt("Sopa de arrocillo")] },
    { id: shortId(), title: "Bandeja", mode: "included", options: [opt("Arroz"), opt("Principio"), opt("Ensalada dulce")] },
    { id: shortId(), title: "Proteína", mode: "one", options: [opt("Pollo apanado"), opt("Carne molida")] },
    { id: shortId(), title: "Bebida", mode: "optional", options: [opt("Jugo natural")] },
    { id: shortId(), title: "Adicionales", mode: "many", options: [opt("Porción extra de arroz", 2000), opt("Huevo frito", 2000)] },
  ];
}
