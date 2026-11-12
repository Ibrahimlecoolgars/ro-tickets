import { createHmac } from "node:crypto";

const WAVE_CHECKOUT_API = "https://api.wave.com/v1/checkout/sessions";

export async function refundWaveCheckout(
  sessionId,
  { apiKey, signingSecret, fetchImpl = fetch },
) {
  if (!apiKey) throw new Error("WAVE_API_KEY is not configured.");
  if (typeof sessionId !== "string" || !/^cos-[a-zA-Z0-9]+$/.test(sessionId)) {
    throw new Error("Invalid Wave checkout session reference.");
  }

  const headers = { Authorization: `Bearer ${apiKey}` };
  if (signingSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", signingSecret)
      .update(String(timestamp))
      .digest("hex");
    headers["Wave-Signature"] = `t=${timestamp},v1=${signature}`;
  }

  const response = await fetchImpl(
    `${WAVE_CHECKOUT_API}/${encodeURIComponent(sessionId)}/refund`,
    { method: "POST", headers, signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok) {
    throw new Error(`Wave refund failed (${response.status}).`);
  }
  return { refunded: true, providerReference: sessionId };
}
