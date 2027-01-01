// A redirect could replay the POST at a different recipient. Never retry
// ambiguous delivery, including a timeout after the server accepted the body.
export async function deliver(webhook: string, payload: object) {
  const url = new URL(webhook);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("invalid_webhook");
  }
  const result = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!result.ok) throw new Error(`webhook_${result.status}`);
}
