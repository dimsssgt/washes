import type { Metadata } from "next";
import KelolaClient from "@/components/admin/KelolaClient";
import { ambilHarga, ambilLayanan, ambilPengguna } from "@/lib/admin/data";

export const metadata: Metadata = { title: "Kelola — Admin Laundyku" };

export default async function HalamanKelola() {
  const [layanan, harga, pengguna] = await Promise.all([
    ambilLayanan(),
    ambilHarga(),
    ambilPengguna(),
  ]);
  return <KelolaClient layananAwal={layanan} hargaAwal={harga} penggunaAwal={pengguna} />;
}