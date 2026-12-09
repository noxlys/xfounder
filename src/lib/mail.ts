export async function sendMail(to: string, subject: string, content: string, deliveryKey?: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json",
      ...(deliveryKey ? { "Idempotency-Key": deliveryKey } : {}),
    },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text: content }),
  });
  if (!response.ok) throw new Error(`Email delivery returned HTTP ${response.status}`);
}
