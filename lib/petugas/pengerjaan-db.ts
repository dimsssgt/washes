import { createClient } from "@/lib/supabase/server";
import type { Bagian, Jejak, PesananAlur } from "./alur";
import type { Tahap } from "./pengerjaan";

// Status yang menunggu tindakan tiap bagian (untuk antrian umum)
const STATUS_UNTUK_BAGIAN: Record<Bagian, string[]> = {
  front_office: ["masuk"],
  pencuci: ["ditimbang"],
  penyetrika: ["dicuci"],
};

// Pesanan yang sudah diterima front office dan menunggu penimbangan
const STATUS_MENUNGGU_TIMBANG = ["menunggu_jemput", "silahkan_ke_lokasi", "diterima"];

// Status yang ditampilkan di tabel "Proses pengerjaan"
const STATUS_AKTIF = ["ditimbang", "dicuci", "disetrika", "siap_diambil", "siap_diantar"];

// Bagian yang berhak menerima pesanan dari status sekarang
const BAGIAN_PENERIMA: Record<string, Bagian> = {
  ditimbang: "pencuci",
  dicuci: "penyetrika",
  disetrika: "front_office",
};

// Nama status di database dipetakan ke nama tahap yang dipakai aplikasi
const KE_TAHAP_APLIKASI: Record<string, string> = {
  masuk: "masuk",
  menunggu_jemput: "masuk",
  silahkan_ke_lokasi: "masuk",
  diterima: "masuk",
  ditimbang: "ditimbang",
  dicuci: "dicuci",
  disetrika: "disetrika",
  siap_diambil: "siap",
  siap_diantar: "siap",
  selesai: "selesai",
};

/** Status berikutnya setelah sebuah bagian selesai mengerjakan pesanan. */
function tujuanBerikutnya(status: string, antarJemput: boolean): string | null {
  if (status === "ditimbang") return "dicuci";
  if (status === "dicuci") return "disetrika";
  if (status === "disetrika") return antarJemput ? "siap_diantar" : "siap_diambil";
  return null;
}

export async function ambilAntrianBagian(bagian: Bagian) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pesanan")
    .select("kode, status, layanan:layanan_id(kode), waktu:waktu_cuci_id(nama), profil:pelanggan_id(nama)")
    .in("status", STATUS_UNTUK_BAGIAN[bagian])
    .order("dibuat_at", { ascending: true });

  if (error || !data) return [];
  return data;
}

/** Pesanan yang sudah diterima dan siap ditimbang di outlet. */
export async function ambilMenungguTimbang() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pesanan")
    .select(
      "kode, status, metode_serah, layanan:layanan_id(kode), waktu:waktu_cuci_id(nama), profil:pelanggan_id(nama)"
    )
    .in("status", STATUS_MENUNGGU_TIMBANG)
    .order("dibuat_at", { ascending: true });

  if (error || !data) return [];
  return data;
}

/**
 * Tombol "Terima" di antrian masuk. Tidak menimbang.
 * Antar jemput -> menunggu_jemput. Drop mandiri -> silahkan_ke_lokasi.
 */
export async function terimaPesananMasuk(kode: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, pesan: "Sesi habis." };

  const { data: pesanan } = await supabase
    .from("pesanan")
    .select("id, status, metode_serah")
    .eq("kode", kode)
    .single();
  if (!pesanan) return { ok: false as const, pesan: "Pesanan tidak ditemukan." };
  if (pesanan.status !== "masuk") {
    return { ok: false as const, pesan: "Pesanan ini sudah diterima sebelumnya." };
  }

  const ke = pesanan.metode_serah === "diantar" ? "menunggu_jemput" : "silahkan_ke_lokasi";

  const { error } = await supabase.from("pesanan").update({ status: ke }).eq("id", pesanan.id);
  if (error) return { ok: false as const, pesan: error.message };

  return { ok: true as const, ke };
}

export async function catatSerahTerima(params: {
  kode: string;
  bagian: Bagian;
  jumlahDihitung: number;
  catatan: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, pesan: "Sesi habis." };

  const { data: pesanan } = await supabase
    .from("pesanan")
    .select("id, status, metode_serah")
    .eq("kode", params.kode)
    .single();
  if (!pesanan) return { ok: false as const, pesan: "Pesanan tidak ditemukan." };

  const ke = tujuanBerikutnya(pesanan.status, pesanan.metode_serah === "diantar");
  if (!ke) return { ok: false as const, pesan: "Status ini tidak bisa diterima lagi." };

  if (BAGIAN_PENERIMA[pesanan.status] !== params.bagian) {
    return { ok: false as const, pesan: "Pesanan ini bukan giliran bagian Anda." };
  }

  const { data: penimbangan } = await supabase
    .from("penimbangan")
    .select("jumlah_item")
    .eq("pesanan_id", pesanan.id)
    .single();
  const tercatat = penimbangan?.jumlah_item ?? 0;
  const sesuai = params.jumlahDihitung === tercatat;

  if (!sesuai && params.catatan.trim() === "") {
    return { ok: false as const, pesan: "Jumlah tidak sama. Isi catatan selisih." };
  }

  const { error: e1 } = await supabase.from("serah_terima").insert({
    pesanan_id: pesanan.id,
    jenis: "serah_terima",
    bagian: params.bagian,
    petugas_id: user.id,
    ke_status: ke,
    jumlah_tercatat: tercatat,
    jumlah_dihitung: params.jumlahDihitung,
    catatan: params.catatan.trim(),
  });
  if (e1) return { ok: false as const, pesan: e1.message };

  // Trigger pesanan_jaga_status akan menolak jika langkah tidak sah
  const { error: e2 } = await supabase.from("pesanan").update({ status: ke }).eq("id", pesanan.id);
  if (e2) return { ok: false as const, pesan: e2.message };

  return { ok: true as const };
}

