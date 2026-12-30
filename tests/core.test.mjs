import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { inbound, send, deliver, verify } from "../core.mjs";
const env = { OWNER: "42", TOKEN: "fake" };
const m = {
  from: { id: 42, is_bot: false },
  chat: { id: 42, type: "private" },
  message_id: 4,
  text: "你好🍑",
  date: 1800000000,
};
const parse = (patch) =>
  inbound({ message: { ...m, ...patch }, update_id: 45 }, env.OWNER);
const host = "example.invalid",
  sub = {
    url: "https://" + host + "/test",
    secret: "whsec_" + Buffer.alloc(32).toString("base64"),
    id: "s",
  };
test("private owner only", () => {
  for (const patch of [
    { from: { id: 43, is_bot: false } },
    { chat: { type: "group", id: 42 } },
    { chat: { type: "private", id: 43 } },
    { from: { id: 42, is_bot: true } },
    { text: null },
  ])
    assert.equal(parse(patch), null);
  assert.equal(parse({}).data.text, m.text);
});
async function receiver(url, { headers: h, body }) {
  const sig = createHmac("sha256", Buffer.alloc(32))
    .update([h["webhook-id"], h["webhook-timestamp"], body].join("."))
    .digest("base64");
  assert.equal(h["webhook-signature"], "v1," + sig);
  return Response.json(JSON.parse(body));
}
test("challenge and incorrect echo", async () => {
  assert.ok(await verify(sub, host, receiver));
  assert.equal(
    await verify(sub, host, async () => Response.json({ challenge: "wrong" })),
    false,
  );
});
test("signed delivery and stable retry id", async () => {
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await (await deliver(sub, parse({}), host, receiver)).json()).eventId,
      "tg_45",
    );
});
test("deny unapproved callback", () =>
  assert.rejects(
    verify({ ...sub, url: "https://127.0.0.1/" }, host, receiver),
  ));
test("reply and proactive push", async () => {
  for (const text of ["收到", "早上好"])
    await send({ text }, env, async (url, o) => {
      assert.equal(url, "https://api.telegram.org/botfake/sendMessage");
      assert.equal(JSON.parse(o.body).chat_id, "42");
      assert.equal(JSON.parse(o.body).text, text);
      return Response.json({ ok: true });
    });
});
test("no alternate recipient", () =>
  assert.rejects(send({ text: "hi", chat_id: 99 }, env, receiver)));
test("surface Telegram rejection", () =>
  assert.rejects(
    send({ text: "hi" }, env, async () => Response.json({ ok: false })),
  ));
