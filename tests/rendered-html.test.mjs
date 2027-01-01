import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${path}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders production homepage without preview metadata", async () => {
  const response = await render("/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /codex-preview/i);
  assert.match(html, /Force Team/i);
  assert.match(html, /Политика конфиденциальности/i);
});

test("renders privacy and consent pages", async () => {
  for (const path of ["/privacy", "/consent"]) {
    const response = await render(path);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /персональн/i);
  }
});

test("the public demo neither collects nor accepts leads", async () => {
  const html = await (await render("/")).text();
  assert.match(html, /Запись отключена/);
  assert.doesNotMatch(html, /<input[^>]+name="(?:athleteName|athleteAge|parentName|phone)"/i);
  const { default: worker } = await import("../dist/server/index.js");
  const response = await worker.fetch(new Request("http://localhost/api/lead", {
    method: "POST", headers: { origin: "http://localhost" }, body: "{}",
  }), {}, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "demo_only");
});

test("delivery uses one HTTPS POST without redirects or retries", async (t) => {
  const { deliver } = await import("../app/api/lead/deliver.ts");
  const calls = [];
  const endpoint = "https://receiver.invalid/";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url.href);
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.body, "{}");
    assert.ok(options.signal instanceof AbortSignal);
    if (calls.length === 1) return new Response(null, { status: 201 });
    if (calls.length === 2) return new Response(null, { status: 502 });
    throw new DOMException("timeout", "TimeoutError");
  });
  await assert.rejects(deliver("http://receiver.invalid/", {}), /invalid_webhook/);
  await deliver(endpoint, {});
  await assert.rejects(deliver(endpoint, {}), /webhook_502/);
  await assert.rejects(deliver(endpoint, {}), { name: "TimeoutError" });
  assert.deepEqual(calls, [endpoint, endpoint, endpoint]);
});
