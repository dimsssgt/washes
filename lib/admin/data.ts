import { createClient } from "@/lib/supabase/server";
import type { Harga, ItemNota, Layanan, MetodeBayar, PesananAktif, Pengguna, StatusPesanan, Transaksi } from "./types";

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

// ---------- Kelola ----------

export async function ambilLayanan(): Promise<Layanan[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("layanan")
    .select("id, nama, deskripsi, aktif")
    .order("nama", { ascending: true });

  if (error || !data) return [];
  return data.map((l: any) => ({
    id: l.id,
    nama: l.nama,
    deskripsi: l.deskripsi ?? "",
    aktif: l.aktif,
  }));
}

/** Harga kiloan per layanan. Satuan dan linen belum punya baris di sini. */
export async function ambilHarga(): Promise<Harga[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("harga")
    .select("harga, satuan, layanan:layanan_id(id, nama), waktu:waktu_cuci_id(durasi_jam)");

  if (error || !data) return [];

  const per = new Map<string, Harga>();
  for (const r of data as any[]) {
    const l = satu(r.layanan);
    const w = satu(r.waktu);
    if (!l || !w) continue;

    const h =
      per.get(l.id) ?? {
        id: l.id,
        layanan: l.nama,
        satuan: r.satuan ?? "",
        reguler: 0,
        oneDay: null,
        express: null,
        quick: null,
      };

    if (w.durasi_jam === 72) h.reguler = r.harga;
    if (w.durasi_jam === 24) h.oneDay = r.harga;
    if (w.durasi_jam === 6) h.express = r.harga;
    if (w.durasi_jam === 3) h.quick = r.harga;

    per.set(l.id, h);
  }
  return Array.from(per.values());
}

const PERAN_TAMPIL: Record<string, Pengguna["peran"]> = {
  admin: "Admin",
  petugas: "Petugas",
  pelanggan: "Pelanggan",
};

export async function ambilPengguna(): Promise<Pengguna[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nama, email, peran, aktif, bagian")
    .order("dibuat_at", { ascending: true });

  if (error || !data) return [];
  return data.map((p: any) => ({
    id: p.id,
    nama: p.nama ?? "-",
    email: p.email ?? "",
    peran: PERAN_TAMPIL[p.peran] ?? "Pelanggan",
    aktif: p.aktif,
    bagian: p.bagian ?? null,
  }));
}