"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { Check, Copy, Download, ExternalLink, Image as ImageIcon, Printer, QrCode, Share2 } from "lucide-react";
import { useBranding } from "@/context/TenantContext";

type Target = "home" | "menu";

const TARGETS: Record<Target, { label: string; path: string; cta: string }> = {
  home: { label: "Página principal", path: "", cta: "Escanea y visítanos" },
  menu: { label: "Menú", path: "/menu", cta: "Escanea y mira nuestro menú" },
};

// Tamaños de la imagen para redes (vertical 4:5, la que mejor se ve en Instagram y Facebook)
const CARD_W = 1080;
const CARD_H = 1350;
const QR_PX = 640;

/** Color de marca del restaurante (variable CSS --primary-600, "R G B") para dibujar en el canvas. */
function brandColor(): string {
  const raw = getComputedStyle(document.body).getPropertyValue("--primary-600").trim();
  const parts = raw.split(/[\s,]+/).map(Number);
  return parts.length === 3 && parts.every((n) => Number.isFinite(n)) ? `rgb(${parts.join(",")})` : "#AD5C0B";
}

/** Reduce la letra hasta que el texto quepa en `maxWidth` (nombres largos de restaurante). */
function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, start: number, maxWidth: number) {
  let size = start;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  } while (size > 28);
  return size;
}

