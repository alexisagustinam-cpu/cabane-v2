import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import QRCode from "qrcode";

const client = readFileSync(new URL("../app/client-app.tsx", import.meta.url), "utf8");
const qr = readFileSync(new URL("../app/ui/MenuQr.tsx", import.meta.url), "utf8");

test("waiter map has a QR button that opens the menu QR", () => {
  assert.match(client, /aria-label="Mostrar QR del menú"/);
  assert.match(client, /setShowMenuQr\(true\)/);
  assert.match(client, /\{showMenuQr && <MenuQr onClose=\{\(\)=>setShowMenuQr\(false\)\}\/>\}/);
});

test("QR points to /menu on the current domain, and to production from localhost", () => {
  assert.match(qr, /PROD_MENU_URL = "https:\/\/cabane-v2\.vercel\.app\/menu"/);
  assert.match(qr, /localhost\|127\\\./);
  assert.match(qr, /`\$\{origin\.replace\(\/\\\/\$\/, ""\)\}\/menu`/);
});

test("QR keeps the screen awake and can share the link", () => {
  assert.match(qr, /wakeLock\?\.request\("screen"\)/);
  assert.match(qr, /nav\.share\(/);
  assert.match(qr, /navigator\.clipboard\.writeText\(url\)/);
});

test("the QR library encodes the production menu URL", async () => {
  const svg = await QRCode.toString("https://cabane-v2.vercel.app/menu", { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  assert.match(svg, /^<svg /);
  assert.match(svg, /<path/);
});
