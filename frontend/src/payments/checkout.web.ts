// Web checkout via Razorpay checkout.js
type Order = { order_id: string; amount: number; currency: string; key_id: string };
type Result = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Checkout failed to load"));
    document.body.appendChild(s);
  });
}

export async function openCheckout(order: Order): Promise<Result> {
  await loadScript();
  return new Promise((resolve, reject) => {
    const rz = new (window as any).Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: "Hello Premium",
      description: "Monthly subscription",
      handler: (r: Result) => resolve(r),
    });
    rz.on("payment.failed", (e: any) => reject(new Error(e?.error?.description || "Payment failed")));
    rz.open();
  });
}
