import { Boom } from "@hapi/boom";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import QRCode from "qrcode";

const PORT = Number(process.env.PORT || 8080);
const AUTH_DIR = path.resolve(process.env.AUTH_DIR || "./auth_info");
const BRIDGE_SECRET = (process.env.BRIDGE_SECRET || "").trim();
const BRIDGE_NAME = (process.env.BRIDGE_NAME || "WhatsApp Bridge").trim();
const DEFAULT_COUNTRY_CODE = (process.env.DEFAULT_COUNTRY_CODE || "91").replace(/\D/g, "");

fs.mkdirSync(AUTH_DIR, { recursive: true });

let sock = null;
let isConnected = false;
let latestQr = null;
let lastStatus = "starting";

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: true,
    browser: [BRIDGE_NAME, "Chrome", "1.0.0"],
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      latestQr = qr;
      lastStatus = "qr_ready";
      console.log("[WA] QR code ready — open /qr?token=<BRIDGE_SECRET> to scan.");
    }
    if (connection === "open") {
      isConnected = true;
      latestQr = null;
      lastStatus = "connected";
      console.log("[WA] WhatsApp connected!");
    } else if (connection === "close") {
      isConnected = false;
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      lastStatus = shouldReconnect ? "reconnecting" : "logged_out";
      console.log("[WA] Disconnected:", statusCode, "reconnect:", shouldReconnect);
      if (shouldReconnect) {
        setTimeout(() => void startWhatsApp(), 3000);
      }
    }
  });
}

function normalizePhoneToJid(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10 && DEFAULT_COUNTRY_CODE) {
    digits = `${DEFAULT_COUNTRY_CODE}${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return `${digits}@s.whatsapp.net`;
}

function secretsMatch(provided, expected) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function checkAuth(req, res) {
  if (!BRIDGE_SECRET) {
    res.status(500).json({ error: "BRIDGE_SECRET is not configured on the bridge." });
    return false;
  }
  const provided = String(req.headers["x-bridge-secret"] || req.query.token || "").trim();
  if (!secretsMatch(provided, BRIDGE_SECRET)) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

const app = express();
app.use(express.json({ limit: "256kb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, connected: isConnected, status: lastStatus });
});

app.get("/qr", async (req, res) => {
  if (!checkAuth(req, res)) return;
  if (isConnected) {
    res.send(
      `<html><body style="font-family:sans-serif;text-align:center;padding:48px;background:#f6f6ef;color:#173f32"><h1>&#10004; WhatsApp Connected</h1><p>${BRIDGE_NAME} is active and ready to send messages.</p></body></html>`
    );
    return;
  }
  if (!latestQr) {
    res.send(
      `<html><head><meta http-equiv="refresh" content="3"></head><body style="font-family:sans-serif;text-align:center;padding:48px;background:#f6f6ef;color:#173f32"><h2>Generating QR code...</h2><p>Status: ${lastStatus}. Auto-refreshing every 3 seconds.</p></body></html>`
    );
    return;
  }
  const dataUrl = await QRCode.toDataURL(latestQr, { width: 320, margin: 2 });
  res.send(
    `<html><head><meta http-equiv="refresh" content="15"></head><body style="font-family:sans-serif;text-align:center;padding:40px;background:#f6f6ef;color:#173f32"><h1>Scan with WhatsApp</h1><p>Open WhatsApp &rarr; Linked Devices &rarr; Link a Device</p><img src="${dataUrl}" style="border-radius:16px;border:4px solid #173f32;background:#fff;padding:12px"/><p style="font-size:12px;color:#556">Use a secondary WhatsApp number for safety.</p></body></html>`
  );
});

app.post("/send", async (req, res) => {
  if (!checkAuth(req, res)) return;
  if (!sock || !isConnected) {
    res.status(503).json({ error: "WhatsApp is not connected yet. Scan QR at /qr." });
    return;
  }
  const jid = normalizePhoneToJid(req.body?.phone);
  const message = String(req.body?.message || "").trim();
  if (!jid || !message) {
    res.status(400).json({ error: "Valid phone and message are required." });
    return;
  }
  try {
    await sock.sendMessage(jid, { text: message });
    res.json({ ok: true, jid });
  } catch (err) {
    console.error("[WA SEND ERROR]", err);
    res.status(500).json({ error: "Failed to send WhatsApp message." });
  }
});

app.listen(PORT, () => {
  console.log(`[WA BRIDGE] Listening on port ${PORT}`);
  void startWhatsApp();
});