export async function ambilPesananAktif(): Promise<PesananAlur[]> {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("pesanan")
    .select(`
      id, kode, status, metode_serah, penerima, selesai_at,
      layanan:layanan_id(kode, nama),
      profil:pelanggan_id(nama),
      penimbangan(jumlah_item, subtotal, berat_kg),
      serah_terima(jenis, bagian, petugas:petugas_id(nama), waktu, ke_status,
                   jumlah_tercatat, jumlah_dihitung, catatan,
                   verifikasi_oleh, verifikasi_at, verifikasi_catatan, jumlah_acuan_baru)
    `)
    .in("status", STATUS_AKTIF)
    .order("dibuat_at", { ascending: true });

  if (error || !rows) return [];

  return rows.map((r: any) => {
    const tim = r.penimbangan?.[0] ?? r.penimbangan ?? {};
    const jumlahAcuan = tim.jumlah_item ?? 0;
    const jejak: Jejak[] = (r.serah_terima ?? []).map((s: any, i: number) => ({
      id: `${r.kode}-${i}`,
      jenis: s.jenis,
      bagian: s.bagian,
      petugas: s.petugas?.nama ?? "-",
      waktu: s.waktu,
      ke: KE_TAHAP_APLIKASI[s.ke_status] ?? s.ke_status,
      jumlahTercatat: s.jumlah_tercatat,
      jumlahDihitung: s.jumlah_dihitung,
      sesuai: s.jumlah_tercatat === s.jumlah_dihitung,
      catatan: s.catatan ?? "",
      verifikasi: s.verifikasi_at
        ? {
            petugas: s.verifikasi_oleh ?? "-",
            waktu: s.verifikasi_at,
            catatan: s.verifikasi_catatan ?? "",
            jumlahAcuanBaru: s.jumlah_acuan_baru ?? 0,
          }
        : null,
    }));
    return {
      kode: r.kode,
      pelanggan: r.profil?.nama ?? "-",
      layanan: r.layanan?.kode ?? "kiloan",
      beratJumlah: tim.berat_kg ? `${tim.berat_kg} kg · ${jumlahAcuan} pcs` : `${jumlahAcuan} pcs`,
      tahap: (KE_TAHAP_APLIKASI[r.status] ?? r.status) as Tahap,
      metodeSerah: r.metode_serah === "diantar" ? "Diantar" : "Ambil sendiri",
      total: tim.subtotal ?? 0,
      lunas: false,
      metodeBayar: null,
      penerima: r.penerima ?? null,
      jumlahAcuan,
      diserahkanPada: r.selesai_at ?? null,
      jejak,
    } as unknown as PesananAlur;
  });
}

export async function terimaPenimbangan(params: {
  kode: string;
  beratKg: number | null;
  jumlahItem: number;
  hargaSatuan: number;
  subtotal: number;
  catatanKondisi: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, pesan: "Sesi habis." };

  const { data: pesanan } = await supabase
    .from("pesanan")
    .select("id, status")
    .eq("kode", params.kode)
    .single();
  if (!pesanan) return { ok: false as const, pesan: "Pesanan tidak ditemukan." };
  if (!STATUS_MENUNGGU_TIMBANG.includes(pesanan.status)) {
    return { ok: false as const, pesan: "Pesanan ini belum siap ditimbang atau sudah ditimbang." };
  }

  // 1. Catat penimbangan
  const { error: e1 } = await supabase.from("penimbangan").insert({
    pesanan_id: pesanan.id,
    berat_kg: params.beratKg,
    jumlah_item: params.jumlahItem,
    harga_satuan: params.hargaSatuan,
    subtotal: params.subtotal,
    catatan_kondisi: params.catatanKondisi,
    ditimbang_oleh: user.id,
  });
  if (e1) return { ok: false as const, pesan: e1.message };

  // 2. Catat jejak penerimaan (diminta trigger sebelum status berubah)
  const { error: e2 } = await supabase.from("serah_terima").insert({
    pesanan_id: pesanan.id,
    jenis: "penerimaan",
    bagian: "front_office",
    petugas_id: user.id,
    ke_status: "ditimbang",
    jumlah_tercatat: params.jumlahItem,
    jumlah_dihitung: params.jumlahItem,
    catatan: params.catatanKondisi,
  });
  if (e2) return { ok: false as const, pesan: e2.message };

  // 3. Majukan status
  const { error: e3 } = await supabase.from("pesanan").update({ status: "ditimbang" }).eq("id", pesanan.id);
  if (e3) return { ok: false as const, pesan: e3.message };

  return { ok: true as const };
}