// Envío de correos con Resend (https://resend.com). Solo se usa si RESEND_API_KEY está configurado
// (wrangler secret put RESEND_API_KEY). El remitente debe ser de un dominio verificado en Resend.

export const emailAvailable = () => !!process.env.RESEND_API_KEY;

const FROM = () => process.env.RESEND_FROM || "Brasaya <no-responder@brasaya.com>";

export async function sendEmail(msg: { to: string; subject: string; html: string; text: string }): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "El envío de correos no está configurado" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM(), to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
  }).catch(() => null);
  if (!res?.ok) {
    const body = (await res?.json().catch(() => ({}))) as { message?: string } | undefined;
    return { ok: false, error: body?.message || "No se pudo enviar el correo" };
  }
  return { ok: true };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Correo con el código de ingreso del mesero. */
export function waiterCodeEmail(restaurant: string, code: string) {
  const r = escapeHtml(restaurant);
  return {
    subject: `${code} es tu código para entrar a ${restaurant}`,
    text: `Tu código para entrar como mesero en ${restaurant} es ${code}. Vence en 10 minutos. Si no lo pediste, ignora este correo.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;color:#1c1917">
<p style="margin:0 0 8px;font-size:14px;color:#57534e">${r}</p>
<h1 style="margin:0 0 16px;font-size:20px">Tu código para entrar como mesero</h1>
<p style="font-size:36px;font-weight:800;letter-spacing:8px;margin:0 0 16px;color:#ad5c0b">${code}</p>
<p style="font-size:14px;color:#57534e;margin:0">Vence en 10 minutos. Si no lo pediste, ignora este correo.</p>
<p style="font-size:12px;color:#a8a29e;margin:24px 0 0">Enviado por Brasaya</p></div>`,
  };
}
