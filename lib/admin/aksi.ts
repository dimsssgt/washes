"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function aksiUbahMetodeBayar(kode: string, metode: "Tunai" | "QRIS") {
  const supabase = await createClient();
  const { data: pesanan } = await supabase
    .from("pesanan")
    .select("id")
    .eq("kode", kode)
    .single();
  if (!pesanan) return { ok: false as const, pesan: "Pesanan tidak ditemukan." };

  const { error } = await supabase
    .from("transaksi")
    .update({ metode })
    .eq("pesanan_id", pesanan.id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}

export async function aksiHapusTransaksi(kode: string) {
  const supabase = await createClient();
  const { data: pesanan } = await supabase
    .from("pesanan")
    .select("id")
    .eq("kode", kode)
    .single();
  if (!pesanan) return { ok: false as const, pesan: "Pesanan tidak ditemukan." };

  const { error } = await supabase
    .from("transaksi")
    .delete()
    .eq("pesanan_id", pesanan.id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}