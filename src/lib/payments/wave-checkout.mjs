const CHECKOUT_API = "https://api.wave.com/v1/checkout/sessions";

function getCheckoutUrl(value) {
  if (!value || typeof value !== "object") return null;
  const session = value;
  if (
    typeof session.id !== "string" ||
    !/^cos-[a-zA-Z0-9]+$/.test(session.id) ||
    typeof session.wave_launch_url !== "string"
  ) {
    return null;
  }
  const url = new URL(session.wave_launch_url);
  if (url.protocol !== "https:" || url.hostname !== "pay.wave.com") return null;
  return { providerReference: session.id, checkoutUrl: session.wave_launch_url };
}

function matchesExpectedPayment(session, amount, currency) {
  return (
    Number(session.amount) === amount &&
    session.currency === currency &&
    session.client_reference !== undefined
  );
}

export async function initiateOrRecoverWaveCheckout(
  input,
  { apiKey, fetchImpl = fetch },
) {
  if (!apiKey) throw new Error("Wave API key is missing.");
  const searchUrl = new URL(`${CHECKOUT_API}/search`);
  searchUrl.searchParams.set("client_reference", input.orderId);

  // Resolve a previous timed-out POST before creating another provider session.
  const searchResponse = await fetchImpl(searchUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!searchResponse.ok) {
    throw new Error(`Wave could not reconcile the checkout (${searchResponse.status}).`);
  }
  const searchBody = await searchResponse.json();
  if (!searchBody || !Array.isArray(searchBody.result)) {
    throw new Error("Wave checkout search response is invalid.");
  }

  const matches = searchBody.result.filter(
    (session) => session?.client_reference === input.orderId,
  );
  if (matches.length > 0) {
    const matchingPayment = matches.find((session) =>
      matchesExpectedPayment(session, input.amount, input.currency),
    );
    if (!matchingPayment) {
      throw new Error("Wave found a checkout with a different amount or currency.");
    }
    const recovered = getCheckoutUrl(matchingPayment);
    if (!recovered) throw new Error("Wave returned an invalid checkout session.");
    return recovered;
  }

  const response = await fetchImpl(CHECKOUT_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: String(input.amount),
      currency: input.currency,
      client_reference: input.orderId,
      success_url: input.returnUrl,
      error_url: input.returnUrl,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Wave Checkout rejected the request (${response.status}).`);
  }

  const session = await response.json();
  if (
    !session ||
    session.client_reference !== input.orderId ||
    !matchesExpectedPayment(session, input.amount, input.currency)
  ) {
    throw new Error("Wave checkout response does not match the order.");
  }
  const created = getCheckoutUrl(session);
  if (!created) throw new Error("Wave returned an invalid checkout URL.");
  return created;
}
