"use client";

import type { PesananMasuk } from "@/lib/petugas/types";
import { usePetugas } from "./PetugasProvider";

interface Props {
  daftar: PesananMasuk[];
  onTerima: (p: PesananMasuk) => void;
}

export default function TabelPesananMasuk({ daftar, onTerima }: Props) {
  const { terimaMasuk } = usePetugas();

  if (daftar.length === 0) {
    return <p className="pt-kosong">Tidak ada pesanan yang perlu diterima.</p>;
  }

  async function klik(p: PesananMasuk) {
    // Pesanan baru: cukup terima, status langsung berpindah tanpa penimbangan.
    if (p.status === "masuk") {
      const galat = await terimaMasuk(p.kode);
      if (galat) alert(galat);
      return;
    }
    // Pesanan yang sudah diterima (menunggu jemput atau menunggu ke outlet): buka popup penimbangan.
    onTerima(p);
  }

  return (
    <div className="pt-gulung">
      <table>
        <thead>
          <tr>
            <th>Kode</th>
            <th>Pelanggan</th>
            <th>No. WA</th>
            <th>Layanan</th>
            <th>Waktu cuci</th>
            <th>Jam jemput</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {daftar.map((p) => {
            const baru = p.status === "masuk";
            return (
              <tr key={p.kode}>
                <td>{p.kode}</td>
                <td>{p.pelanggan}</td>
                <td>{p.noWa}</td>
                <td>{p.layanan}</td>
                <td>{p.waktuCuci}</td>
                <td>{p.jamJemput}</td>
                <td>
                  <button
                    type="button"
                    className="btn y s"
                    onClick={() => klik(p)}
                    aria-label={`${baru ? "Terima" : "Timbang"} pesanan ${p.kode}`}
                  >
                    {baru ? "Terima" : "Timbang"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}