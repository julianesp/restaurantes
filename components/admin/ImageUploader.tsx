"use client";

import { useRef, useState } from "react";
import { Camera, Link as LinkIcon, X, Loader2 } from "lucide-react";
import { uploadImage } from "@/lib/image-upload";

interface ImageUploaderProps {
  value: string;
  onChange: (url: string) => void;
  /** false: no abre la cámara directo (deja elegir una captura de la galería, p. ej. un QR). */
  camera?: boolean;
  /** "contain": la vista previa muestra la imagen completa, sin recortar (p. ej. un QR). */
  fit?: "cover" | "contain";
  /** Modo compacto: solo un botón con este texto (sin pestañas ni textos de ayuda) y la vista previa. */
  buttonLabel?: string;
}

export default function ImageUploader({ value, onChange, camera = true, fit = "cover", buttonLabel }: ImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"upload" | "url">("upload");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError("");
    setUploading(true);
    try {
      // Se reduce en el navegador antes de subir (lib/image-upload.ts)
      onChange(await uploadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la imagen");
    } finally {
      setUploading(false);
      // Permite volver a elegir el mismo archivo tras un error
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      capture={camera ? "environment" : undefined}
      className="hidden"
      onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
    />
  );

  const preview = value && (
    <div className="relative">
      <img
        src={value}
        alt="preview"
        className={`w-full rounded-xl border ${fit === "contain" ? "h-56 object-contain bg-white" : "h-36 object-cover"} border-gray-200 dark:border-gray-600`}
      />
      <button
        type="button"
        onClick={() => onChange("")}
        aria-label="Quitar imagen"
        className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white rounded-full p-1 shadow"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  if (buttonLabel) {
    return (
      <div className="space-y-2">
        {fileInput}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:border-primary-400 disabled:opacity-60 dark:border-gray-600 dark:text-gray-200"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {uploading ? "Subiendo…" : buttonLabel}
        </button>
        {error && <p className="text-xs text-red-500">{error}</p>}
        {preview}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 dark:bg-gray-700 rounded-lg p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab("upload")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
            tab === "upload"
              ? "bg-white dark:bg-gray-600 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          Subir foto
        </button>
        <button
          type="button"
          onClick={() => setTab("url")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
            tab === "url"
              ? "bg-white dark:bg-gray-600 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          <LinkIcon className="w-3.5 h-3.5" />
          URL
        </button>
      </div>

      {tab === "upload" && (
        <div
          onClick={() => inputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-6 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/10 transition-all"
        >
          {fileInput}
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="w-8 h-8 text-primary-500 animate-spin" />
              <p className="text-sm text-gray-500">Subiendo imagen...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Camera className="w-8 h-8 text-gray-400" />
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {camera ? "Toca para tomar foto o elegir del dispositivo" : "Toca para elegir la imagen de tu galería"}
              </p>
              <p className="text-xs text-gray-400">JPG, PNG o WebP · las fotos grandes se reducen solas</p>
            </div>
          )}
        </div>
      )}

      {tab === "url" && (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500"
          placeholder="https://..."
        />
      )}

      {error && <p className="text-xs text-red-500">{error}</p>}

      {preview}
    </div>
  );
}
