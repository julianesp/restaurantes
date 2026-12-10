"use client";

import { useEffect } from "react";

/**
 * Al abrir una página del panel con un ancla (`/admin/configuracion#tagline`), lleva la vista a ese
 * elemento y resalta su contorno hasta que el usuario lo llene. Los "Agregar…" punteados de la
 * portada enlazan así al campo exacto que falta. Se monta cuando el formulario ya está pintado
 * (`ready`), porque se carga después de la página y el salto nativo del navegador no lo encuentra.
 *
 * El ancla puede ser el id de un input (se resalta el bloque que lo contiene: etiqueta + campo)
 * o de una sección entera.
 */
export default function HighlightTarget({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (!ready) return;
    let cleanup: (() => void) | undefined;
    let frame = 0;

    const highlight = (el: HTMLElement) => {
      cleanup?.();
      const isField = el.matches("input, textarea, select");
      const box = (isField ? el.closest<HTMLElement>("[data-field]") ?? el.parentElement : el) ?? el;

      // Reinicia la animación aunque la clase ya estuviera puesta
      box.classList.remove("field-highlight");
      void box.offsetWidth;
      box.classList.add("field-highlight");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      box.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      if (isField) (el as HTMLInputElement).focus({ preventScroll: true });

      // El resaltado sigue hasta que el usuario empieza a llenarlo (escribe o toca dentro)
      const off = () => {
        box.classList.remove("field-highlight");
        box.removeEventListener("input", off);
        box.removeEventListener("pointerdown", off);
      };
      box.addEventListener("input", off);
      box.addEventListener("pointerdown", off);
      cleanup = off;
    };

    // Al llegar con una navegación del cliente, el router puede actualizar la URL (y su #ancla)
    // un poco después de pintar la página: se reintenta durante ~3 s hasta encontrar el elemento.
    const run = () => {
      cancelAnimationFrame(frame);
      const started = performance.now();
      const tick = () => {
        const id = decodeURIComponent(window.location.hash.slice(1));
        const el = id ? document.getElementById(id) : null;
        if (el) return highlight(el);
        if (performance.now() - started < 3000) frame = requestAnimationFrame(tick);
      };
      tick();
    };

    run();
    window.addEventListener("hashchange", run);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", run);
      cleanup?.();
    };
  }, [ready]);

  return null;
}
