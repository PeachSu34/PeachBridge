import { renderIncomingText } from "./vendor/epops/reply-context.ts";
import { boundedBody, CHALLENGE_LIMIT } from "./vendor/epops/bounded-body.ts";
const enc = new TextEncoder();
const bytes = (s) => enc.encode(s);
const schema = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const text = { type: "string", minLength: 1, maxLength: 4096 };
const name = "telegram.message";
export const catalog = {
  "events/list": {
    events: [
      {
        name,
        description: "Private text from the paired Telegram owner",
        delivery: ["webhook"],
        inputSchema: schema({}),
        payloadSchema: schema({
          text: { type: "string", maxLength: 32768 },
          message_id: { type: "integer" },
        }),
      },
    ],
  },
  "tools/list": {
    tools: [
      {
        name: "send_to_owner",
        description:
          "Send a reply or proactive text only to the paired Telegram owner.",
        inputSchema: schema({ text }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
    ],
  },
};
export function inbound(update, owner, botId) {
  const m = update?.message;
  if (
    !/^[1-9]\d+$/.test(owner) ||
    m?.chat?.type !== "private" ||
    m.from?.is_bot !== false ||
    String(m.from.id) !== owner ||
    String(m.chat.id) !== owner ||
    !Number.isSafeInteger(update.update_id) ||
    !Number.isSafeInteger(m.message_id) ||
    typeof m.text !== "string" ||
    !m.text.trim()
  )
    return null;
  if (
    m.sender_chat ||
    m.business_connection_id ||
    m.via_bot ||
    m.forward_origin ||
    !Number.isSafeInteger(m.date) ||
    m.date <= 0 ||
    m.date > 253402300799
  )
    return null;
  const value = renderIncomingText(m.text, m, Number(owner), botId);
  if (!value) return null;
  return {
    name,
    eventId: "tg_" + update.update_id,
    timestamp: new Date(m.date * 1000).toISOString(),
    data: { text: value, message_id: m.message_id },
    cursor: null,
  };
}
export async function send(
  args,
  env,
  post = (...args) => globalThis.fetch(...args),
) {
  if (
    typeof args?.text !== "string" ||
    !args.text.trim() ||
    Array.from(args.text).length > 4096 ||
    Object.keys(args).length !== 1 ||
    !/^\d+$/.test(env.OWNER) ||
    !env.TOKEN
  )
    throw Error("Invalid send");
  const r = await post(
    "https://api.telegram.org/bot" + env.TOKEN + "/sendMessage",
    {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: env.OWNER,
        text: args.text,
        link_preview_options: { is_disabled: true },
      }),
    },
  );
  if (!r.ok || !(await r.json()).ok) throw Error("Telegram " + r.status);
  return { content: [{ type: "text", text: "Sent" }] };
}
export async function deliver(
  sub,
  event,
  allowedHost,
  post = (...args) => globalThis.fetch(...args),
) {
  const url = new URL(sub.url);
  if (
    url.protocol !== "https:" ||
    url.host !== allowedHost ||
    url.username ||
    url.password ||
    url.hash ||
    !sub.id ||
    !sub.secret.startsWith("whsec_")
  )
    throw Error("Invalid subscription");
  const raw = Uint8Array.from(atob(sub.secret.slice(6)), (c) =>
    c.charCodeAt(0),
  );
  if (raw.length < 24 || raw.length > 64) throw Error("Invalid key");
  const key = await crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const body = JSON.stringify(event),
    id = event.eventId || crypto.randomUUID(),
    ts = String(Math.floor(Date.now() / 1000));
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    bytes([id, ts, body].join(".")),
  );
  const headers = {
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": ts,
    "webhook-signature":
      "v1," + btoa(String.fromCharCode(...new Uint8Array(sig))),
    "X-MCP-Subscription-Id": sub.id,
  };
  return post(url, {
    method: "POST",
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
}
export async function verify(sub, host, post) {
  const challenge = crypto.randomUUID();
  const r = await deliver(sub, { type: "verification", challenge }, host, post);
  if (!r.ok) return false;
  const a = bytes(challenge),
    b = bytes(
      JSON.parse(
        new TextDecoder().decode(await boundedBody(r, CHALLENGE_LIMIT)),
      ).challenge,
    );
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
