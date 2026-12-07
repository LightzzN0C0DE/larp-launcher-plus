// larp-report: the ONE endpoint the launcher talks to when a player clicks
// "Send log report". Source of truth for what the server does with a report.
//
// What it does:
//   POST /v1/report  -> checks size + rate limit, scrubs again, stores the
//                       report in R2 (if bound) and/or posts it to a Discord
//                       channel through a webhook kept as a Worker secret.
//                       Returns { id } so the player can paste it on Discord.
//   GET  /           -> plain-text description of this endpoint.
//   GET  /health     -> "ok".
//
// What it never does: store IP addresses, set cookies, accept files other
// than the JSON report, or expose stored reports publicly.
//
// Bindings (see wrangler.toml):
//   REPORTS              R2 bucket (optional)            - stores reports/<id>.json
//   DISCORD_WEBHOOK_URL  secret (optional)               - `wrangler secret put DISCORD_WEBHOOK_URL`
//   REPORT_LIMITER       rate-limit binding (recommended) - per-IP burst limit
//   DAILY                KV namespace (optional)          - global daily cap

const MAX_BODY_BYTES = 256 * 1024; // whole JSON report
const MAX_LOG_CHARS = 200_000; // log excerpt
const MAX_NOTE_CHARS = 1_000; // free text written by the player
const DEFAULT_DAILY_CAP = 500; // reports per UTC day, all players together
const SCHEMA = 1;

const ABOUT = `larp-report endpoint (open source: see the launcher repository, folder worker/).
POST /v1/report accepts one JSON log report sent by the launcher after the player
reviewed it and clicked Send. Reports are readable only by the launcher maintainers
(Cloudflare R2 bucket and/or a private Discord channel). No IP address is stored.
`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return text(ABOUT);
    if (request.method === "GET" && url.pathname === "/health") return text("ok");
    if (url.pathname !== "/v1/report") return json({ error: "not_found" }, 404);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    return handleReport(request, env);
  },
};

async function handleReport(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

  // 1) Per-IP burst limit (Workers Rate Limiting binding). The IP is only the
  //    limiter key; it is never written to storage or forwarded.
  if (env.REPORT_LIMITER) {
    const { success } = await env.REPORT_LIMITER.limit({ key: ip });
    if (!success) return json({ error: "rate_limited", retry_after_s: 60 }, 429);
  }

  // 2) Size limit, before parsing.
  const declared = Number(request.headers.get("Content-Length") || "0");
  if (declared > MAX_BODY_BYTES) return json({ error: "too_large", max_bytes: MAX_BODY_BYTES }, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES)
    return json({ error: "too_large", max_bytes: MAX_BODY_BYTES }, 413);

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const report = validate(body);
  if (!report) return json({ error: "bad_report" }, 400);

  // 3) Global daily cap (protects the Discord channel and R2 from floods).
  if (env.DAILY) {
    const day = new Date().toISOString().slice(0, 10);
    const key = `count:${day}`;
    const count = Number((await env.DAILY.get(key)) || "0");
    const cap = Number(env.DAILY_CAP || DEFAULT_DAILY_CAP);
    if (count >= cap) return json({ error: "daily_cap_reached" }, 429);
    await env.DAILY.put(key, String(count + 1), { expirationTtl: 60 * 60 * 48 });
  }

  const id = newId();
  const stored = { id, received_at: new Date().toISOString(), ...report };

  if (!env.REPORTS && !env.DISCORD_WEBHOOK_URL)
    return json({ error: "server_not_configured" }, 503);

  if (env.REPORTS) {
    await env.REPORTS.put(`reports/${id}.json`, JSON.stringify(stored, null, 2), {
      httpMetadata: { contentType: "application/json" },
    });
  }
  if (env.DISCORD_WEBHOOK_URL) {
    const ok = await postToDiscord(env.DISCORD_WEBHOOK_URL, stored);
    if (!ok && !env.REPORTS) return json({ error: "upstream_failed" }, 502);
  }
  return json({ id }, 201);
}

