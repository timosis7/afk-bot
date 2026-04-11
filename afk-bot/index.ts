import mineflayer from "mineflayer";
import express from "express";

const HOST = "imposter.aternos.me";
const PORT = 54988;
const BOT_USERNAME = "AFK";
const RECONNECT_DELAY_MS = 5000;

const app = express();
const WEB_PORT = Number(process.env["PORT"] ?? 3000);

let status = "Başlatılıyor...";
let sessionCount = 0;
let lastKickReason = "-";
let spawnTime: Date | null = null;

function formatUptime(from: Date): string {
  const totalSec = Math.floor((Date.now() - from.getTime()) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h} saat ${m} dk ${s} sn`;
  if (m > 0) return `${m} dakika ${s} saniye`;
  return `${s} saniye`;
}

app.get(["/api/healthz", "/healthz"], (_req, res) => {
  res.json({ status: "ok" });
});

app.get(["/", "/api", "/api/"], (_req, res) => {
  const uptimeHtml = spawnTime
    ? `<div style="margin:24px auto;padding:20px;background:#0f3460;border-radius:12px;max-width:320px">
         <div style="font-size:14px;color:#a0aec0;margin-bottom:6px">⏱ Oyunda Geçen Süre</div>
         <div style="font-size:32px;font-weight:bold;color:#4ecca3">${formatUptime(spawnTime)}</div>
       </div>`
    : `<div style="margin:24px auto;padding:20px;background:#2d2d2d;border-radius:12px;max-width:320px">
         <div style="font-size:14px;color:#a0aec0">⏱ Henüz bağlanılmadı</div>
       </div>`;

  res.send(`
    <html>
      <head><meta http-equiv="refresh" content="5"></head>
      <body style="font-family:sans-serif;text-align:center;padding:40px;background:#1a1a2e;color:#eee">
        <h1>🤖 Minecraft AFK Bot</h1>
        <p>Durum: <strong style="color:#4ecca3">${status}</strong></p>
        ${uptimeHtml}
        <p>Sunucu: <code>${HOST}:${PORT}</code></p>
        <p>Toplam bağlantı: <strong>${sessionCount}</strong></p>
        <p>Son çıkış sebebi: <em style="color:#f8a5c2">${lastKickReason}</em></p>
        <p style="font-size:12px;color:#888">Sayfa her 5sn'de yenilenir</p>
      </body>
    </html>
  `);
});

app.listen(WEB_PORT, () => {
  console.log(`[Web] Port ${WEB_PORT} üzerinde çalışıyor`);
});

setInterval(async () => {
  try {
    const res = await fetch(`http://localhost:${WEB_PORT}/api/healthz`);
    console.log(`[Ping] Self-ping başarılı (${res.status})`);
  } catch (err) {
    console.error(`[Ping] Hata: ${(err as Error).message}`);
  }
}, 2 * 60 * 1000);

function parseKickReason(raw: unknown): string {
  if (typeof raw === "string") {
    try {
      const obj = JSON.parse(raw);
      return obj.text || obj.translate || obj.extra?.[0]?.text || JSON.stringify(obj);
    } catch { return raw; }
  }
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    return String(o.text || o.translate || JSON.stringify(raw));
  }
  return String(raw);
}

function createBot() {
  sessionCount++;
  status = `Bağlanılıyor... (#${sessionCount})`;
  const bot = mineflayer.createBot({
    host: HOST, port: PORT,
    username: BOT_USERNAME,
    version: "1.21.11",
    auth: "offline",
    checkTimeoutInterval: 60000,
  });

  const intervals: ReturnType<typeof setInterval>[] = [];
  let ended = false;

  function cleanup() {
    if (ended) return;
    ended = true;
    intervals.forEach(clearInterval);
    intervals.length = 0;
  }

  function scheduleReconnect() {
    cleanup();
    spawnTime = null;
    status = `Bekliyor... (${RECONNECT_DELAY_MS / 1000}sn)`;
    setTimeout(createBot, RECONNECT_DELAY_MS);
  }

  bot.on("login", () => { status = `Bağlandı (#${sessionCount})`; });

  bot.on("spawn", () => {
    spawnTime = new Date();
    status = `Oyunda (#${sessionCount})`;
    setTimeout(() => { if (!ended) bot.chat("/register 13ln45rf 13ln45rf"); }, 1500);
    setTimeout(() => { if (!ended) bot.chat("/login 13ln45rf"); }, 3500);
    setTimeout(() => { if (!ended) startAFK(); }, 5000);
  });

  bot.on("message", (jsonMsg) => {
    const text = jsonMsg.toString();
    if (text.trim() && !text.includes("joined the game") && !text.includes("left the game"))
      console.log(`[Sunucu] ${text}`);
  });

  function startAFK() {
    const r = setInterval(() => {
      if (!bot.entity || ended) return;
      bot.look(bot.entity.yaw - 0.08, 0, false);
    }, 100);
    const j = setInterval(() => {
      if (ended) return;
      bot.setControlState("jump", true);
      setTimeout(() => { if (!ended) bot.setControlState("jump", false); }, 300);
    }, 15000);
    const w = setInterval(() => {
      if (ended) return;
      bot.setControlState("forward", true);
      setTimeout(() => { if (!ended) bot.setControlState("forward", false); }, 500);
    }, 18000);
    intervals.push(r, j, w);
  }

  bot.on("kicked", (reason) => { lastKickReason = parseKickReason(reason); scheduleReconnect(); });
  bot.on("error", (err) => { console.error(`[Hata] ${err.message}`); });
  bot.on("end", (reason) => { if (!ended) { lastKickReason = parseKickReason(reason); scheduleReconnect(); } });
}

createBot();
