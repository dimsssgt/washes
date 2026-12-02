import SectionTitle from "@/components/landingpage/ui/SectionTitle";
import Button from "@/components/landingpage/ui/Button";
import { SITE } from "@/data/landing";
import { createClient } from "@/lib/supabase/server";

type PromoLanding = {
  id: string;
  nama: string;
  jenis: "persen" | "nominal";
  nilai: number;
  berlakuUntuk: "semua" | "tertentu";
  layanan: string[];
  minBelanja: number;
  maksPotongan: number | null;
  selesai: string;
  gambarUrl: string | null;
};

const rupiah = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

const tanggal = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

function teksDiskon(p: PromoLanding) {
  return p.jenis === "persen" ? `Diskon ${p.nilai}%` : `Potongan ${rupiah(p.nilai)}`;
}

function teksSyarat(p: PromoLanding, namaLayanan: Map<string, string>) {
  const bagian: string[] = [];
  if (p.minBelanja > 0) bagian.push(`Min. belanja ${rupiah(p.minBelanja)}`);
  if (p.jenis === "persen" && p.maksPotongan) bagian.push(`Maks. potongan ${rupiah(p.maksPotongan)}`);
  if (p.berlakuUntuk === "tertentu") {
    const nama = p.layanan.map((id) => namaLayanan.get(id)).filter(Boolean);
    if (nama.length > 0) bagian.push(`Berlaku untuk ${nama.join(", ")}`);
  }
  return bagian;
}

export default async function Promo() {
  const supabase = await createClient();
  const sekarang = new Date().toISOString();

  const [{ data: promoRows, error }, { data: layananRows }] = await Promise.all([
    supabase
      .from("promo")
      .select("id, nama, jenis, nilai, berlaku_untuk, min_belanja, maks_potongan, selesai, gambar_url, kuota, promo_layanan(layanan_id)")
      .eq("aktif", true)
      .lte("mulai", sekarang)
      .gte("selesai", sekarang)
      .or("kuota.is.null,kuota.gt.0")
      .order("mulai", { ascending: false })
      .limit(6),
    supabase.from("layanan").select("id, nama"),
  ]);

  // Gagal mengambil promo tidak boleh membuat landing page ikut rusak
  if (error || !promoRows || promoRows.length === 0) return null;

  const namaLayanan = new Map((layananRows ?? []).map((l) => [l.id as string, l.nama as string]));

  const daftar: PromoLanding[] = promoRows.map((p: any) => ({
    id: p.id,
    nama: p.nama,
    jenis: p.jenis,
    nilai: Number(p.nilai),
    berlakuUntuk: p.berlaku_untuk,
    layanan: (p.promo_layanan ?? []).map((x: { layanan_id: string }) => x.layanan_id),
    minBelanja: Number(p.min_belanja),
    maksPotongan: p.maks_potongan == null ? null : Number(p.maks_potongan),
    selesai: p.selesai,
    gambarUrl: p.gambar_url ?? null,
  }));

  return (
    <section id="promo" className="border-b-[3px] border-ink bg-white py-24 md:py-40">
      <div className="container-lk">
        <SectionTitle className="mb-4 text-brand md:text-[80px]">Promo</SectionTitle>
        <p className="mb-10 max-w-[640px] text-lg text-ink">
          Penawaran yang sedang berjalan. Berlaku selama periode promo atau sampai kuotanya habis.
        </p>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {daftar.map((p) => {
            const syarat = teksSyarat(p, namaLayanan);
            return (
              <article key={p.id} className="card-brut flex flex-col overflow-hidden p-0">
                {p.gambarUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.gambarUrl}
                    alt={p.nama}
                    className="h-40 w-full object-cover sm:h-48 md:h-56"
                  />
                )}
                <div className="flex flex-1 flex-col gap-3 p-5 md:p-6">
                  <span className="font-display text-sm uppercase text-red">
                    {teksDiskon(p)}
                  </span>
                  <h3 className="font-display text-2xl uppercase leading-tight text-ink md:text-3xl">
                    {p.nama}
                  </h3>
                  {syarat.length > 0 && (
                    <ul className="font-mono text-sm text-ink">
                      {syarat.map((s) => (
                        <li key={s}>• {s}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-auto pt-4 font-mono text-xs text-ink/70">
                    Berakhir {tanggal(p.selesai)}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-8 md:mt-12">
          <Button
            href={SITE.orderHref}
            variant="outline"
            className="text-base! min-h-14! px-10! transition-all duration-100 hover:scale-103 hover:bg-brand hover:text-white hover:shadow-none"
          >
            Pesan sekarang
          </Button>
        </div>
      </div>
    </section>
  );
}