// Accept only the documented fields, with types and sizes enforced.
function validate(b) {
  if (!b || typeof b !== "object" || b.schema !== SCHEMA) return null;
  const s = (v, max) => (typeof v === "string" ? scrub(v).slice(0, max) : "");
  const n = (v) => (Number.isFinite(v) ? Math.trunc(v) : null);
  // Drop the title's own crash-uploader lines (third-party URL, key, device ids).
  const log = s(b.log_excerpt, MAX_LOG_CHARS)
    .split("\n")
    .filter((l) => !/BacktraceBreakpad|minidump/i.test(l))
    .join("\n");
  if (!log && !s(b.note, 10)) return null;
  return {
    schema: SCHEMA,
    launcher_version: s(b.launcher_version, 40),
    larp_version: s(b.larp_version, 80),
    larp_channel: s(b.larp_channel, 20),
    os: s(b.os, 120),
    gpus: Array.isArray(b.gpus)
      ? b.gpus.slice(0, 4).map((g) => ({
          name: s(g?.name, 120),
          vendor: s(g?.vendor, 20),
          vram_mb: n(g?.vram_mb),
          driver: s(g?.driver, 40),
        }))
      : [],
    ram_gb: n(b.ram_gb),
    last_exit_code: n(b.last_exit_code),
    crash_summary: s(b.crash_summary, 2_000),
    crash_log_excerpt: s(b.crash_log_excerpt, 20_000),
    // Links typed by the player are defanged so nobody clicks them by accident.
    note: defang(s(b.note, MAX_NOTE_CHARS)),
    // Optional name the player typed so the report can be answered.
    contact: defang(s(b.contact, 64).replace(/[\r\n`*_~|>]/g, "")),
    launcher_settings: s(b.launcher_settings, 8_000),
    log_excerpt: log,
  };
}

// Second scrub pass (the launcher already scrubs before showing the preview).
function scrub(t) {
  return t
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\r\n"']+/gi, "$1<user>")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>")
    .replace(/\bS-1-5-21-[0-9-]+\b/g, "<sid>")
    .replace(/\b(?:DESKTOP|LAPTOP)-[A-Z0-9]{5,}\b/gi, "<pc>")
    .replace(/https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\S+/gi, "<webhook>");
}

function defang(t) {
  return t
    .replace(/\bhttp(s?):\/\//gi, "hxxp$1://")
    .replace(/\bwww\./gi, "www[.]")
    .replace(/@(everyone|here)\b/gi, "(at)$1")
    .replace(/<@[!&]?\d+>/g, "(mention)");
}

function newId() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = "";
  for (const x of bytes) out += alphabet[x % alphabet.length];
  return `LR-${out}`;
}

async function postToDiscord(webhook, r) {
  const gpu = r.gpus[0] ? `${r.gpus[0].name} (driver ${r.gpus[0].driver || "?"})` : "?";
  const content = [
    `**Log report \`${r.id}\`**`,
    r.contact ? `From: ${r.contact}` : "From: (no contact given)",
    `larp ${r.larp_version || "?"} [${r.larp_channel || "?"}] - launcher ${r.launcher_version || "?"}`,
    `GPU: ${gpu} - OS: ${r.os || "?"}`,
    r.last_exit_code !== null ? `Exit code: ${r.last_exit_code}` : "",
    r.crash_summary ? `Crash: ${r.crash_summary.slice(0, 300)}` : "",
    r.note ? `Note: ${r.note.slice(0, 500)}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1900);

  const form = new FormData();
  form.append("payload_json", JSON.stringify({ content, allowed_mentions: { parse: [] } }));
  form.append(
    "files[0]",
    new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }),
    `${r.id}.json`,
  );
  const resp = await fetch(webhook, { method: "POST", body: form });
  return resp.ok;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
function text(t) {
  return new Response(t, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
