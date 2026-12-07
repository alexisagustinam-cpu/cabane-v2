"use client";
// QR del menú público para que el mesero se lo muestre al cliente desde su
// teléfono. El QR se genera en el momento con la dirección real de la app
// (así sirve igual en producción o en otro dominio). En localhost se usa la
// dirección de producción, porque el teléfono del cliente no puede abrir
// "localhost". Mientras está abierto se pide que la pantalla no se apague.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Sheet } from "./Sheet";
import { IconShare, IconCheck } from "./icons";
import { toast } from "./Toaster";
import { DARK, GOLD, MUTED, RED, CREAM2, FONT } from "./tokens";

export const PROD_MENU_URL = "https://cabane-v2.vercel.app/menu";

export function menuUrlFor(origin: string, hostname: string): string {
  if (/^(localhost|127\.|0\.0\.0\.0|\[?::1\]?)/.test(hostname)) return PROD_MENU_URL;
  return `${origin.replace(/\/$/, "")}/menu`;
}

type WakeLockLike = { release: () => Promise<void> };

export function MenuQr({ onClose }: { onClose: () => void }) {
  const [url] = useState(() => menuUrlFor(window.location.origin, window.location.hostname));
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: DARK, light: "#FFFFFF" } })
      .then(s => { if (alive) setSvg(s); })
      .catch(() => { if (alive) setSvg(""); });
    return () => { alive = false; };
  }, [url]);

  // Que la pantalla no se apague mientras el cliente escanea.
  useEffect(() => {
    let lock: WakeLockLike | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockLike> } };
    nav.wakeLock?.request("screen").then(l => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, []);

  async function share() {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try { await nav.share({ title: "Menú · Cabane Sandwiches", url }); } catch { /* cancelado */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast("Enlace copiado", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch { toast("No se pudo copiar el enlace", "error"); }
  }

  return (
    <Sheet variant="dialog" maxWidth={400} label="QR del menú" onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" onClick={share}
            style={{ flex: 1, height: 48, borderRadius: 14, border: `1.5px solid ${CREAM2}`, background: "#fff", color: DARK, fontFamily: FONT, fontSize: 14, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
            {copied ? <IconCheck size={17} /> : <IconShare size={17} />} {copied ? "Copiado" : "Compartir enlace"}
          </button>
          <button type="button" onClick={onClose}
            style={{ flex: 1, height: 48, borderRadius: 14, border: "none", background: `linear-gradient(135deg, ${RED}, #5C142C)`, color: "#F3E6D3", fontFamily: FONT, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
            Listo
          </button>
        </div>
      }>
      <div className="cb-menu-qr" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", paddingTop: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/logo.jpg" alt="" width={40} height={40} style={{ borderRadius: 11, objectFit: "cover" }} />
          <div style={{ textAlign: "left" }}>
            <p style={{ fontSize: 16, fontWeight: 900, color: DARK, lineHeight: 1.1 }}>Cabane Sandwiches</p>
            <p style={{ fontSize: 11, fontWeight: 800, color: GOLD, letterSpacing: "0.14em", textTransform: "uppercase" }}>Menú digital</p>
          </div>
        </div>

        <div style={{ marginTop: 18, padding: 16, background: "#fff", borderRadius: 22, border: `1.5px solid ${GOLD}`, boxShadow: "0 14px 36px rgba(42,26,31,0.14)", width: "min(100%, 300px)" }}>
          {svg
            ? <div role="img" aria-label={`Código QR que abre ${url}`} style={{ width: "100%", aspectRatio: "1", lineHeight: 0 }}
                dangerouslySetInnerHTML={{ __html: svg.replace("<svg ", '<svg width="100%" height="100%" shape-rendering="crispEdges" ') }} />
            : <div aria-hidden="true" style={{ width: "100%", aspectRatio: "1", borderRadius: 12, background: "#F3ECE2" }} />}
        </div>

        <p style={{ marginTop: 16, fontSize: 21, fontWeight: 900, color: DARK, lineHeight: 1.15 }}>Escanea para ver el menú</p>
        <p style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: MUTED }}>Apunta la cámara del celular al código</p>
        <p style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: MUTED, wordBreak: "break-all" }}>{url.replace(/^https?:\/\//, "")}</p>
      </div>
    </Sheet>
  );
}
