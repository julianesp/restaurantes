// Tiquetera como tarjeta de casillas: cada comida comprada es una casilla y se marca cuando el
// comensal come. Puro (sin base de datos): lo usan el panel y la página del cliente.

export interface TiqueteraMove {
  tipo: "descuento" | "recarga" | "anulacion";
  cantidad: number;
  created_at: string;
}

export interface MealSlot {
  /** Número de la casilla, desde 1 */
  n: number;
  /** Ya la comió */
  eaten: boolean;
  /** Cuándo la marcó el restaurante (null si se marcó antes de que existiera el historial) */
  date: string | null;
}

/**
 * Casillas de la tiquetera desde la última recarga: las comidas marcadas en orden, con su fecha.
 * Una anulación desmarca la última. `used` (comidas_usadas) manda: si el historial tiene menos
 * marcas (tiqueteras viejas), las que faltan salen marcadas sin fecha.
 */
export function mealSlots(total: number, used: number, moves: TiqueteraMove[]): MealSlot[] {
  const chronological = [...moves].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let dates: string[] = [];
  for (const m of chronological) {
    if (m.tipo === "recarga") dates = [];
    else if (m.tipo === "descuento") for (let i = 0; i < Math.max(1, m.cantidad); i++) dates.push(m.created_at);
    else if (m.tipo === "anulacion") dates = dates.slice(0, Math.max(0, dates.length - Math.max(1, m.cantidad)));
  }
  const eaten = Math.min(Math.max(0, used), total);
  // Las marcas con fecha son las más recientes; las más viejas (sin historial) van primero
  const known = dates.slice(-eaten);
  const unknown = eaten - known.length;
  return Array.from({ length: total }, (_, i) => ({
    n: i + 1,
    eaten: i < eaten,
    date: i < unknown ? null : i < eaten ? known[i - unknown] : null,
  }));
}

/** Token del enlace personal: 24 bytes aleatorios en base64url (32 caracteres). */
export function newAccessToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const isAccessToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{32}$/.test(t);

/** Primer nombre del cliente: la página pública no muestra el nombre completo. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
