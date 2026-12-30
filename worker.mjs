import { catalog, inbound, send, verify, deliver } from "./core.mjs";
import { active, equal, reply, setup } from "./setup.mjs";
import {
  boundedBody,
  REQUEST_LIMIT,
  BodyLimitError,
} from "./vendor/epops/bounded-body.ts";
import {
  retryDelay,
  MAX_ATTEMPTS,
  DELIVERY_MS,
  CALLBACK_MS,
} from "./vendor/dotagram/budget.ts";
const empty = (status = 204) => new Response(null, { status });
const json = reply;
export default {
  async fetch(r, e) {
    const { pathname: p, origin } = new URL(r.url);
    if (!["/setup", "/telegram"].includes(p) && !p.startsWith("/mcp/"))
      return empty(404);
    if (r.method !== "POST") return empty(405);
    if (p === "/setup") {
      if (
        r.headers.get("Origin") !== origin ||
        r.headers.get("Content-Type") !== "application/json"
      )
        return empty(403);
      if (
        !/^\d+:[\w-]{30,}$/.test(e.BOT_TOKEN || "") ||
        !e.SETUP_PASSWORD ||
        e.SETUP_PASSWORD.trim().length < 16 ||
        e.SETUP_PASSWORD === e.BOT_TOKEN
      )
        return reply(
          {
            error:
              "请在 Cloudflare 的变量和机密中设置 BOT_TOKEN 和独立的 SETUP_PASSWORD（至少 16 位）。",
          },
          503,
        );
      if (
        !equal(
          r.headers.get("Authorization"),
          "Bearer " + encodeURIComponent(e.SETUP_PASSWORD),
        )
      )
        return reply(
          { error: "管理密码不正确。请使用部署时设置的 SETUP_PASSWORD。" },
          401,
        );
    }
    try {
      return await e.INBOX.get(e.INBOX.idFromName("installation")).fetch(r);
    } catch {
      return reply({ error: "服务暂时不可用，请稍后再试。" }, 503);
    }
  },
};
async function forward(sub, event) {
  const end = Date.now() + DELIVERY_MS;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    let delay = 250 * 2 ** i;
    try {
      const r = await deliver(sub, event, sub.host, (url, opts) =>
        fetch(url, { ...opts, signal: AbortSignal.timeout(CALLBACK_MS) }),
      );
      if (r.ok || (r.status < 500 && ![408, 429].includes(r.status)))
        return r.status;
      delay = Math.max(
        delay,
        retryDelay(r.headers.get("Retry-After"), Date.now()),
      );
    } catch {}
    if (i + 1 === MAX_ATTEMPTS || Date.now() + delay + CALLBACK_MS > end) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return 503;
}
export class Inbox {
  constructor(state, env) {
    this.db = state.storage;
    this.env = env;
    this.state = state;
    this.inflight = new Set();
  }
  async fetch(r) {
    const d = this.db,
      token = this.env.BOT_TOKEN;
    const { pathname, origin } = new URL(r.url);
    const cfg = await d.get("cfg");
    const admin = pathname === "/setup";
    const tg = pathname === "/telegram";
    if (!admin) {
      if (
        !cfg?.owner ||
        cfg.origin !== origin ||
        Number(token.split(":")[0]) !== cfg.bot
      )
        return empty(403);
      if (tg) {
        if (
          !cfg.live ||
          !equal(r.headers.get("X-Telegram-Bot-Api-Secret-Token"), cfg.hook)
        )
          return empty(403);
      } else if (!equal(pathname, "/mcp/" + cfg.access)) return empty(404);
    }
    let req;
    try {
      req = JSON.parse(
        new TextDecoder().decode(
          await boundedBody(r, admin ? 1024 : REQUEST_LIMIT),
        ),
      );
    } catch (err) {
      return empty(err instanceof BodyLimitError ? 413 : 400);
    }
    if (!req || typeof req !== "object" || Array.isArray(req))
      return empty(400);
    if (admin) {
      if (
        !["start", "pair", "status", "activate", "repair"].includes(req.action)
      )
        return empty(400);
      if (req.action === "status" && cfg)
        return setup(d, token, origin, req.action);
      return this.state.blockConcurrencyWhile(() =>
        setup(d, token, origin, req.action),
      );
    }
    const e = { OWNER: cfg.owner, TOKEN: token },
      sub = await d.get("sub");
    if (tg) {
      const event = inbound(req, e.OWNER, cfg.bot);
      if (
        !event ||
        event.data.message_id <= cfg.since ||
        /^\/start(?:\s|$)/.test(event.data.text)
      )
        return empty();
      if (!active(sub)) return empty(503);
      const key = event.eventId;
      if (await d.get(key)) return empty();
      if (this.inflight.has(key)) return empty(503);
      this.inflight.add(key);
      try {
        if (event.data.text === "ping " + cfg.probe)
          await d.put("probe", { at: Date.now() });
        const code = await forward(sub, event);
        if (code >= 200 && code < 300) {
          await d.put(key, Date.now());
          if (!(await d.getAlarm())) await d.setAlarm(Date.now() + 86400000);
          return empty();
        }
        if (code === 410 && (await d.get("sub"))?.id === sub.id)
          await d.delete("sub");
        return empty(code === 413 ? 204 : 503);
      } finally {
        this.inflight.delete(key);
      }
    }
    const { method, id, params: p = {} } = req;
    const ok = (result) => json({ jsonrpc: "2.0", id, result });
    const err = (code, message, data) =>
      json({ jsonrpc: "2.0", id, error: { code, message, data } });
    if (id === undefined) return empty(202);
    if (!p || typeof p !== "object") return err(-32602, "Invalid arguments");
    if (method === "initialize")
      return ok({
        protocolVersion: ["2025-03-26", "2025-06-18", "2025-11-25"].includes(
          p.protocolVersion,
        )
          ? p.protocolVersion
          : "2025-03-26",
        capabilities: { events: {}, tools: {} },
        serverInfo: { name: "peachbridge", version: "0.1.0" },
      });
    if (method === "ping") return ok({});
    if (Object.hasOwn(catalog, method)) return ok(catalog[method]);
    if (method === "tools/call" && p.name === "send_to_owner") {
      try {
        const result = await send(p.arguments, e);
        const probe = await d.get("probe");
        if (
          cfg.probe &&
          probe?.at &&
          !probe.ok &&
          p.arguments.text.includes(cfg.probe)
        )
          await d.put("probe", {
            ...probe,
            ok: true,
            ms: Date.now() - probe.at,
          });
        return ok(result);
      } catch {
        return ok({
          isError: true,
          content: [{ type: "text", text: "Telegram delivery failed" }],
        });
      }
    }
    if (method === "events/unsubscribe") {
      if (p.name === "telegram.message" && sub && p.delivery?.url === sub.url)
        await d.delete("sub");
      return ok({});
    }
    if (method === "events/subscribe") {
      const { mode, url, secret } = p.delivery || {};
      if (
        mode !== "webhook" ||
        p.name !== "telegram.message" ||
        Object.keys(p.arguments || {}).length ||
        !URL.canParse(url)
      )
        return err(-32602, "Invalid subscription");
      const host = new URL(url).host;
      if (
        !/^(?:[a-z0-9-]+\.)*(chatgpt\.com|openai\.com)$/.test(host) ||
        (active(sub) && sub.url !== url)
      )
        return err(-32602, "Callback not allowed");
      const sid =
        "sub_" +
        Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(e.OWNER + "|telegram.message|" + url),
            ),
          ),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
      const result = {
        id: sid,
        refreshBefore: new Date(Date.now() + 7 * 86400000).toISOString(),
        cursor: null,
        truncated: false,
      };
      const next = { ...result, host, url, secret };
      try {
        if (await verify(next, host)) {
          const current = await d.get("sub");
          if (active(current) && current.url !== url)
            return err(-32602, "Already subscribed");
          await d.put("sub", next);
          return ok(result);
        }
      } catch {}
      return err(-32015, "CallbackEndpointError", {
        reason: "challenge_failed",
      });
    }
    return err(-32601, "Method not found");
  }

  async alarm() {
    const d = this.db,
      cutoff = Date.now() - 48 * 3600000;
    let startAfter,
      more = false;
    for (;;) {
      const page = await d.list({
        prefix: "tg_",
        limit: 128,
        ...(startAfter ? { startAfter } : {}),
      });
      if (!page.size) break;
      const old = [];
      for (const [key, when] of page) {
        startAfter = key;
        if (when < cutoff) old.push(key);
        else more = true;
      }
      if (old.length) await d.delete(old);
      if (page.size < 128) break;
    }
    if (more) await d.setAlarm(Date.now() + 86400000);
  }
}
