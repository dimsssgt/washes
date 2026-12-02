"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { DataInputManual } from "./FormInputManual";
import {
  keRiwayat,
  serahTerima,
  serahkanKePelanggan,
  verifikasiSelisih,
  type Bagian,
  type PesananAlur,
} from "@/lib/petugas/alur";
import type { RiwayatPenyerahan } from "@/lib/petugas/riwayat";
import type { MetodeBayar } from "@/lib/petugas/pengerjaan";
import type { HasilPenimbangan, PesananMasuk } from "@/lib/petugas/types";
import { aksiTerimaMasuk, aksiTerimaPenimbangan } from "@/lib/petugas/aksi";

interface Pengguna {
  nama: string;
  bagian: Bagian;
}

interface Nilai {
  pengguna: Pengguna;
  antrian: PesananMasuk[];
  kerja: PesananAlur[];
  riwayatBaru: RiwayatPenyerahan[];
  tambahManual: (data: DataInputManual) => void;
  /** Menimbang di outlet. Hasilnya datang dari server lewat revalidasi. */
  terimaPesanan: (p: PesananMasuk, h: HasilPenimbangan) => void;
  /** Menerima pesanan baru tanpa penimbangan. Mengembalikan teks galat, atau null kalau berhasil. */
  terimaMasuk: (kode: string) => Promise<string | null>;
  /** Mengembalikan teks galat, atau null kalau berhasil. */
  hitungSerahTerima: (kode: string, jumlahDihitung: number, catatan: string) => string | null;
  verifikasi: (kode: string, jejakId: string, catatan: string, jumlahAcuanBaru: number) => string | null;
  serahkan: (
    kode: string,
    d: { penerima: string; metodeBayar: MetodeBayar | null; jumlahDiserahkan: number; catatan: string },
  ) => string | null;
}

const Konteks = createContext<Nilai | null>(null);

const idBaru = () => `j-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function nomorTerbesar(kode: string[]): number {
  return kode.reduce((maks, k) => {
    const m = /LDY-(\d+)/.exec(k);
    return m ? Math.max(maks, Number(m[1])) : maks;
  }, 0);
}

/**
 * Satu sumber data untuk seluruh halaman petugas.
 * `pengguna` berasal dari layout yang sudah memeriksa login dan peran di server.
 * Fungsi timbang dan terima sudah tersambung ke server. Fungsi serah-terima,
 * verifikasi, dan serah ke pelanggan masih lokal dan menunggu giliran berikutnya.
 */
export function PetugasProvider({
  pengguna,
  antrianAwal,
  kerjaAwal,
  children,
}: {
  pengguna: Pengguna;
  antrianAwal: PesananMasuk[];
  kerjaAwal: PesananAlur[];
  children: ReactNode;
}) {
  const [antrian, setAntrian] = useState<PesananMasuk[]>(antrianAwal);
  const [kerja, setKerja] = useState<PesananAlur[]>(kerjaAwal);
  const [nomorTerakhir, setNomorTerakhir] = useState(() =>
    nomorTerbesar([...antrianAwal.map((p) => p.kode), ...kerjaAwal.map((p) => p.kode)]),
  );

  // Setelah server action selesai, layout dibaca ulang. Data baru dari server harus masuk ke state.
  useEffect(() => {
    setAntrian(antrianAwal);
  }, [antrianAwal]);

  useEffect(() => {
    setKerja(kerjaAwal);
  }, [kerjaAwal]);

  const tambahManual = useCallback(
    (data: DataInputManual) => {
      const nomor = nomorTerakhir + 1;
      setNomorTerakhir(nomor);
      // TODO (Supabase): simpan pesanan manual ke database.
      setAntrian((a) => [
        ...a,
        {
          kode: `LDY-${String(nomor).padStart(3, "0")}`,
          pelanggan: data.nama,
          noWa: data.noWa,
          alamatJemput: "—",
          layanan: data.layanan,
          waktuCuci: data.waktuCuci,
          jamJemput: "—",
          catatan: "Input manual petugas.",
        },
      ]);
    },
    [nomorTerakhir],
  );

  const terimaPesanan = useCallback((p: PesananMasuk, h: HasilPenimbangan) => {
    void (async () => {
      const hasil = await aksiTerimaPenimbangan({
        kode: p.kode,
        beratKg: h.beratKg,
        jumlahItem: h.jumlahItem,
        hargaSatuan: h.hargaSatuan,
        subtotal: h.subtotal,
        catatanKondisi: h.catatanKondisi,
      });
      if (!hasil.ok) alert(hasil.pesan);
    })();
  }, []);

  const terimaMasuk = useCallback(async (kode: string): Promise<string | null> => {
    const hasil = await aksiTerimaMasuk(kode);
    return hasil.ok ? null : hasil.pesan;
  }, []);

  function terapkan(kode: string, hitung: (p: PesananAlur) => ReturnType<typeof serahTerima>): string | null {
    const p = kerja.find((x) => x.kode === kode);
    if (!p) return "Pesanan tidak ditemukan.";
    const hasil = hitung(p);
    if ("galat" in hasil) return hasil.galat;
    setKerja((k) => k.map((x) => (x.kode === kode ? hasil.pesanan : x)));
    return null;
  }

  const nilai: Nilai = {
    pengguna,
    antrian,
    kerja,
    riwayatBaru: kerja.map(keRiwayat).filter((r): r is RiwayatPenyerahan => r !== null),
    tambahManual,
    terimaPesanan,
    terimaMasuk,
    // TODO (Supabase): tiga fungsi berikut menjadi server action yang menulis jejak dan memperbarui status.
    hitungSerahTerima: (kode, jumlahDihitung, catatan) =>
      terapkan(kode, (p) =>
        serahTerima(p, { petugas: pengguna.nama, bagian: pengguna.bagian, jumlahDihitung, catatan }, new Date().toISOString(), idBaru()),
      ),
    verifikasi: (kode, jejakId, catatan, jumlahAcuanBaru) =>
      terapkan(kode, (p) =>
        verifikasiSelisih(p, jejakId, { petugas: pengguna.nama, bagian: pengguna.bagian, catatan, jumlahAcuanBaru }, new Date().toISOString()),
      ),
    serahkan: (kode, d) =>
      terapkan(kode, (p) =>
        serahkanKePelanggan(p, { petugas: pengguna.nama, bagian: pengguna.bagian, ...d }, new Date().toISOString(), idBaru()),
      ),
  };

  const nilaiStabil = useMemo(() => nilai, [nilai]);
  return <Konteks.Provider value={nilaiStabil}>{children}</Konteks.Provider>;
}

export function usePetugas(): Nilai {
  const nilai = useContext(Konteks);
  if (!nilai) throw new Error("usePetugas harus dipakai di dalam PetugasProvider.");
  return nilai;
}