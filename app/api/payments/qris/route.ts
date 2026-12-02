import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { kodePesanan, total } = await req.json();

  const auth = Buffer.from(process.env.MIDTRANS_SERVER_KEY + ":").toString("base64");

  const res = await fetch("https://api.sandbox.midtrans.com/v2/charge", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      payment_type: "qris",
      transaction_details: {
        order_id: kodePesanan,
        gross_amount: total,
      },
      qris: { acquirer: "gopay" },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return NextResponse.json({ error: data }, { status: 400 });
  }

  const qrUrl = data.actions?.find((a: any) => a.name === "generate-qr-code")?.url;

  return NextResponse.json({ qrUrl, expiry: data.expiry_time });
}