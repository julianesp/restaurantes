"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Cookie de sesión: la animación sale solo en la primera página que se abre. */
export const LOGO_INTRO_COOKIE = "logo-intro";

/** Páginas de trabajo (panel, mesero, cocina, entrar…) y enlaces que abre el restaurante: sin animación. */
const SKIP = /^\/(admin|panel|mesero|cocina|sign-in|sign-up|registro|pedido|hoy\/pedido|payment|invoice)(\/|$)/;

/**
 * Entrada del sitio: el logo aparece con un brillo de brasa, el nombre sube y una línea se enciende;
 * luego todo se desvanece (~1,5 s). Es solo CSS (`.logo-intro` en app/globals.css), sin scripts en
 * el layout. El servidor no la pinta si ya existe la cookie de sesión.
 */
export default function LogoIntro({ logoUrl, name }: { logoUrl: string | null; name: string }) {
  const pathname = usePathname();

  useEffect(() => {
    try {
      document.cookie = `${LOGO_INTRO_COOKIE}=1; path=/; SameSite=Lax`;
    } catch {
      // Sin cookies: se verá de nuevo en la próxima carga completa
    }
  }, []);

  if (SKIP.test(pathname)) return null;

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className="logo-intro" aria-hidden>
      <div className="logo-intro__stage">
        <span className="logo-intro__glow" />
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="logo-intro__mark" />
        ) : (
          <span className="logo-intro__mark logo-intro__mark--initials">{initials}</span>
        )}
      </div>
      <p className="logo-intro__name">{name}</p>
      <span className="logo-intro__line" />
    </div>
  );
}
