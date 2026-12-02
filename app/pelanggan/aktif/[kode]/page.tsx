"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import {
  formatRupiah,
  ModalQRIS,
  type PesananAktif,
  type StatusPesanan,
} from "@/components/pelanggan/PesananAktifClient";

const FONT = "var(--font-poppins), 'Poppins', Arial, sans-serif";
const DISPLAY = "'Archivo Black', Impact, sans-serif";

const STATUS_DIKENAL: StatusPesanan[] = [
  "masuk",
  "menunggu_jemput",
  "silahkan_ke_lokasi",
  "diterima",
  "ditimbang",
  "dicuci",
  "disetrika",
  "siap_diambil",
  "siap_diantar",
  "selesai",
];

type Baris = { label: string; waktu: string | null; selesai: boolean; aktif: boolean };

type Detail = {
  pesanan: PesananAktif;
  timeline: Baris[];
  alamat: string;
  jadwal: string;
  catatan: string;
};

function formatWaktu(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Tahap timeline yang aktif dari status database. */
function bangunTimeline(
  status: string,
  antar: boolean,
  waktuPerTahap: Record<string, string | null>,
): Baris[] {
  const tahap = [
    { key: "masuk", label: "Menunggu diterima petugas" },
    antar
      ? { key: "menunggu_jemput", label: "Menunggu jemput" }
      : { key: "silahkan_ke_lokasi", label: "Silakan datang ke outlet" },
    { key: "ditimbang", label: "Cucian ditimbang" },
    { key: "dicuci", label: "Sedang dicuci" },
    { key: "disetrika", label: "Sedang disetrika" },
    { key: "siap", label: antar ? "Siap diantar" : "Siap diambil" },
    { key: "selesai", label: "Selesai" },
  ];

  // Status database dipetakan ke kunci tahap. "diterima" (data lama) dianggap sudah lewat tahap pertama.
  const kunciAktif =
    status === "masuk"
      ? "masuk"
      : status === "menunggu_jemput" || status === "silahkan_ke_lokasi" || status === "diterima"
        ? tahap[1].key
        : status === "siap_diambil" || status === "siap_diantar"
          ? "siap"
          : status;

  const idxAktif = tahap.findIndex((t) => t.key === kunciAktif);

  return tahap.map((t, i) => ({
    label: t.label,
    waktu: waktuPerTahap[t.key] ?? null,
    selesai: i < idxAktif,
    aktif: i === idxAktif,
  }));
}

export default function DetailPesananPage({
  params,
}: {
  params: Promise<{ kode: string }>;
}) {
  const resolvedParams = use(params);
  const kode = decodeURIComponent(resolvedParams.kode);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [showQRIS, setShowQRIS] = useState(false);

  useEffect(() => {
    async function muatDetail() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          setDetail(null);
          return;
        }

        const { data: row, error } = await supabase
          .from("pesanan")
          .select(`
            id, kode, status, metode_serah, alamat_jemput, jam_jemput, catatan,
            dibuat_at, selesai_at,
            layanan:layanan_id (nama),
            waktu_cuci:waktu_cuci_id (nama, durasi_jam),
            penimbangan (berat_kg, jumlah_item, subtotal, ditimbang_at),
            transaksi (total, dibayar_at),
            serah_terima (ke_status, waktu)
          `)
          .eq("kode", kode)
          .not("status", "in", "(selesai,dibatalkan,masuk)")
          .maybeSingle();

        if (error || !row) {
          setDetail(null);
          return;
        }

        const r: any = row;
        const tim = Array.isArray(r.penimbangan) ? r.penimbangan[0] : r.penimbangan;
        const tra = Array.isArray(r.transaksi) ? r.transaksi[0] : r.transaksi;
        const layanan = Array.isArray(r.layanan) ? r.layanan[0] : r.layanan;
        const waktu = Array.isArray(r.waktu_cuci) ? r.waktu_cuci[0] : r.waktu_cuci;

        const antar = r.metode_serah === "diantar";
        const jumlahItem = tim?.jumlah_item ?? 0;
        const berat = tim?.berat_kg;
        const detailStr = berat ? `${berat} kg` : jumlahItem ? `${jumlahItem} pcs` : "-";
        const total: number | null = tra?.total ?? tim?.subtotal ?? null;
        const lunas = Boolean(tra);

        // Waktu tiap tahap dari catatan serah-terima dan penimbangan
        const waktuPerTahap: Record<string, string | null> = {
          masuk: formatWaktu(r.dibuat_at),
          ditimbang: formatWaktu(tim?.ditimbang_at),
          selesai: formatWaktu(r.selesai_at),
        };
        for (const s of r.serah_terima ?? []) {
          const tahap = s.ke_status === "siap_diambil" || s.ke_status === "siap_diantar" ? "siap" : s.ke_status;
          if (!waktuPerTahap[tahap]) waktuPerTahap[tahap] = formatWaktu(s.waktu);
        }

        const status: StatusPesanan = STATUS_DIKENAL.includes(r.status) ? r.status : "diterima";

        const estimasi = r.selesai_at
          ? `Selesai ${formatWaktu(r.selesai_at)}`
          : waktu?.durasi_jam && r.dibuat_at
            ? `Estimasi ${formatWaktu(new Date(new Date(r.dibuat_at).getTime() + waktu.durasi_jam * 3600_000).toISOString())}`
            : "Sedang diproses";

        const pesanan: PesananAktif = {
          kode: r.kode,
          layanan: layanan?.nama ?? "Cuci Reguler",
          detail: detailStr,
          kecepatan: waktu?.nama ?? "-",
          estimasi,
          status,
          statusBayar: lunas ? "lunas" : "belum_bayar",
          total,
          invoiceNo: `INV-${r.kode}`,
          riwayatStatus: [],
        };

        setDetail({
          pesanan,
          timeline: bangunTimeline(r.status, antar, waktuPerTahap),
          alamat: antar ? (r.alamat_jemput ?? "-") : "Diantar sendiri ke outlet",
          jadwal: antar ? (r.jam_jemput ?? "-") : "Pelanggan datang ke outlet",
          catatan: r.catatan || "-",
        });
      } catch {
        setDetail(null);
      } finally {
        setMemuat(false);
      }
    }

    muatDetail();
  }, [kode]);

  function unduhInvoice(p: PesananAktif) {
    const content = `====================================
INVOICE RESMI - LAUNDYKU
====================================
No. Invoice : ${p.invoiceNo ?? "-"}
Pesanan     : ${p.kode}
Layanan     : ${p.layanan} (${p.detail})
Total       : ${p.total !== null ? formatRupiah(p.total) : "-"}
STATUS      : ${p.statusBayar === "lunas" ? "LUNAS" : "BELUM DIBAYAR"}
====================================
Terima kasih telah mempercayakan cucianmu kepada Laundyku!`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Invoice-${p.kode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (memuat) {
    return <p style={{ fontFamily: FONT, fontSize: 13 }}>Memuat pesanan...</p>;
  }

  if (!detail) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Link href="/pelanggan/aktif" style={{ fontFamily: FONT, fontWeight: 700, fontSize: 13, color: "#0B2A6B", textDecoration: "underline" }}>
          ← Kembali ke pesanan aktif
        </Link>
        <p style={{ fontFamily: FONT, fontSize: 14 }}>Pesanan tidak ditemukan.</p>
      </div>
    );
  }

  const { pesanan, timeline, alamat, jadwal, catatan } = detail;
  const sudahDitimbang = pesanan.total !== null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
      {/* Link Kembali */}
      <div>
        <Link
          href="/pelanggan/aktif"
          style={{ fontFamily: FONT, fontWeight: 700, fontSize: 13, color: "#0B2A6B", textDecoration: "underline" }}
        >
          ← Kembali ke pesanan aktif
        </Link>
      </div>

      {/* Header Judul */}
      <div>
        <h1
          style={{
            fontFamily: DISPLAY,
            textTransform: "uppercase",
            letterSpacing: "-0.01em",
            lineHeight: 1,
            margin: 0,
            fontSize: 40,
            color: "#1457D6",
          }}
        >
          Pesanan {pesanan.kode}
        </h1>
      </div>

      {/* Grid 2 Kolom: Status Pengerjaan & Tagihan/Invoice */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 28 }}>
        {/* Card 1: Status pengerjaan */}
        <section
          id="status"
          style={{
            background: "#fff",
            border: "2px solid #0B2A6B",
            borderRadius: 18,
            boxShadow: "5px 5px 0 #0B2A6B",
            padding: 28,
            color: "#0B2A6B",
          }}
        >
          <h2 style={{ fontFamily: DISPLAY, textTransform: "uppercase", fontSize: 24, color: "#1457D6", marginBottom: 16 }}>
            Status pengerjaan
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {timeline.map((item) => {
              const bg = item.selesai ? "#12805C" : item.aktif ? "#1457D6" : "#FFF4DE";
              const color = item.selesai || item.aktif ? "#fff" : "#0B2A6B";
              const icon = item.selesai ? "✔" : item.aktif ? "●" : "○";

              return (
                <div key={item.label} style={{ display: "flex", gap: 14, alignItems: "center" }}>
                  <span
                    style={{
                      width: 34,
                      height: 34,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "2px solid #0B2A6B",
                      borderRadius: 999,
                      fontFamily: FONT,
                      fontSize: 13,
                      fontWeight: 700,
                      background: bg,
                      color,
                      flexShrink: 0,
                    }}
                  >
                    {icon}
                  </span>
                  <div>
                    <b style={{ fontFamily: FONT, fontSize: 13, color: "#0B2A6B" }}>{item.label}</b>
                    <div style={{ fontFamily: FONT, fontSize: 12, color: "#4A5A80" }}>{item.waktu ?? "-"}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <p style={{ fontFamily: FONT, fontSize: 13, margin: "20px 0 0", color: "#0B2A6B" }}>
            {pesanan.estimasi}
          </p>
        </section>

        {/* Card 2: Tagihan / Invoice */}
        <section
          id="invoice"
          style={{
            background: "#fff",
            border: "2px solid #0B2A6B",
            borderRadius: 18,
            boxShadow: "5px 5px 0 #0B2A6B",
            padding: 28,
            color: "#0B2A6B",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h2 style={{ fontFamily: DISPLAY, textTransform: "uppercase", fontSize: 24, color: "#1457D6", marginBottom: 16 }}>
              Tagihan / Invoice
            </h2>

            {sudahDitimbang ? (
              <>
                <div style={{ fontFamily: FONT, fontSize: 13, marginBottom: 12 }}>No. {pesanan.invoiceNo}</div>

                <div
                  style={{
                    background: "#F4F7FC",
                    border: "1.5px solid #C5D4F5",
                    borderRadius: 12,
                    padding: "12px 14px",
                    marginBottom: 16,
                    fontSize: 13,
                    fontFamily: FONT,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 700, color: "#1457D6" }}>📍 Alamat: </span>
                    {alamat}
                  </div>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>
                        {["Rincian", "Jumlah", "Harga"].map((h) => (
                          <th
                            key={h}
                            style={{
                              padding: "12px 10px",
                              borderBottom: "2px dashed #C9B98F",
                              textAlign: "left",
                              fontFamily: FONT,
                              fontSize: 11,
                              textTransform: "uppercase",
                              color: "#0B2A6B",
                            }}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={{ padding: "12px 10px", borderBottom: "2px dashed #C9B98F", fontFamily: FONT, fontSize: 13 }}>
                          {pesanan.layanan} · {pesanan.kecepatan}
                        </td>
                        <td style={{ padding: "12px 10px", borderBottom: "2px dashed #C9B98F", fontFamily: FONT, fontSize: 13 }}>
                          {pesanan.detail}
                        </td>
                        <td style={{ padding: "12px 10px", borderBottom: "2px dashed #C9B98F", fontFamily: FONT, fontSize: 13 }}>
                          {formatRupiah(pesanan.total ?? 0)}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ padding: "12px 10px", fontFamily: FONT, fontSize: 13, fontWeight: 700 }}>Total</td>
                        <td style={{ padding: "12px 10px" }}></td>
                        <td style={{ padding: "12px 10px", fontFamily: FONT, fontSize: 13, fontWeight: 700, color: "#1457D6" }}>
                          {formatRupiah(pesanan.total ?? 0)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p style={{ fontFamily: FONT, fontSize: 13, color: "#4A5A80" }}>
                Tagihan baru tersedia setelah cucian ditimbang petugas.
              </p>
            )}
          </div>

          {sudahDitimbang && (
            <div style={{ display: "flex", alignItems: "center", marginTop: 36, flexWrap: "wrap", gap: 12, justifyContent: "space-between" }}>
              <span
                style={{
                  display: "inline-block",
                  border: "2px solid #0B2A6B",
                  borderRadius: 999,
                  padding: "3px 12px",
                  fontFamily: FONT,
                  fontSize: 12,
                  fontWeight: 700,
                  background: pesanan.statusBayar === "lunas" ? "#12805C" : "#D42A25",
                  color: "#fff",
                  whiteSpace: "nowrap",
                }}
              >
                {pesanan.statusBayar === "lunas" ? "Lunas" : "Belum dibayar"}
              </span>
              <span style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Button variant="yellow" size="sm" onClick={() => unduhInvoice(pesanan)}>
                  Unduh invoice
                </Button>
                {pesanan.statusBayar === "belum_bayar" && (
                  <Button size="sm" onClick={() => setShowQRIS(true)}>
                    Bayar via QRIS
                  </Button>
                )}
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Card 3: Informasi pesanan */}
      <section
        id="info"
        style={{
          background: "#fff",
          border: "2px solid #0B2A6B",
          borderRadius: 18,
          boxShadow: "5px 5px 0 #0B2A6B",
          padding: 28,
          color: "#0B2A6B",
        }}
      >
        <h2 style={{ fontFamily: DISPLAY, textTransform: "uppercase", fontSize: 24, color: "#1457D6", marginBottom: 16 }}>
          Informasi pesanan
        </h2>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 28 }}>
          {[
            [
              { label: "Layanan", value: `${pesanan.layanan} · ${pesanan.kecepatan}` },
              { label: "Jadwal jemput", value: jadwal },
            ],
            [
              { label: "Alamat", value: alamat },
              { label: "Catatan", value: catatan },
            ],
          ].map((kolom, i) => (
            <div key={i}>
              {kolom.map((f) => (
                <div key={f.label}>
                  <label
                    style={{
                      display: "block",
                      fontFamily: FONT,
                      fontSize: 12,
                      fontWeight: 700,
                      margin: "14px 0 6px",
                      textTransform: "uppercase",
                      color: "#0B2A6B",
                    }}
                  >
                    {f.label}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={f.value}
                    style={{
                      width: "100%",
                      padding: "12px 16px",
                      border: "2px solid #0B2A6B",
                      borderRadius: 12,
                      fontFamily: FONT,
                      fontSize: 13,
                      background: "#fff",
                      boxSizing: "border-box",
                      minHeight: 44,
                      color: "#0B2A6B",
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* Modal QRIS */}
      {showQRIS && (
        <ModalQRIS
          pesanan={pesanan}
          onClose={() => setShowQRIS(false)}
          onKonfirmasi={() => setShowQRIS(false)}
        />
      )}
    </div>
  );
}