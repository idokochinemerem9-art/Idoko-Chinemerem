import RazorpayCheckout from "react-native-razorpay";

type Order = { order_id: string; amount: number; currency: string; key_id: string };
type Result = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

export async function openCheckout(order: Order): Promise<Result> {
  const r = await RazorpayCheckout.open({
    key: order.key_id,
    order_id: order.order_id,
    amount: order.amount,
    currency: order.currency,
    name: "Hello Premium",
    description: "Monthly subscription",
  });
  return {
    razorpay_order_id: r.razorpay_order_id,
    razorpay_payment_id: r.razorpay_payment_id,
    razorpay_signature: r.razorpay_signature,
  };
}
