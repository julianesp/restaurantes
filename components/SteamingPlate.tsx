/**
 * Etiqueta "Recién hecho" con un plato humeante animado en CSS (ver `.steam-*` en app/globals.css).
 * Va en la esquina superior derecha de las comidas recién preparadas: platos del día y almuerzo del día.
 * Colócala dentro de un contenedor `relative`; `className` ajusta la posición.
 */
export default function SteamingPlate({ className = "absolute right-2 top-2 z-10", label = "Recién hecho" }: { className?: string; label?: string }) {
  return (
    <span className={`steam-badge ${className}`}>
      <span className="steam-plate" aria-hidden>
        <span className="steam-plate__wisp" />
        <span className="steam-plate__wisp" />
        <span className="steam-plate__wisp" />
        <span className="steam-plate__food" />
        <span className="steam-plate__dish" />
      </span>
      {label}
    </span>
  );
}
