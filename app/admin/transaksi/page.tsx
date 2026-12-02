import type { Metadata } from "next";
import TransaksiClient from "@/components/admin/TransaksiClient";
import { ambilTransaksi } from "@/lib/admin/data";

export const metadata: Metadata = { title: "Transaksi — Admin Laundyku" };

export default async function HalamanTransaksi() {
  const transaksi = await ambilTransaksi();
  return <TransaksiClient transaksiAwal={transaksi} />;
}