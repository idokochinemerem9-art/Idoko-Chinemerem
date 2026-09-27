import { apiFetch } from "@/src/api";
import { openCheckout } from "@/src/payments/checkout";

export async function payForPremium(): Promise<{ premium_until?: string }> {
  const order = await apiFetch<{ order_id: string; amount: number; currency: string; key_id: string }>(
    "/payments/order",
    { method: "POST", body: JSON.stringify({ product: "premium" }) },
  );
  const result = await openCheckout(order);
  const verified = await apiFetch<{ status: string; premium_until?: string }>(
    "/payments/verify",
    { method: "POST", body: JSON.stringify(result) },
  );
  return { premium_until: verified.premium_until };
}
