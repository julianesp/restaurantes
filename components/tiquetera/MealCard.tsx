import type { MealSlot } from "@/lib/tiquetera";

/** "28 dic" en hora de Colombia. */
const short = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "America/Bogota" }).replace(".", "");

/**
 * La tiquetera como tarjeta de casillas: una por comida comprada. Las comidas ya consumidas salen
 * marcadas con la fecha. Con `onTap` (panel) la siguiente casilla libre marca la comida de hoy y la
 * última marcada se puede desmarcar; sin `onTap` (cliente) es solo para ver.
 */
export default function MealCard({
  slots, onTap, disabled = false,
}: {
  slots: MealSlot[];
  onTap?: (slot: MealSlot, action: "marcar" | "desmarcar") => void;
  disabled?: boolean;
}) {
  const nextFree = slots.find((s) => !s.eaten)?.n ?? null;
  const lastEaten = [...slots].reverse().find((s) => s.eaten)?.n ?? null;

  return (
    <ol className="grid max-w-xl grid-cols-5 gap-1.5 sm:grid-cols-10" aria-label="Comidas de la tiquetera">
      {slots.map((s) => {
        const action = !onTap || disabled ? null : s.n === nextFree ? "marcar" : s.n === lastEaten ? "desmarcar" : null;
        const label = s.eaten
          ? `Comida ${s.n}: consumida${s.date ? ` el ${short(s.date)}` : ""}`
          : `Comida ${s.n}: disponible`;
        const body = (
          <>
            <span className="text-[10px] font-semibold leading-none opacity-70">{s.n}</span>
            <span className="text-lg leading-none" aria-hidden>{s.eaten ? "🍽️" : action === "marcar" ? "+" : ""}</span>
            <span className="h-3 text-[9px] font-medium leading-none">{s.eaten && s.date ? short(s.date) : ""}</span>
          </>
        );
        const look = s.eaten
          ? "border-primary-500 bg-primary-500 text-white"
          : action === "marcar"
            ? "border-dashed border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300"
            : "border-gray-200 bg-white text-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-500";
        const cls = `flex aspect-square w-full flex-col items-center justify-between rounded-xl border-2 py-1 ${look}`;
        return (
          <li key={s.n}>
            {action ? (
              <button
                type="button"
                onClick={() => onTap!(s, action)}
                aria-label={action === "marcar" ? `Marcar comida ${s.n} como consumida hoy` : `${label}. Tocar para desmarcar`}
                title={action === "marcar" ? "Marcar la comida de hoy" : "Desmarcar (si fue un error)"}
                className={`${cls} transition-transform hover:scale-105 ${action === "desmarcar" ? "ring-2 ring-offset-1 ring-primary-300 dark:ring-offset-gray-800" : ""}`}
              >
                {body}
              </button>
            ) : (
              <div className={cls} aria-label={label} title={label}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
