import type { Metadata } from "next";

// Vista previa al compartir brasaya.com (WhatsApp, Facebook, X, Telegram…).
// WhatsApp corta pronto el título y la descripción, así que el beneficio va en las primeras palabras.
// La imagen (1200×630, menos de 300 KB para que WhatsApp la muestre grande) sale de
// scripts/og-image/generar.py. Si se cambia, súbele el ?v= para que las apps no usen la vieja en caché.
// URLs absolutas: los rastreadores de vista previa no resuelven rutas relativas.
export const PLATFORM_URL = "https://brasaya.com";
export const PLATFORM_SHARE_TITLE = "Brasaya: sistema para restaurantes";
export const PLATFORM_SHARE_DESCRIPTION =
  "Menú digital, pedidos por QR, domicilios por WhatsApp y cocina conectada. Prueba gratis 14 días, sin tarjeta.";
const PLATFORM_SHARE_IMAGE = {
  url: `${PLATFORM_URL}/og/brasaya-compartir.jpg?v=1`,
  width: 1200,
  height: 630,
  alt: "Brasaya, sistema para restaurantes: menú digital, pedidos por QR, domicilios y cocina conectada",
  type: "image/jpeg",
};

export const platformShareMetadata: Pick<Metadata, "metadataBase" | "openGraph" | "twitter"> = {
  metadataBase: new URL(PLATFORM_URL),
  openGraph: {
    type: "website",
    url: PLATFORM_URL,
    siteName: "Brasaya",
    locale: "es_CO",
    title: PLATFORM_SHARE_TITLE,
    description: PLATFORM_SHARE_DESCRIPTION,
    images: [PLATFORM_SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: PLATFORM_SHARE_TITLE,
    description: PLATFORM_SHARE_DESCRIPTION,
    images: [PLATFORM_SHARE_IMAGE.url],
  },
};
