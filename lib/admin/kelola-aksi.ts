"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function aksiSimpanLayanan(
  id: string,
  data: { nama: string; deskripsi: string; aktif: boolean },
) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("layanan")
    .update({ nama: data.nama.trim(), deskripsi: data.deskripsi.trim(), aktif: data.aktif })
    .eq("id", id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}

export async function aksiNonaktifkanLayanan(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("layanan").update({ aktif: false }).eq("id", id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}

/** Harga kiloan. Durasi waktu cuci dipetakan ke kolom: 72 jam = reguler, 24 = 1 hari, 6 = express, 3 = quick. */
export async function aksiSimpanHarga(
  layananId: string,
  h: { reguler: number; oneDay: number | null; express: number | null; quick: number | null },
) {
  const supabase = await createClient();
  const { data: waktu, error: eWaktu } = await supabase
    .from("waktu_cuci")
    .select("id, durasi_jam");
  if (eWaktu || !waktu) return { ok: false as const, pesan: "Daftar waktu cuci gagal dibaca." };

  const peta: Record<number, number | null> = { 72: h.reguler, 24: h.oneDay, 6: h.express, 3: h.quick };

  for (const w of waktu) {
    const nilai = peta[w.durasi_jam];
    if (nilai == null) continue;

    const { error } = await supabase
      .from("harga")
      .update({ harga: nilai, diperbarui_at: new Date().toISOString() })
      .eq("layanan_id", layananId)
      .eq("waktu_cuci_id", w.id);
    if (error) return { ok: false as const, pesan: error.message };
  }

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}

export async function aksiSimpanPengguna(
  id: string,
  data: {
    nama: string;
    peran: "admin" | "petugas" | "pelanggan";
    aktif: boolean;
    bagian: "front_office" | "pencuci" | "penyetrika" | null;
  },
) {
  if (data.peran === "petugas" && !data.bagian) {
    return { ok: false as const, pesan: "Bagian wajib dipilih untuk petugas." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      nama: data.nama.trim(),
      peran: data.peran,
      aktif: data.aktif,
      bagian: data.peran === "petugas" ? data.bagian : null,
    })
    .eq("id", id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}

export async function aksiNonaktifkanPengguna(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ aktif: false }).eq("id", id);
  if (error) return { ok: false as const, pesan: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true as const };
}