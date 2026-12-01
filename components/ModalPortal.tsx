"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Monta un modal directamente en <body>. Dentro de una sección (AOS, transform, z-index propio) el
 * z-50 del modal queda atrapado en la capa de esa sección, y la barra de navegación y el botón
 * flotante "Pedir Ahora" (z-40) se ven por encima del fondo oscuro. Usarlo en todo modal público.
 */
export default function ModalPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}
