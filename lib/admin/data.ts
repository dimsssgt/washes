import { createClient } from "@/lib/supabase/server";
import type { ItemNota, MetodeBayar, PesananAktif, StatusPesanan, Transaksi } from "./types";

const ZONA = "Asia/Jakarta";

/** Format "YYYY-MM-DDTHH:mm" dalam zona Jakarta, sesuai tipe di types.ts. */
function waktuLokal(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("sv-SE", { timeZone: ZONA }).replace(" ", "T").slice(0, 16);
}

/** Relasi satu-ke-satu bisa berupa objek atau array, tergantung dari Supabase. */
function satu<T>(v: T | T[] | null | undefined): T | undefined {
  if (Array.isArray(v)) return v[0];
  return v ?? undefined;
}

// Status database dipetakan ke status yang dikenal dashboard admin.
const STATUS_TAMPIL: Record<string, StatusPesanan> = {
  masuk: "Diterima",
  menunggu_jemput: "Diterima",
  silahkan_ke_lokasi: "Diterima",
  diterima: "Diterima",
  ditimbang: "Diterima",
  dicuci: "Dicuci",
  disetrika: "Disetrika",
  siap_diambil: "Siap diambil",
  siap_diantar: "Siap diambil",
};

export async function ambilTransaksi(): Promise<Transaksi[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transaksi")
    .select("total, metode, dibayar_at, pesanan:pesanan_id(kode, layanan:layanan_id(nama), profil:pelanggan_id(nama))")
    .order("dibayar_at", { ascending: false });

  if (error || !data) return [];

  return data.map((t: any) => {
    const p = satu(t.pesanan);
    return {
      kode: p?.kode ?? "-",
      pelanggan: satu(p?.profil)?.nama ?? "-",
      kategori: satu(p?.layanan)?.nama ?? "-",
      total: t.total ?? 0,
      pembayaran: (t.metode === "QRIS" ? "QRIS" : "Tunai") as MetodeBayar,
      selesai: waktuLokal(t.dibayar_at),
    };
  });
}

export async function ambilPesananAktif(): Promise<PesananAktif[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pesanan")
    .select(`
      kode, status, dibuat_at, catatan,
      layanan:layanan_id(nama),
      waktu:waktu_cuci_id(nama, durasi_jam),
      profil:pelanggan_id(nama),
      penimbangan(berat_kg, jumlah_item, harga_satuan)
    `)
    .not("status", "in", "(selesai,dibatalkan)")
    .order("dibuat_at", { ascending: true });

  if (error || !data) return [];

  return data.map((r: any) => {
    const layanan = satu(r.layanan)?.nama ?? "Layanan";
    const waktu = satu(r.waktu);
    const tim = satu(r.penimbangan);

    const estimasi =
      r.dibuat_at && waktu?.durasi_jam
        ? waktuLokal(new Date(new Date(r.dibuat_at).getTime() + waktu.durasi_jam * 3600_000).toISOString())
        : "";

    const items: ItemNota[] = tim
      ? [
          {
            id: `${r.kode}-1`,
            nama: `${layanan}${waktu ? ` · ${waktu.nama}` : ""}`,
            jumlah: tim.berat_kg ?? tim.jumlah_item ?? 0,
            satuan: tim.berat_kg ? "kg" : "pcs",
            harga: tim.harga_satuan ?? 0,
          },
        ]
      : [];

    return {
      kode: r.kode,
      pelanggan: satu(r.profil)?.nama ?? "-",
      masuk: waktuLokal(r.dibuat_at),
      estimasi,
      status: STATUS_TAMPIL[r.status] ?? "Diterima",
      catatan: r.catatan ?? "",
      items,
    };
  });
}

export async function hitungTransaksi(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("transaksi")
    .select("id", { count: "exact", head: true });
  return count ?? 0;
}