import test from "node:test";
import assert from "node:assert/strict";
import worker, { Inbox } from "../worker.mjs";
import { inbound } from "../core.mjs";
import { retryDelay } from "../vendor/dotagram/budget.ts";
const host = "https://demo.example",
  pass = "simulated-pass-only",
  token = "999:" + "a".repeat(35);
const message = (id, text, user = 42) => ({
  message_id: id,
  from: { is_bot: false, id: user },
  date: Math.floor(Date.now() / 1000),
  chat: { type: "private", id: user },
  text,
});
function fixture(t) {
  const db = new Map();
  db.put = (k, v) => db.set(k, structuredClone(v));
  db.getAlarm = () => null;
  db.setAlarm = () => {};
  const env = { SETUP_PASSWORD: pass, BOT_TOKEN: token };
  const state = { storage: db, blockConcurrencyWhile: (f) => f() };
  const inbox = new Inbox(state, env);
  env.INBOX = { idFromName: (s) => s, get: () => inbox };
  const sim = { url: "", updates: [], events: [], sent: [], changes: 0 };
  const prior = globalThis.fetch;
  t.after(() => (globalThis.fetch = prior));
  globalThis.fetch = async (url, opts) => {
    const obj = JSON.parse(opts.body);
    if (String(url) === "https://chatgpt.com/test") {
      if (obj.type === "verification")
        return Response.json({ challenge: sim.fail ? "wrong" : obj.challenge });
      sim.events.push(obj);
      if (sim.retry) {
        sim.retry = false;
        return new Response(null, { status: 503 });
      }
      return new Response(null, { status: 204 });
    }
    assert.ok(
      String(url).startsWith("https://api.telegram.org/bot" + token + "/"),
    );
    let result;
    switch (String(url).split("/").pop()) {
      case "getMe":
        result = { is_bot: true, id: 999, username: "ExampleBot" };
        break;
      case "getWebhookInfo":
        result = { url: sim.url };
        break;
      case "setWebhook":
        sim.changes++;
        sim.url = obj.url;
        sim.hook = obj.secret_token;
        result = true;
        break;
      case "getUpdates":
        result = sim.updates;
        break;
      case "sendMessage":
        sim.sent.push(obj);
        result = { message_id: 8 };
        break;
      default:
        throw Error("unexpected method");
    }
    return Response.json({ ok: true, result });
  };
  const post = (path, body, headers = {}) =>
    worker.fetch(
      new Request(host + path, {
        method: "POST",
        body: JSON.stringify(body),
        headers,
      }),
      env,
    );
  const admin = (action, pw = pass) =>
    post(
      "/setup",
      { action },
      {
        Origin: host,
        Authorization: "Bearer " + pw,
        "Content-Type": "application/json",
      },
    );
  const action = async (a) => (await admin(a)).json();
  const pair = async () => {
    const s = await action("start");
    const nonce = new URL(s.link).searchParams.get("start");
    sim.updates = [
      { message: message(1, "/start wrong", 77) },
      { message: message(2, "/start " + nonce) },
    ];
    return action("pair");
  };
  const rpc = async (method, params = {}) =>
    (
      await post("/mcp/" + db.get("cfg").access, {
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      })
    ).json();
  const sub = {
    name: "telegram.message",
    delivery: {
      mode: "webhook",
      url: "https://chatgpt.com/test",
      secret: "whsec_" + btoa("x".repeat(32)),
    },
  };
  const push = (m, k = sim.hook) =>
    post(
      "/telegram",
      { update_id: m.message_id, message: m },
      { "X-Telegram-Bot-Api-Secret-Token": k },
    );
  return { sim, db, post, admin, action, pair, rpc, sub, push };
}
test("reject unauthenticated setup, foreign origin, guessable URLs", async (t) => {
  const { post, admin } = fixture(t);
  assert.equal((await admin("start", "wrong")).status, 401);
  assert.equal((await post("/setup", {})).status, 403);
  assert.equal((await post("/mcp/bad", {})).status, 403);
  assert.equal((await admin("x".repeat(1100))).status, 413);
});
test("never overwrite a bot with existing webhook, even at own URL", async (t) => {
  const { sim, admin } = fixture(t);
  for (const url of ["https://old.example/tg", host + "/telegram"]) {
    sim.url = url;
    assert.equal((await admin("start")).status, 502);
  }
  assert.equal(sim.changes, 0);
});
test("pairing expiry, false starts, conflicting owner", async (t) => {
  const { sim, db, action, admin } = fixture(t);
  const s = await action("start");
  db.get("cfg").until = 0;
  sim.updates = [
    {
      message: message(
        3,
        "/start " + new URL(s.link).searchParams.get("start"),
      ),
    },
  ];
  assert.equal((await admin("pair")).status, 502);
  const text = "/start " + db.get("cfg").nonce;
  sim.updates = [
    { message: message(4, text, 8) },
    { message: message(5, text, 9) },
  ];
  assert.equal((await admin("pair")).status, 502);
  assert.equal(db.get("cfg").owner, undefined);
});
test("reject invalid callback, failed handshake and late webhook conflict", async (t) => {
  const { pair, rpc, sub, sim, admin, db } = fixture(t);
  await pair();
  assert.ok(
    (
      await rpc("events/subscribe", {
        ...sub,
        delivery: {
          ...sub.delivery,
          url: "https://chatgpt.com.other.example/x",
        },
      })
    ).error,
  );
  sim.fail = true;
  assert.equal((await rpc("events/subscribe", sub)).error.code, -32015);
  assert.equal(db.has("sub"), false);
  sim.fail = false;
  await rpc("events/subscribe", sub);
  sim.url = "https://existing.example";
  assert.equal((await admin("activate")).status, 502);
  assert.equal(sim.changes, 0);
});
test("fresh install, discovery, subscribe, activate, text, retry, push, resume, repair, unsubscribe", async (t) => {
  const { pair, db, action, post, rpc, sub, sim, push } = fixture(t);
  const s = await pair();
  assert.ok(s.mcp);
  assert.equal(db.get("cfg").owner, "42");
  assert.equal((await post("/mcp/guess", {})).status, 404);
  assert.equal((await action("activate")).connected, false);
  assert.ok((await rpc("initialize")).result.capabilities.events);
  assert.equal((await rpc("events/list")).result.events[0].name, sub.name);
  assert.equal((await rpc("tools/list")).result.tools[0].name, "send_to_owner");
  const id = (await rpc("events/subscribe", sub)).result.id;
  assert.equal((await rpc("events/subscribe", sub)).result.id, id);
  const live = await action("activate");
  assert.ok(live.connected);
  assert.equal(sim.url, host + "/telegram");
  assert.equal((await push(message(3, "unauthorized"), "bad")).status, 403);
  for (const m of [
    message(2, "old"),
    message(4, "stranger", 9),
    { ...message(5, "group"), chat: { type: "group", id: 42 } },
  ])
    await push(m);
  assert.equal(sim.events.length, 0);
  const probe = message(6, "ping " + live.probe);
  sim.retry = true;
  await push(probe);
  await push(probe);
  assert.equal(sim.events.length, 2);
  assert.equal(sim.events[0].eventId, sim.events[1].eventId);
  const send = (text) =>
    rpc("tools/call", { name: "send_to_owner", arguments: { text } });
  await send("主动通知");
  assert.equal((await action("status")).verified, false);
  await send("pong " + live.probe);
  assert.equal(sim.sent[0].chat_id, "42");
  assert.ok((await action("start")).verified);
  sim.url = "";
  assert.equal((await action("start")).connected, false);
  await action("repair");
  assert.equal(sim.changes, 2);
  await rpc("events/unsubscribe", sub);
  assert.equal((await action("status")).subscribed, false);
  assert.equal((await push(message(7, "wait"))).status, 503);
});
test("Epops keeps same-chat quotes and rejects foreign quotes, Dotagram parses retry hints", () => {
  const m = message(12, "你好🍑");
  m.reply_to_message = message(11, "之前说过");
  const render = () =>
    inbound({ update_id: 55, message: m }, "42", 999).data.text;
  assert.match(render(), /之前说过/);
  m.reply_to_message.chat.id = 7;
  assert.doesNotMatch(render(), /之前说过/);
  assert.equal(retryDelay("3", 0), 3000);
});
