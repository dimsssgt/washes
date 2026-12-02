import type { Metadata } from "next";
import RekapClient from "@/components/admin/RekapClient";
import { ambilPesananAktif, ambilTransaksi } from "@/lib/admin/data";

export const metadata: Metadata = { title: "Dashboard Admin — Laundyku" };

export default async function HalamanDashboardAdmin() {
  const [transaksi, pesananAktif] = await Promise.all([ambilTransaksi(), ambilPesananAktif()]);
  return <RekapClient transaksi={transaksi} pesananAktif={pesananAktif} />;
}