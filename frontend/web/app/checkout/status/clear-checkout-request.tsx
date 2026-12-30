"use client";

import { useEffect } from "react";

export function ClearCheckoutRequest({ eventSlug }: { eventSlug: string | null }) {
  useEffect(() => {
    if (eventSlug) localStorage.removeItem(`ro-tickets-checkout-${eventSlug}`);
  }, [eventSlug]);

  return null;
}
