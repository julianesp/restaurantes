/**
 * Nequi directo: el restaurante escribe su número de Nequi y el cliente le transfiere desde su app.
 * No pasa por ninguna pasarela: el restaurante revisa el comprobante que le llega por WhatsApp.
 * (Nequi con verificación automática va dentro del checkout de ePayco del restaurante.)
 */

/** Celular colombiano de 10 dígitos que empieza por 3 (acepta +57, espacios y guiones), o null. */
export function normalizeNequi(value: string): string | null {
  let digits = value.replace(/[\s().-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith("57")) digits = digits.slice(2);
  return /^3\d{9}$/.test(digits) ? digits : null;
}

/** 3001234567 → "300 123 4567" */
export const formatNequi = (n: string) => `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;

const NEQUI_ANDROID_PACKAGE = "com.nequi.MobileApp";
const NEQUI_PLAY_STORE = `https://play.google.com/store/apps/details?id=${NEQUI_ANDROID_PACKAGE}`;
const NEQUI_APP_STORE = "https://apps.apple.com/co/app/nequi-colombia/id1075378688";
const NEQUI_WEB = "https://www.nequi.com.co";

/**
 * Enlace para abrir la app Nequi desde el navegador del cliente:
 * - Android: intent que lanza la app instalada; si no está, Chrome abre la Play Store.
 * - iPhone/iPad: la ficha de la App Store (muestra "Abrir" si ya la tiene); Nequi no publica un esquema propio.
 * - Computador: la web de Nequi.
 */
export function nequiAppUrl(userAgent: string): string {
  if (/android/i.test(userAgent)) {
    return (
      `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;` +
      `package=${NEQUI_ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(NEQUI_PLAY_STORE)};end`
    );
  }
  if (/iphone|ipad|ipod/i.test(userAgent)) return NEQUI_APP_STORE;
  return NEQUI_WEB;
}