function download(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas vacío"))), "image/png"));

// QR del sitio del restaurante para redes sociales, el local, volantes o la carta impresa.
// Lleva la URL completa (https://…): la cámara del celular la abre sin copiar ni pegar nada.
export default function CodigoQrPage() {
  const branding = useBranding();
  const [target, setTarget] = useState<Target>("home");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const qrCanvas = useRef<HTMLCanvasElement>(null);
  const qrSvg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    // El panel siempre se abre en el dominio del restaurante (subdominio o dominio propio)
    setOrigin(window.location.origin);
    try {
      const probe = new File([new Blob()], "qr.png", { type: "image/png" });
      setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  const url = origin ? `${origin}${TARGETS[target].path}` : "";
  const shownUrl = url.replace(/^https?:\/\//, "");
  const fileBase = `qr-${branding.slug || "restaurante"}${target === "menu" ? "-menu" : ""}`;

  /** Imagen para redes: nombre del restaurante en su color, el QR y la dirección. */
  async function drawCard(): Promise<HTMLCanvasElement> {
    await document.fonts.ready;
    const family = getComputedStyle(document.body).getPropertyValue("--font-display").trim() || "system-ui, sans-serif";
    const bodyFamily = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const color = brandColor();

    const canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Fondo y banda superior con el color del restaurante
    ctx.fillStyle = "#FAFAF9";
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, CARD_W, 330);

    ctx.fillStyle = "#FFFFFF";
    fitFont(ctx, branding.name, family, 700, 88, CARD_W - 140);
    ctx.fillText(branding.name, CARD_W / 2, 150);
    ctx.font = `500 40px ${bodyFamily}`;
    ctx.globalAlpha = 0.92;
    ctx.fillText(TARGETS[target].cta, CARD_W / 2, 242);
    ctx.globalAlpha = 1;

    // Tarjeta blanca con el QR, montada sobre la banda
    const box = QR_PX + 80;
    const bx = (CARD_W - box) / 2;
    const by = 280;
    ctx.shadowColor = "rgba(28, 25, 23, 0.14)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.roundRect(bx, by, box, box, 36);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.drawImage(qrCanvas.current!, bx + 40, by + 40, QR_PX, QR_PX);

    // Dirección y ayuda
    ctx.fillStyle = "#1C1917";
    fitFont(ctx, shownUrl, bodyFamily, 700, 46, CARD_W - 140);
    ctx.fillText(shownUrl, CARD_W / 2, by + box + 90);
    ctx.fillStyle = "#57534E";
    ctx.font = `400 32px ${bodyFamily}`;
    ctx.fillText("Abre la cámara de tu celular y apunta al código", CARD_W / 2, by + box + 150);

    ctx.fillStyle = "#A8A29E";
    ctx.font = `400 26px ${bodyFamily}`;
    ctx.fillText("Hecho con Brasaya", CARD_W / 2, CARD_H - 50);
    return canvas;
  }

  async function run(action: () => Promise<void>) {
    if (busy || !url) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  const downloadCard = () => run(async () => download((await drawCard()).toDataURL("image/png"), `${fileBase}-redes.png`));

  const downloadPng = () =>
    run(async () => {
      // Solo el código, con margen blanco, en alta resolución
      const out = document.createElement("canvas");
      out.width = out.height = 1200;
      const ctx = out.getContext("2d")!;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, 1200, 1200);
      ctx.drawImage(qrCanvas.current!, 80, 80, 1040, 1040);
      download(out.toDataURL("image/png"), `${fileBase}.png`);
    });

  const downloadSvg = () =>
    run(async () => {
      const svg = qrSvg.current!.cloneNode(true) as SVGSVGElement;
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svg.setAttribute("width", "1024");
      svg.setAttribute("height", "1024");
      const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
      const href = URL.createObjectURL(blob);
      download(href, `${fileBase}.svg`);
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    });

  const printPoster = () =>
    run(async () => {
      const src = (await drawCard()).toDataURL("image/png");
      const win = window.open("", "_blank");
      if (!win) return;
      win.document.write(
        `<!doctype html><html><head><meta charset="utf-8"><title>QR ${escapeHtml(branding.name)}</title>` +
          `<style>@page{margin:12mm}html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center}` +
          `img{max-width:100%;max-height:100vh}</style></head><body><img src="${src}" alt=""></body></html>`
      );
      win.document.close();
      const img = win.document.querySelector("img");
      const go = () => {
        win.focus();
        win.print();
      };
      if (img && !img.complete) img.onload = go;
      else go();
    });

  const share = () =>
    run(async () => {
      const file = new File([await toBlob(await drawCard())], `${fileBase}-redes.png`, { type: "image/png" });
      try {
        await navigator.share({ files: [file], title: branding.name, text: `${TARGETS[target].cta}: ${url}` });
      } catch {
        // El usuario cerró el menú de compartir
      }
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin permiso de portapapeles */
    }
  };

  const btn =
    "btn-press inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-50";
  const secondary = `${btn} border border-gray-200 bg-white text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="mb-1 text-2xl font-bold text-gray-900 dark:text-white">Código QR de tu restaurante</h1>
      <p className="mb-6 text-sm text-gray-600 dark:text-gray-300">
        Publícalo en tus redes, pégalo en la entrada, en la caja o en tus volantes. Quien lo escanee con la cámara del celular
        llega directo a tu sitio, sin escribir ni copiar el enlace.
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Vista previa */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="mx-auto mb-4 inline-flex rounded-2xl bg-white p-4 shadow-[0_8px_30px_rgba(28,25,23,0.10)] ring-1 ring-gray-100">
            {url ? (
              <QRCodeSVG ref={qrSvg} value={url} size={232} level="M" marginSize={2} bgColor="#FFFFFF" fgColor="#1C1917" title={`Código QR de ${branding.name}`} />
            ) : (
              <div className="h-[232px] w-[232px] animate-pulse rounded-lg bg-gray-100" />
            )}
          </div>
          <p className="font-semibold text-gray-900 dark:text-white">{branding.name}</p>
          <p className="break-all text-sm text-gray-500 dark:text-gray-400">{shownUrl || " "}</p>
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary-700 hover:underline dark:text-primary-400">
              Probar el enlace <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {/* Copia en alta resolución para dibujar las imágenes (no se muestra) */}
          {url && <QRCodeCanvas ref={qrCanvas} value={url} size={QR_PX} level="M" marginSize={0} bgColor="#FFFFFF" fgColor="#1C1917" className="hidden" />}
        </section>

        {/* Opciones y descargas */}
        <section className="space-y-6">
          <div>
            <h2 className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">¿A dónde lleva el código?</h2>
            <div role="radiogroup" aria-label="Destino del código QR" className="grid grid-cols-2 gap-2">
              {(Object.keys(TARGETS) as Target[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={target === t}
                  onClick={() => setTarget(t)}
                  className={`rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                    target === t
                      ? "border-primary-600 bg-primary-50 text-primary-900 ring-1 ring-primary-600 dark:bg-primary-950/40 dark:text-primary-100"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                  }`}
                >
                  <span className="block font-semibold">{TARGETS[t].label}</span>
                  <span className="block text-xs opacity-75">{t === "home" ? "Tu portada con todo" : "Directo a la carta"}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">Descargar</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={downloadCard} disabled={busy || !url} className={`${btn} bg-primary-600 text-white hover:bg-primary-700 sm:col-span-2`}>
                <ImageIcon className="h-4 w-4" /> Imagen para redes sociales
              </button>
              <button type="button" onClick={downloadPng} disabled={busy || !url} className={secondary}>
                <Download className="h-4 w-4" /> Solo el QR (PNG)
              </button>
              <button type="button" onClick={downloadSvg} disabled={busy || !url} className={secondary}>
                <QrCode className="h-4 w-4" /> Para imprenta (SVG)
              </button>
              <button type="button" onClick={printPoster} disabled={busy || !url} className={secondary}>
                <Printer className="h-4 w-4" /> Imprimir cartel
              </button>
              <button type="button" onClick={copy} disabled={!url} className={secondary}>
                {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                {copied ? "Enlace copiado" : "Copiar enlace"}
              </button>
              {canShare && (
                <button type="button" onClick={share} disabled={busy || !url} className={`${secondary} sm:col-span-2`}>
                  <Share2 className="h-4 w-4" /> Compartir (WhatsApp, Instagram…)
                </button>
              )}
            </div>
          </div>

          <ul className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-sm text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">
            <li><strong>Redes:</strong> la imagen para redes ya trae tu nombre, tu color y la dirección. Súbela como publicación o historia.</li>
            <li><strong>Local:</strong> imprime el cartel y ponlo en la entrada, la caja o las mesas. Para avisos grandes o volantes usa el SVG, que no se pixela.</li>
            <li><strong>Pedidos en la mesa:</strong> cada mesa tiene su propio QR en Mesas → Códigos QR.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
