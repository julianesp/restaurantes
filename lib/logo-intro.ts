/**
 * Cookie de sesión de la entrada con el logo (components/LogoIntro.tsx). Vive aquí y no en el
 * componente: lo que exporta un archivo "use client" llega al layout (servidor) como referencia
 * de cliente, no como el texto, y la comprobación de la cookie nunca coincidía.
 */
export const LOGO_INTRO_COOKIE = "logo-intro";
