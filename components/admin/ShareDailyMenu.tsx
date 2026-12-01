"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Check, Copy, ExternalLink, Image as ImageIcon, MessageCircle, Share2 } from "lucide-react";
import { useBranding } from "@/context/TenantContext";
import { cop, dailyMenuShareText, type DailyMeal } from "@/lib/daily-meal";

interface Special {
  name: string;
  price: string | null;
  available?: boolean;
}

const todayLabel = () =>
  new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" });

/** Parte un texto en renglones que quepan en `max` píxeles. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) {
      out.push(line);
      line = word;
    } else line = test;
  }
  if (line) out.push(line);
  return out;
}

// "Compartir el menú de hoy": texto listo para WhatsApp, imagen con QR y el enlace /hoy, para
// responder rápido a quien escribe preguntando qué hay o para publicarlo en estados y redes.
export default function ShareDailyMenu({ meals, specials }: { meals: DailyMeal[]; specials: Special[] }) {
  const branding = useBranding();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
  }, []);

  const published = meals.filter((m) => m.available);
  const todays = specials.filter((s) => s.available !== false);
  const url = origin ? `${origin}/hoy` : "";
  const nothing = published.length === 0 && todays.length === 0;
  const text = () =>
    dailyMenuShareText({ restaurant: branding.name, dateLabel: todayLabel(), meals: published, specials: todays, url });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin permiso de portapapeles */
    }
  };

  // Sin número: WhatsApp pregunta a qué chat enviarlo
  const sendWhatsApp = () => window.open(`https://wa.me/?text=${encodeURIComponent(text())}`, "_blank", "noopener,noreferrer");

  const share = async () => {
    try {
      await navigator.share({ title: `Menú de hoy – ${branding.name}`, text: text() });
    } catch {
      /* cerró el menú de compartir */
    }
  };

  /** Imagen vertical: nombre, fecha, lo de hoy y un QR que lleva a /hoy. */
  const downloadImage = async () => {
    await document.fonts.ready;
    const family = getComputedStyle(document.body).getPropertyValue("--font-display").trim() || "system-ui, sans-serif";
    const body = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const raw = getComputedStyle(document.body).getPropertyValue("--primary-600").trim().split(/[\s,]+/).map(Number);
    const brand = raw.length === 3 && raw.every(Number.isFinite) ? `rgb(${raw.join(",")})` : "#AD5C0B";
    const W = 1080;
    const pad = 90;
    const max = W - pad * 2;

    // Primero se miden los renglones para saber el alto
    const measure = document.createElement("canvas").getContext("2d")!;
    type Row = { text: string; font: string; color: string; gap: number };
    const rows: Row[] = [];
    const add = (t: string, font: string, color: string, gap: number) => {
      measure.font = font;
      wrap(measure, t, max).forEach((l, i) => rows.push({ text: l, font, color, gap: i === 0 ? gap : 6 }));
    };
    for (const m of published) {
      add(`${m.name} · ${cop(m.price)}`, `700 48px ${family}`, "#1C1917", 40);
      for (const s of m.sections) {
        const label = s.mode === "one" ? `${s.title} (elige una)` : s.mode === "optional" ? `${s.title} (opcional)` : s.title;
        add(`${label}: ${s.options.map((o) => (o.extra ? `${o.name} +${cop(o.extra)}` : o.name)).join(", ")}`, `400 34px ${body}`, "#44403C", 16);
      }
    }
    if (todays.length) {
      add(published.length ? "También hoy" : "Platos del día", `700 44px ${family}`, "#1C1917", 44);
      for (const s of todays) add(`${s.name}${s.price ? ` · ${s.price}` : ""}`, `400 34px ${body}`, "#44403C", 14);
    }
    const lineH = (font: string) => Number(/(\d+)px/.exec(font)![1]) * 1.25;
    const listH = rows.reduce((h, r) => h + r.gap + lineH(r.font), 0);
    const H = Math.max(1350, 330 + listH + 420);

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#FAFAF9";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = brand;
    ctx.fillRect(0, 0, W, 280);
    ctx.fillStyle = "#FFFFFF";
    ctx.textBaseline = "alphabetic";
    ctx.font = `700 76px ${family}`;
    ctx.fillText("Menú de hoy", pad, 140);
    ctx.font = `500 36px ${body}`;
    ctx.globalAlpha = 0.92;
    ctx.fillText(`${branding.name} · ${todayLabel()}`, pad, 210, max);
    ctx.globalAlpha = 1;

    let y = 300;
    for (const r of rows) {
      y += r.gap + lineH(r.font) * 0.8;
      ctx.font = r.font;
      ctx.fillStyle = r.color;
      ctx.fillText(r.text, pad, y);
      y += lineH(r.font) * 0.2;
    }

    // QR a /hoy
    const qy = H - 360;
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#E7E5E4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pad, qy, 280, 280, 24);
    ctx.fill();
    ctx.stroke();
    ctx.drawImage(qr.current!, pad + 20, qy + 20, 240, 240);
    ctx.fillStyle = "#1C1917";
    ctx.font = `700 40px ${family}`;
    ctx.fillText("Arma tu plato", pad + 320, qy + 100);
    ctx.fillStyle = "#57534E";
    ctx.font = `400 30px ${body}`;
    wrap(ctx, "Escanea el código para ver las fotos y pedir", W - pad * 2 - 320).forEach((l, i) => ctx.fillText(l, pad + 320, qy + 150 + i * 40));
    ctx.font = `600 28px ${body}`;
    ctx.fillStyle = brand;
    ctx.fillText(url.replace(/^https?:\/\//, ""), pad + 320, qy + 250, W - pad * 2 - 320);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `menu-de-hoy-${branding.slug || "restaurante"}.png`;
    a.click();
  };

  const btn = "btn-press inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
  const secondary = `${btn} border border-gray-200 bg-white text-gray-800 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600`;

  return (
    <section className="mb-8 rounded-2xl border border-primary-200 bg-primary-50/60 p-5 dark:border-primary-900/50 dark:bg-primary-950/20 sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">Compartir el menú de hoy</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Mándalo a quien te escriba para reservar o pedir domicilio, o súbelo a tus estados. El enlace{" "}
          <strong className="break-all">{url.replace(/^https?:\/\//, "") || "/hoy"}</strong> siempre muestra lo que tengas publicado hoy.
        </p>
      </div>
      {nothing ? (
        <p className="text-sm text-gray-600 dark:text-gray-300">Publica un almuerzo para armar o un plato del día para poder compartirlo.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sendWhatsApp} disabled={!url} className={`${btn} bg-[#25D366] text-white hover:bg-[#1ebe5b]`}>
            <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
          </button>
          <button type="button" onClick={copy} disabled={!url} className={secondary}>
            {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
            {copied ? "Texto copiado" : "Copiar texto"}
          </button>
          <button type="button" onClick={downloadImage} disabled={!url} className={secondary}>
            <ImageIcon className="h-4 w-4" /> Descargar imagen
          </button>
          {canShare && (
            <button type="button" onClick={share} disabled={!url} className={secondary}>
              <Share2 className="h-4 w-4" /> Compartir
            </button>
          )}
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className={secondary}>
              <ExternalLink className="h-4 w-4" /> Ver la página
            </a>
          )}
        </div>
      )}
      {url && <QRCodeCanvas ref={qr} value={url} size={480} level="M" marginSize={0} fgColor="#1C1917" bgColor="#FFFFFF" className="hidden" />}
    </section>
  );
}
