"use server";

import { revalidatePath } from "next/cache";
import { catatSerahTerima, terimaPenimbangan, terimaPesananMasuk } from "./pengerjaan-db";
import type { Bagian } from "./alur";

export async function aksiSerahTerima(params: {
  kode: string;
  bagian: Bagian;
  jumlahDihitung: number;
  catatan: string;
}) {
  const hasil = await catatSerahTerima(params);
  if (hasil.ok) revalidatePath("/petugas", "layout");
  return hasil;
}

export async function aksiTerimaPenimbangan(params: Parameters<typeof terimaPenimbangan>[0]) {
  const hasil = await terimaPenimbangan(params);
  if (hasil.ok) revalidatePath("/petugas", "layout");
  return hasil;
}

/** Tombol Terima di antrian masuk. Tidak menimbang. */
export async function aksiTerimaMasuk(kode: string) {
  const hasil = await terimaPesananMasuk(kode);
  if (hasil.ok) revalidatePath("/petugas", "layout");
  return hasil;
}