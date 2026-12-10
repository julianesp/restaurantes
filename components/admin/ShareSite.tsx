"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Globe, MessageCircle, QrCode, Share2 } from "lucide-react";
import { useBranding } from "@/context/TenantContext";

/**
 * "Tu sitio web" en /admin: el enlace público del restaurante y botones para compartirlo
 * (WhatsApp, Facebook, copiar, el menú de compartir del celular y el código QR).
 * El enlace sale del host actual, así que sirve igual con <slug>.brasaya.com o un dominio propio.
 */
export default function ShareSite() {
  const branding = useBranding();
  const [origin, setOrigin] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
  }, []);

  const url = origin ? `${origin}/` : "";
  const shown = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const message = `Conoce ${branding.name}: mira nuestra carta y haz tu pedido aquí: ${url}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin permiso de portapapeles */
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: branding.name, text: `Conoce ${branding.name}: mira nuestra carta y haz tu pedido aquí`, url });
    } catch {
      /* cerró el menú de compartir */
    }
  };

  const open = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

  const btn =
    "inline-flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50";

  return (
    <section
      aria-labelledby="share-site-title"
      className="mb-6 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 shadow-lg"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="share-site-title" className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
            <Globe className="h-5 w-5 text-primary-600" /> Tu sitio web
          </h2>
          <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
            Compártelo con tus clientes para que vean tu carta y te hagan pedidos.
          </p>
        </div>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 truncate text-sm font-semibold text-primary-600 hover:underline dark:text-primary-400">
            {shown} <ExternalLink className="h-4 w-4 shrink-0" />
          </a>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {canShare && (
          <button type="button" onClick={share} disabled={!url} className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
            <Share2 className="h-4 w-4" /> Compartir
          </button>
        )}
        <button type="button" onClick={() => open(`https://wa.me/?text=${encodeURIComponent(message)}`)} disabled={!url} className={btn}>
          <MessageCircle className="h-4 w-4 text-[#25D366]" /> WhatsApp
        </button>
        <button type="button" onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`)} disabled={!url} className={btn}>
          <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 fill-[#1877F2]">
            <path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12Z" />
          </svg>
          Facebook
        </button>
        <button type="button" onClick={copy} disabled={!url} className={btn}>
          {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
          {copied ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <Link href="/admin/codigo-qr" className={btn}>
          <QrCode className="h-4 w-4" /> Código QR
        </Link>
      </div>
    </section>
  );
}
