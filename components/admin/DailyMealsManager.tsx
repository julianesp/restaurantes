"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ChevronDown, ChevronUp, Eye, EyeOff, Loader2, Pencil, Plus, Trash2, UtensilsCrossed, X } from "lucide-react";
import ImageUploader from "@/components/admin/ImageUploader";
import { uploadImage, UploadError } from "@/lib/image-upload";
import {
  corrientazoTemplate, cop, shortId, SECTION_MODES,
  type DailyMeal, type MealOption, type MealSection, type SectionMode,
} from "@/lib/daily-meal";

interface Draft {
  id: string | null;
  name: string;
  description: string;
  price: string;
  image: string;
  sections: MealSection[];
}

const emptyDraft = (): Draft => ({ id: null, name: "Almuerzo del día", description: "", price: "", image: "", sections: corrientazoTemplate() });

const input =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white";

/** Foto pequeña de una opción: toca para subir o cambiar. */
function OptionPhoto({ value, onChange, label }: { value: string | null; onChange: (url: string | null) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await uploadImage(file));
    } catch (e) {
      setError(e instanceof UploadError ? e.message : "No se pudo subir la foto.");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => ref.current?.click()}
        title={error || (value ? "Cambiar foto" : "Agregar foto")}
        aria-label={`${value ? "Cambiar" : "Agregar"} foto de ${label}`}
        className={`relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border ${error ? "border-red-400" : "border-dashed border-gray-300 dark:border-gray-600"} bg-gray-50 text-gray-400 hover:border-primary-400 dark:bg-gray-800`}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-full w-full object-cover" />
        ) : (
          <Camera className="h-5 w-5" />
        )}
      </button>
      {value && !busy && (
        <button type="button" onClick={() => onChange(null)} className="mt-0.5 block w-14 text-center text-[11px] text-gray-500 hover:text-red-600">
          Quitar
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/** Guía paso a paso para el restaurante (abierta mientras no tenga almuerzo). */
function Guide({ open }: { open: boolean }) {
  const steps: Array<[string, React.ReactNode]> = [
    ["Crea el almuerzo", <>Toca <strong>Crear almuerzo</strong>. Arranca con la plantilla de corrientazo: cambia los nombres, borra lo que no tengas y escribe el precio base.</>],
    ["Dile cómo se escoge cada sección", <>
      <strong>Incluido</strong>: viene en el plato y no se elige (la bandeja: arroz, principio, ensalada).{" "}
      <strong>Elige una</strong>: obligatorio, por ejemplo la proteína.{" "}
      <strong>Opcional</strong>: una o ninguna, como la sopa.{" "}
      <strong>Varias</strong>: adicionales o porciones extra, cada una con su recargo.
    </>],
    ["Sube una foto de cada opción", <>Toca el cuadro con la cámara al lado de cada opción y toma la foto. Con luz natural y desde arriba se ven mejor. Las fotos son lo que hace que el cliente se antoje.</>],
    ["Guarda y revisa", <>Toca <strong>Guardar y publicar</strong> y luego <strong>Ver la página</strong> (arriba, en Compartir) para verlo como lo ve tu cliente.</>],
    ["Compártelo", <>Cuando alguien te escriba para reservar o pedir domicilio, toca <strong>Enviar por WhatsApp</strong> y elige su chat. También puedes <strong>Descargar imagen</strong> para tus estados: trae un QR que abre el menú.</>],
    ["Recibe el pedido armado", <>Te llega por WhatsApp con lo que eligió, el total y un enlace <strong>&quot;Mi plato con fotos&quot;</strong>: ábrelo para ver exactamente qué servir. El total se calcula con tus precios.</>],
    ["Cada día", <>Edita las opciones cuando cambie el menú, u oculta el almuerzo (ícono del ojo) cuando se acabe.</>],
  ];
  return (
    <details open={open} className="group mb-5 rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-900/60">
      <summary className="cursor-pointer select-none text-sm font-semibold text-gray-800 marker:text-primary-600 dark:text-gray-100">
        Cómo funciona: guía en 7 pasos
      </summary>
      <ol className="mt-3 space-y-3">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">{i + 1}</span>
            <p className="text-sm text-gray-700 dark:text-gray-300"><strong className="text-gray-900 dark:text-white">{title}.</strong> {body}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

// Almuerzos armados del día (lib/daily-meal.ts): el restaurante define secciones con fotos y el
// cliente arma su plato en /hoy.
export default function DailyMealsManager({ onChange }: { onChange?: (meals: DailyMeal[]) => void }) {
  const [meals, setMeals] = useState<DailyMeal[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const res = await fetch("/api/daily-meals?all=1", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as DailyMeal[];
      setMeals(data);
      onChange?.(data);
    }
    setLoaded(true);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSection = (i: number, patch: Partial<MealSection>) =>
    setDraft((d) => d && { ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setOption = (i: number, k: number, patch: Partial<MealOption>) =>
    setSection(i, { options: draft!.sections[i].options.map((o, j) => (j === k ? { ...o, ...patch } : o)) });
  const moveSection = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      if (!d) return d;
      const s = [...d.sections];
      const j = i + dir;
      if (j < 0 || j >= s.length) return d;
      [s[i], s[j]] = [s[j], s[i]];
      return { ...d, sections: s };
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError("");
    const res = await fetch("/api/daily-meals", {
      method: draft.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...draft, image: draft.image || null }),
    });
    setSaving(false);
    if (!res.ok) {
      setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar.");
      return;
    }
    setDraft(null);
    await load();
  };

  const toggle = async (m: DailyMeal) => {
    await fetch("/api/daily-meals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, available: !m.available }) });
    await load();
  };

  const remove = async (m: DailyMeal) => {
    if (!confirm(`¿Eliminar "${m.name}"? Esto no se puede deshacer.`)) return;
    await fetch(`/api/daily-meals?id=${encodeURIComponent(m.id)}`, { method: "DELETE" });
    await load();
  };

  return (
    <section className="mb-10 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Almuerzo para armar</h2>
          <p className="max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Tus clientes eligen la sopa, la proteína y los adicionales viendo las fotos, y te llega el pedido armado por WhatsApp.
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={() => { setDraft(emptyDraft()); setError(""); }}
            className="btn-press inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
          >
            <Plus className="h-4 w-4" /> Crear almuerzo
          </button>
        )}
      </div>

      {!draft && <Guide open={loaded && meals.length === 0} />}

      {/* Lista */}
      {!draft && (
        meals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
            Aún no tienes un almuerzo para armar. Créalo con la plantilla de corrientazo y cámbiale lo que necesites.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {meals.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-950/40">
                  {m.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <UtensilsCrossed className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-900 dark:text-white">
                    {m.name} <span className="font-normal tabular-nums text-gray-500">· {cop(m.price)}</span>
                  </p>
                  <p className="truncate text-xs text-gray-500 dark:text-gray-400">{m.sections.map((s) => s.title).join(" · ")}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${m.available ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"}`}>
                  {m.available ? "Publicado" : "Oculto"}
                </span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => toggle(m)} title={m.available ? "Ocultar" : "Publicar"} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700">
                    {m.available ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDraft({ id: m.id, name: m.name, description: m.description ?? "", price: String(m.price), image: m.image ?? "", sections: m.sections }); setError(""); }}
                    title="Editar"
                    className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => remove(m)} title="Eliminar" className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      {/* Formulario */}
      {draft && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Nombre</span>
              <input className={input} value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Almuerzo del día" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Precio base</span>
              <input className={input} value={draft.price} inputMode="numeric" onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder="15000" />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Descripción (opcional)</span>
            <input className={input} value={draft.description} maxLength={300} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Sopa, bandeja y jugo. De 11:30 a. m. a 3:00 p. m." />
          </label>
          <div>
            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Foto principal (opcional)</span>
            <ImageUploader value={draft.image} onChange={(url) => setDraft({ ...draft, image: url })} />
          </div>

          <div className="space-y-4">
            {draft.sections.map((s, i) => (
              <fieldset key={s.id} className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <input
                    className={`${input} min-w-0 flex-1 font-semibold`}
                    value={s.title}
                    maxLength={60}
                    aria-label="Nombre de la sección"
                    onChange={(e) => setSection(i, { title: e.target.value })}
                    placeholder="Proteína"
                  />
                  <select
                    className={`${input} w-auto`}
                    value={s.mode}
                    aria-label="Cómo se elige"
                    onChange={(e) => setSection(i, { mode: e.target.value as SectionMode })}
                  >
                    {(Object.keys(SECTION_MODES) as SectionMode[]).map((m) => <option key={m} value={m}>{SECTION_MODES[m]}</option>)}
                  </select>
                  <div className="flex">
                    <button type="button" onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label="Subir sección" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-700"><ChevronUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => moveSection(i, 1)} disabled={i === draft.sections.length - 1} aria-label="Bajar sección" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-700"><ChevronDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, j) => j !== i) })} aria-label="Quitar sección" className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>

                <ul className="space-y-2">
                  {s.options.map((o, k) => (
                    <li key={o.id} className="flex items-start gap-3">
                      <OptionPhoto value={o.image} label={o.name || "la opción"} onChange={(url) => setOption(i, k, { image: url })} />
                      <input className={`${input} min-w-0 flex-1`} value={o.name} maxLength={80} aria-label="Nombre de la opción" onChange={(e) => setOption(i, k, { name: e.target.value })} placeholder="Pollo apanado" />
                      {s.mode !== "included" && (
                        <label className="flex w-28 shrink-0 items-center gap-1 text-sm text-gray-500">
                          <span aria-hidden>+$</span>
                          <input
                            className={input}
                            inputMode="numeric"
                            aria-label="Recargo"
                            value={o.extra ? String(o.extra) : ""}
                            onChange={(e) => setOption(i, k, { extra: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                            placeholder="0"
                          />
                        </label>
                      )}
                      <button type="button" onClick={() => setSection(i, { options: s.options.filter((_, j) => j !== k) })} aria-label="Quitar opción" className="mt-1 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-700">
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setSection(i, { options: [...s.options, { id: shortId(), name: "", image: null, extra: 0 }] })}
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary-700 hover:underline dark:text-primary-400"
                >
                  <Plus className="h-4 w-4" /> Agregar opción
                </button>
              </fieldset>
            ))}
            <button
              type="button"
              onClick={() => setDraft({ ...draft, sections: [...draft.sections, { id: shortId(), title: "", mode: "one", options: [{ id: shortId(), name: "", image: null, extra: 0 }] }] })}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:border-primary-400 dark:border-gray-600 dark:text-gray-200"
            >
              <Plus className="h-4 w-4" /> Agregar sección
            </button>
          </div>

          {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} disabled={saving} className="btn-press inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} {draft.id ? "Guardar cambios" : "Guardar y publicar"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="rounded-lg px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700">
              Cancelar
            </button>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Las opciones sin nombre y las secciones vacías no se guardan. &quot;Incluido&quot; se muestra con su foto pero el cliente no lo elige.
          </p>
        </div>
      )}
    </section>
  );
}
