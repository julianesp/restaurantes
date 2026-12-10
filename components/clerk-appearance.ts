/**
 * Vive en components/ (no en lib/) porque Tailwind solo genera las clases de pages/, components/ y app/.
 * Estilos de las tarjetas de Clerk en /sign-in y /sign-up (mismo aspecto en las dos).
 * El botón de Google es una tarjeta alta: logo arriba y texto abajo, fácil de tocar en el celular
 * (por defecto Clerk lo dibuja como una fila de ~30 px). El último <span> del botón es el contenedor
 * flex de Clerk con el ícono y el texto; el primero es la etiqueta "Último uso".
 */
export const clerkAppearance = {
  elements: {
    rootBox: "mx-auto",
    card: "shadow-2xl",
    formButtonPrimary: "bg-primary-600 hover:bg-primary-700 text-sm normal-case",
    socialButtonsBlockButton:
      "min-h-[104px] rounded-2xl border-2 bg-white border-gray-300 text-gray-900 hover:bg-gray-50 hover:border-primary-400 " +
      "[&>span:last-child]:flex-col [&>span:last-child]:gap-2.5",
    socialButtonsProviderIcon: "w-8 h-8",
    socialButtonsBlockButtonText: "font-semibold text-base",
    formFieldInput: "bg-white border-gray-300",
    footerActionLink: "text-primary-500 hover:text-primary-600",
  },
};
