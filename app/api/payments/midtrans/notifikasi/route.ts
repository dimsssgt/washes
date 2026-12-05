import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  const body = await req.json();
  const {
    order_id,
    status_code,
    gross_amount,
    signature_key,
    transaction_status,
    fraud_status,
  } = body;

  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serverKey || !supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Konfigurasi server belum lengkap." }, { status: 500 });
  }

  // 1. Pastikan notifikasi benar-benar dari Midtrans
  const hash = createHash("sha512")
    .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
    .digest("hex");
  if (hash !== signature_key) {
    return NextResponse.json({ error: "Signature tidak valid." }, { status: 401 });
  }

  // 2. Hanya pembayaran sukses yang dicatat
  const lunas =
    transaction_status === "settlement" ||
    (transaction_status === "capture" && fraud_status === "accept");
  if (!lunas) {
    return NextResponse.json({ ok: true, diabaikan: transaction_status });
  }

  // 3. order_id bisa berupa "LDY-008" atau "LDY-008-1796442166887"
  const m = String(order_id).match(/^(LDY-\d+)(?:-\d{10,})?$/);
  if (!m) {
    // Notifikasi uji dari Midtrans memakai order_id di luar format pesanan kita.
    return NextResponse.json({ ok: true, diabaikan: "order_id bukan pesanan" });
  }
  const kode = m[1];

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: pesanan } = await admin
    .from("pesanan")
    .select("id")
    .eq("kode", kode)
    .maybeSingle();
  if (!pesanan) {
    return NextResponse.json({ ok: true, diabaikan: "pesanan tidak ditemukan" });
  }

  // 4. Notifikasi bisa datang lebih dari sekali, jadi cek dulu
  const { data: sudah } = await admin
    .from("transaksi")
    .select("id")
    .eq("pesanan_id", pesanan.id)
    .maybeSingle();
  if (sudah) {
    return NextResponse.json({ ok: true, sudahTercatat: true });
  }

  const { error } = await admin.from("transaksi").insert({
    pesanan_id: pesanan.id,
    total: Math.round(Number(gross_amount)),
    metode: "QRIS",
    dibayar_at: new Date().toISOString(),
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}