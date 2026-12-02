import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { kodePesanan, total } = await req.json();

  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) {
    return NextResponse.json(
      { error: "MIDTRANS_SERVER_KEY belum diatur di .env.local." },
      { status: 500 },
    );
  }

  const jumlah = Math.round(Number(total));
  if (!kodePesanan || !Number.isFinite(jumlah) || jumlah <= 0) {
    return NextResponse.json({ error: "Total tagihan tidak valid." }, { status: 400 });
  }

  // Midtrans menolak order_id yang sudah pernah dipakai, jadi setiap percobaan
  // diberi akhiran waktu supaya unik.
  const orderId = `${kodePesanan}-${Date.now()}`;

  const auth = Buffer.from(`${serverKey}:`).toString("base64");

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
        order_id: orderId,
        gross_amount: jumlah,
      },
      qris: { acquirer: "gopay" },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return NextResponse.json(
      { error: data.status_message ?? "Midtrans menolak permintaan.", detail: data },
      { status: 400 },
    );
  }

  const qrUrl = data.actions?.find((a: any) => a.name === "generate-qr-code")?.url;

  return NextResponse.json({ qrUrl, expiry: data.expiry_time, orderId });
}