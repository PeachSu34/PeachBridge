import { TELEGRAM_CALL_MS } from "./vendor/dotagram/budget.ts";
export const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
export function equal(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    !a.length ||
    a.length !== b.length
  )
    return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
class Problem extends Error {}
export async function telegram(token, method, data = {}, post = fetch) {
  const r = await post("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    redirect: "manual",
    signal: AbortSignal.timeout(TELEGRAM_CALL_MS),
  });
  if ([401, 404].includes(r.status))
    throw new Problem(
      "BotFather 令牌无效，请在 Cloudflare 设置中修正 BOT_TOKEN。",
    );
  if (r.status === 409)
    throw new Problem(
      "机器人正在被其他服务使用。请用 /newbot 新建专用机器人。",
    );
  if (!r.ok)
    throw new Problem("Telegram 请求失败（" + r.status + "），稍后重试。");
  const v = await r.json();
  if (!v.ok) throw new Problem("Telegram 未接受请求，请稍后重试。");
  return v.result;
}
export const active = (sub) =>
  !!sub && Date.parse(sub.refreshBefore) > Date.now();
export async function setup(db, token, origin, action, post = fetch) {
  const call = (method, body) => telegram(token, method, body, post);
  try {
    let cfg = await db.get("cfg");
    const bot = Number(token.split(":")[0]);
    if (cfg && (cfg.bot !== bot || cfg.origin !== origin))
      return reply(
        { error: "部署地址或机器人已变更，请恢复原配置或新建独立部署。" },
        409,
      );
    if (!cfg) {
      if (action !== "start") return reply({ error: "请重新进入向导。" }, 409);
      const me = await call("getMe");
      if (!me.is_bot || me.id !== bot || !/^\w+$/.test(me.username))
        throw new Problem("无法核对机器人身份。");
      if ((await call("getWebhookInfo")).url)
        throw new Problem(
          "这个机器人已经连接了其他服务，未做修改。请新建机器人。",
        );
      cfg = {
        bot,
        origin,
        username: me.username,
        access: random(),
        hook: random(),
        nonce: random().slice(0, 32),
        until: Date.now() + 600000,
      };
      await db.put("cfg", cfg);
    }
    if (!cfg.owner && cfg.until < Date.now()) {
      cfg.nonce = random().slice(0, 32);
      cfg.until = Date.now() + 600000;
      await db.put("cfg", cfg);
    }
    const endpoint = origin + "/telegram";
    const inspect = async () => {
      const wh = await call("getWebhookInfo");
      if (wh.url && (!cfg.installing || wh.url !== endpoint))
        throw new Problem("检测到已有 webhook，未覆盖。请使用独立的新机器人。");
      return wh;
    };
    if (!cfg.owner && action === "pair") {
      await inspect();
      const updates = await call("getUpdates", { limit: 100, timeout: 0 });
      const matches = updates
        .map((x) => x.message)
        .filter(
          (m) =>
            m?.text === "/start " + cfg.nonce &&
            m.chat?.type === "private" &&
            m.from?.is_bot === false &&
            m.chat.id === m.from.id &&
            Number.isSafeInteger(m.from.id) &&
            m.from.id > 0 &&
            !m.forward_origin &&
            !m.sender_chat &&
            m.date * 1000 >= cfg.until - 605000,
        );
      if (new Set(matches.map((m) => m.from.id)).size > 1)
        throw new Problem("多个账号尝试配对。请等待十分钟后用新链接重新开始。");
      if (!matches.length)
        throw new Problem(
          "还没收到配对消息。请重新打开本页的 Telegram 链接，点「开始」后再检查。",
        );
      cfg.owner = String(matches[0].from.id);
      cfg.since = matches.at(-1).message_id;
      delete cfg.nonce;
      await db.put("cfg", cfg);
    }
    const sub = await db.get("sub");
    const subscribed = active(sub);
    const result = {
      username: cfg.username,
      paired: !!cfg.owner,
      subscribed,
      expires: sub?.refreshBefore,
      connected: !!cfg.live,
    };
    if (!cfg.owner)
      return reply({
        ...result,
        link: "https://t.me/" + cfg.username + "?start=" + cfg.nonce,
      });
    if (subscribed && (action === "activate" || action === "repair")) {
      const wh = await inspect();
      if (!wh.url || action === "repair" || !cfg.live) {
        cfg.installing = true;
        await db.put("cfg", cfg);
        await call("setWebhook", {
          url: endpoint,
          secret_token: cfg.hook,
          max_connections: 1,
          allowed_updates: ["message"],
        });
        if ((await inspect()).url !== endpoint)
          throw new Problem("Telegram 暂未确认连接，请稍后重试。");
      }
      cfg.live = true;
      cfg.probe ??= random().slice(0, 10);
      await db.put("cfg", cfg);
      result.connected = true;
    }
    if (cfg.live && action === "start") {
      const wh = await inspect();
      if (!wh.url) result.connected = false;
      result.backlog = wh.pending_update_count;
    }
    const check = await db.get("probe");
    return reply({
      ...result,
      mcp: origin + "/mcp/" + cfg.access,
      probe: cfg.probe,
      verified: !!check?.ok,
      latency: check?.ms,
      received: !!check?.at,
    });
  } catch (err) {
    return reply(
      {
        error:
          err instanceof Problem
            ? err.message
            : "连接 Telegram 超时，请稍后再试。",
      },
      502,
    );
  }
}
