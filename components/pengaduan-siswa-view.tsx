"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import {
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileDown,
  Inbox,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react"

import { apiFetch } from "@/lib/api"
import { useTableControls } from "@/lib/use-table-controls"
import { Modal } from "@/components/modal"
import { SortableTh } from "@/components/sortable-th"
import { TablePagination } from "@/components/table-pagination"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

export type KategoriPengaduan =
  | "fasilitas"
  | "guru"
  | "lingkungan"
  | "bullying"
  | "keamanan"
  | "lainnya"

export type PrioritasPengaduan = "rendah" | "sedang" | "tinggi"
export type StatusPengaduan = "baru" | "diproses" | "selesai" | "ditolak"

export type PengaduanRow = {
  id_pengaduan: string
  kode_tiket: string
  nama_pelapor: string | null
  no_wa: string
  kelas: string | null
  kategori: KategoriPengaduan
  judul: string
  isi_pengaduan: string
  sumber: string
  prioritas: PrioritasPengaduan
  status: StatusPengaduan
  tanggapan: string | null
  nama_penanggap: string | null
  tanggal_pengaduan: string
  tanggal_ditanggapi: string | null
}

type SummaryStats = {
  total: number
  baru: number
  diproses: number
  selesai: number
  ditolak: number
}

const KATEGORI_LABEL: Record<KategoriPengaduan, string> = {
  fasilitas: "Fasilitas",
  guru: "Guru & KBM",
  lingkungan: "Lingkungan",
  bullying: "Bullying",
  keamanan: "Keamanan",
  lainnya: "Lainnya",
}

const STATUS_CONFIG: Record<
  StatusPengaduan,
  { label: string; className: string }
> = {
  baru: {
    label: "Baru",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  },
  diproses: {
    label: "Diproses",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
  },
  selesai: {
    label: "Selesai",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  },
  ditolak: {
    label: "Ditolak",
    className: "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
  },
}

const PRIORITAS_CONFIG: Record<
  PrioritasPengaduan,
  { label: string; className: string }
> = {
  tinggi: {
    label: "Tinggi",
    className: "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
  },
  sedang: {
    label: "Sedang",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  },
  rendah: {
    label: "Rendah",
    className: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
  },
}

const selectClass =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 dark:bg-input/30"

const textareaClass =
  "w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"

function formatTanggal(value: string | null) {
  if (!value) return "-"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logo.png")
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export function PengaduanSiswaView() {
  const [items, setItems] = useState<PengaduanRow[]>([])
  const [summary, setSummary] = useState<SummaryStats>({
    total: 0,
    baru: 0,
    diproses: 0,
    selesai: 0,
    ditolak: 0,
  })
  const [tahunOptions, setTahunOptions] = useState<number[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [filterTahun, setFilterTahun] = useState<string>("semua")
  const [filterKategori, setFilterKategori] = useState<string>("semua")
  const [filterStatus, setFilterStatus] = useState<string>("semua")

  const [selected, setSelected] = useState<PengaduanRow | null>(null)
  const [formStatus, setFormStatus] = useState<StatusPengaduan>("baru")
  const [formPrioritas, setFormPrioritas] = useState<PrioritasPengaduan>("sedang")
  const [formTanggapan, setFormTanggapan] = useState("")
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const muatData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch("/pengaduan-siswa")
      setItems(res.data || [])
      if (res.summary) setSummary(res.summary)
      if (Array.isArray(res.tahun_options)) setTahunOptions(res.tahun_options)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data pengaduan siswa.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    apiFetch("/pengaduan-siswa")
      .then((res) => {
        if (cancelled) return
        setItems(res.data || [])
        if (res.summary) setSummary(res.summary)
        if (Array.isArray(res.tahun_options)) setTahunOptions(res.tahun_options)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Gagal memuat data pengaduan siswa.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const filteredByDropdown = useMemo(() => {
    return items.filter((item) => {
      if (filterTahun !== "semua") {
        const y = new Date(item.tanggal_pengaduan).getFullYear()
        if (String(y) !== filterTahun) return false
      }
      if (filterKategori !== "semua" && item.kategori !== filterKategori) return false
      if (filterStatus !== "semua" && item.status !== filterStatus) return false
      return true
    })
  }, [items, filterTahun, filterKategori, filterStatus])

  const {
    rows,
    search,
    setSearch,
    sortKey,
    sortDir,
    toggleSort,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    totalRows,
  } = useTableControls(filteredByDropdown, {
    searchFields: (r) => [
      r.kode_tiket,
      r.judul,
      r.isi_pengaduan,
      r.nama_pelapor,
      r.no_wa,
      r.kelas,
    ],
    getSortValue: (r, key) => {
      if (key === "tanggal_pengaduan") return new Date(r.tanggal_pengaduan).getTime()
      return r[key as keyof PengaduanRow] as string
    },
    initialSortKey: "tanggal_pengaduan",
    initialSortDir: "desc",
  })

  const bukaDetail = (row: PengaduanRow) => {
    setSelected(row)
    setFormStatus(row.status)
    setFormPrioritas(row.prioritas)
    setFormTanggapan(row.tanggapan || "")
    setFeedback(null)
  }

  const simpanTanggapan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return

    setSaving(true)
    setFeedback(null)
    try {
      await apiFetch(`/pengaduan-siswa/${selected.id_pengaduan}/tanggapan`, {
        method: "PUT",
        body: JSON.stringify({
          status: formStatus,
          prioritas: formPrioritas,
          tanggapan: formTanggapan,
        }),
      })
      setSelected(null)
      await muatData()
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Gagal menyimpan tanggapan.")
    } finally {
      setSaving(false)
    }
  }

  const hapusItem = async (row: PengaduanRow) => {
    if (!window.confirm(`Hapus pengaduan ${row.kode_tiket} ("${row.judul}")?`)) return
    setDeletingId(row.id_pengaduan)
    try {
      await apiFetch(`/pengaduan-siswa/${row.id_pengaduan}`, { method: "DELETE" })
      await muatData()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus pengaduan.")
    } finally {
      setDeletingId(null)
    }
  }

  const cetakPdf = async () => {
    const q = search.trim().toLowerCase()
    const dataCetak = q
      ? filteredByDropdown.filter((r) =>
          [r.kode_tiket, r.judul, r.isi_pengaduan, r.nama_pelapor, r.no_wa, r.kelas].some(
            (v) => v?.toLowerCase().includes(q)
          )
        )
      : filteredByDropdown

    if (dataCetak.length === 0) {
      window.alert("Tidak ada data pengaduan untuk dicetak sesuai filter saat ini.")
      return
    }

    setExporting(true)
    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
      const pageWidth = doc.internal.pageSize.getWidth()
      const centerX = pageWidth / 2

      const logoDataUrl = await loadLogoDataUrl()
      if (logoDataUrl) {
        doc.addImage(logoDataUrl, "PNG", 16, 10, 22, 22)
      }

      // Kop Surat Resmi
      doc.setTextColor(0, 0, 0)
      doc.setFont("helvetica", "bold")
      doc.setFontSize(11)
      doc.text("YAYASAN PENDIDIKAN DAYANG SUMBI JAYA LESTARI", centerX, 14, { align: "center" })

      doc.setFontSize(13.5)
      doc.text("SEKOLAH MENENGAH KEJURUAN (SMK) SANGKURIANG 1 CIMAHI", centerX, 20, { align: "center" })

      doc.setFont("helvetica", "normal")
      doc.setFontSize(9.5)
      doc.text(
        "Bidang Studi Keahlian Bisnis Manajemen dan Teknologi Informasi Komunikasi",
        centerX,
        25.5,
        { align: "center" }
      )
      doc.text(
        "Jl. Sangkuriang No.76 Telp. (022) 665117, Fax (022) 6626603 Cimahi 40511",
        centerX,
        30,
        { align: "center" }
      )

      // Garis Kop Surat (tebal + tipis)
      doc.setLineWidth(0.8)
      doc.line(14, 34, pageWidth - 14, 34)
      doc.setLineWidth(0.3)
      doc.line(14, 35.2, pageWidth - 14, 35.2)

      // Judul Laporan
      doc.setFont("helvetica", "bold")
      doc.setFontSize(12)
      doc.text("REKAPITULASI PENGADUAN SISWA (WHATSAPP BOT)", centerX, 42.5, { align: "center" })

      const infoFilter = [
        filterTahun === "semua" ? "Semua Tahun" : `Tahun ${filterTahun}`,
        filterKategori === "semua"
          ? "Semua Kategori"
          : `Kategori: ${KATEGORI_LABEL[filterKategori as KategoriPengaduan] || filterKategori}`,
        filterStatus === "semua"
          ? "Semua Status"
          : `Status: ${STATUS_CONFIG[filterStatus as StatusPengaduan]?.label || filterStatus}`,
        search.trim() ? `Pencarian: "${search.trim()}"` : null,
        `Total: ${dataCetak.length} pengaduan`,
      ]
        .filter(Boolean)
        .join("  |  ")

      doc.setFont("helvetica", "normal")
      doc.setFontSize(8.5)
      doc.setTextColor(80, 80, 80)
      doc.text(infoFilter, centerX, 47.5, { align: "center" })

      autoTable(doc, {
        startY: 51,
        head: [
          [
            "No",
            "Kode Tiket",
            "Tanggal",
            "Pelapor & Kelas",
            "Kategori",
            "Prioritas",
            "Status",
            "Pengaduan",
            "Tanggapan / Tindak Lanjut",
          ],
        ],
        body: dataCetak.map((item, idx) => [
          String(idx + 1),
          item.kode_tiket,
          formatTanggal(item.tanggal_pengaduan),
          `${item.nama_pelapor || "Anonim"}\n${item.kelas || "-"}\n${item.no_wa}`,
          KATEGORI_LABEL[item.kategori] || item.kategori,
          PRIORITAS_CONFIG[item.prioritas]?.label || item.prioritas,
          STATUS_CONFIG[item.status]?.label || item.status,
          `${item.judul}\n${item.isi_pengaduan}`,
          item.tanggapan
            ? `${item.tanggapan}${item.nama_penanggap ? `\n(${item.nama_penanggap})` : ""}`
            : "-",
        ]),
        styles: {
          fontSize: 8,
          cellPadding: 2.5,
          valign: "top",
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: 255,
          fontStyle: "bold",
          halign: "left",
        },
        columnStyles: {
          0: { cellWidth: 9, halign: "center" },
          1: { cellWidth: 25 },
          2: { cellWidth: 26 },
          3: { cellWidth: 34 },
          4: { cellWidth: 20 },
          5: { cellWidth: 16 },
          6: { cellWidth: 18 },
          7: { cellWidth: 66 },
          8: { cellWidth: 55 },
        },
        margin: { left: 14, right: 14 },
        didDrawPage: (data) => {
          const pageHeight = doc.internal.pageSize.getHeight()
          doc.setFontSize(8)
          doc.setTextColor(120, 120, 120)
          doc.text(
            `Dicetak pada ${new Date().toLocaleString("id-ID")} · Sumber: WhatsApp Bot Sakuci`,
            14,
            pageHeight - 8
          )
          doc.text(
            `Halaman ${data.pageNumber}`,
            pageWidth - 14,
            pageHeight - 8,
            { align: "right" }
          )
        },
      })

      const timestamp = new Date().toISOString().slice(0, 10)
      doc.save(`rekap-pengaduan-siswa-${timestamp}.pdf`)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencetak PDF.")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pengaduan Siswa</h1>
          <p className="text-sm text-muted-foreground">
            Rekap aspirasi dan pengaduan siswa yang masuk melalui WhatsApp Bot sekolah.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={cetakPdf} disabled={loading || exporting}>
            {exporting ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="mr-1.5 h-4 w-4" />
            )}
            Cetak PDF
          </Button>
          <Button variant="outline" size="sm" onClick={muatData} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Muat Ulang
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
        <Bot className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div>
          <span className="font-semibold">Sumber Data: WhatsApp Bot.</span>{" "}
          Pengaduan dikirim siswa langsung melalui layanan WhatsApp Bot sekolah (bukan melalui akun portal siswa) sehingga pelapor dapat melapor secara cepat maupun anonim.
        </div>
      </div>

      {/* Ringkasan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Pengaduan
            </CardTitle>
            <Inbox className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Baru Masuk
            </CardTitle>
            <MessageCircle className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {summary.baru}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Sedang Diproses
            </CardTitle>
            <Clock className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {summary.diproses}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Selesai Ditangani
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {summary.selesai}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter & Tabel */}
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari tiket, judul, isi, kelas, no WA..."
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={selectClass}
                value={filterTahun}
                onChange={(e) => {
                  setFilterTahun(e.target.value)
                  setPage(1)
                }}
                aria-label="Filter Tahun"
              >
                <option value="semua">Semua Tahun</option>
                {tahunOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    Tahun {y}
                  </option>
                ))}
              </select>

              <select
                className={selectClass}
                value={filterKategori}
                onChange={(e) => {
                  setFilterKategori(e.target.value)
                  setPage(1)
                }}
                aria-label="Filter Kategori"
              >
                <option value="semua">Semua Kategori</option>
                {Object.entries(KATEGORI_LABEL).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                className={selectClass}
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value)
                  setPage(1)
                }}
                aria-label="Filter Status"
              >
                <option value="semua">Semua Status</option>
                {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                  <option key={val} value={val}>
                    {cfg.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>

        {error && (
          <div className="border-b border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40">
              <tr>
                <SortableTh
                  label="Tiket & Sumber"
                  sortKey="kode_tiket"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Pelapor"
                  sortKey="nama_pelapor"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Pengaduan"
                  sortKey="judul"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Kategori"
                  sortKey="kategori"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Prioritas"
                  sortKey="prioritas"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Status"
                  sortKey="status"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Tanggal"
                  sortKey="tanggal_pengaduan"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                />
                <th className="px-4 py-2.5 text-right text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    Memuat pengaduan siswa...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    Tidak ada pengaduan yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const st = STATUS_CONFIG[row.status]
                  const pr = PRIORITAS_CONFIG[row.prioritas]
                  return (
                    <tr key={row.id_pengaduan} className="hover:bg-muted/30">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold">{row.kode_tiket}</div>
                        <Badge
                          variant="outline"
                          className="mt-1 border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-400"
                        >
                          <Bot className="h-3 w-3" />
                          WA Bot
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{row.nama_pelapor || "Anonim"}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.kelas ? `${row.kelas} • ` : ""}
                          {row.no_wa}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="line-clamp-1 font-medium">{row.judul}</div>
                        <div className="line-clamp-2 text-xs text-muted-foreground">
                          {row.isi_pengaduan}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="secondary">
                          {KATEGORI_LABEL[row.kategori] || row.kategori}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline" className={pr?.className}>
                          {pr?.label || row.prioritas}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline" className={st?.className}>
                          {st?.label || row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground">
                        {formatTanggal(row.tanggal_pengaduan)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => bukaDetail(row)}
                          >
                            <Eye className="mr-1 h-3.5 w-3.5" />
                            Tanggapi
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => hapusItem(row)}
                            disabled={deletingId === row.id_pengaduan}
                            title="Hapus pengaduan"
                          >
                            {deletingId === row.id_pengaduan ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={page}
          totalPages={totalPages}
          totalRows={totalRows}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </Card>

      {/* Modal Detail & Tanggapan */}
      {selected && (
        <Modal
          title={`Detail Pengaduan · ${selected.kode_tiket}`}
          onClose={() => setSelected(null)}
          maxWidthClassName="max-w-2xl"
        >
          <div className="space-y-4">
            <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-muted-foreground">Pelapor</div>
                <div className="font-medium">
                  {selected.nama_pelapor || "Anonim"}{" "}
                  {selected.kelas ? `(${selected.kelas})` : ""}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">WhatsApp Pelapor</div>
                <a
                  href={`https://wa.me/${selected.no_wa}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  {selected.no_wa}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Tanggal Masuk</div>
                <div>{formatTanggal(selected.tanggal_pengaduan)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Kategori & Sumber</div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary">
                    {KATEGORI_LABEL[selected.kategori] || selected.kategori}
                  </Badge>
                  <Badge variant="outline">WhatsApp Bot</Badge>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground uppercase">
                Judul Pengaduan
              </div>
              <div className="text-base font-semibold">{selected.judul}</div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground uppercase">
                Isi Pesan Pengaduan
              </div>
              <div className="rounded-lg border border-border bg-background p-3 text-sm whitespace-pre-wrap">
                {selected.isi_pengaduan}
              </div>
            </div>

            <form onSubmit={simpanTanggapan} className="space-y-4 border-t border-border pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Status Penanganan</label>
                  <select
                    className={`${selectClass} w-full`}
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StatusPengaduan)}
                  >
                    <option value="baru">Baru</option>
                    <option value="diproses">Diproses</option>
                    <option value="selesai">Selesai</option>
                    <option value="ditolak">Ditolak</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Prioritas</label>
                  <select
                    className={`${selectClass} w-full`}
                    value={formPrioritas}
                    onChange={(e) => setFormPrioritas(e.target.value as PrioritasPengaduan)}
                  >
                    <option value="rendah">Rendah</option>
                    <option value="sedang">Sedang</option>
                    <option value="tinggi">Tinggi</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Tanggapan / Tindak Lanjut</label>
                <textarea
                  rows={4}
                  className={textareaClass}
                  value={formTanggapan}
                  onChange={(e) => setFormTanggapan(e.target.value)}
                  placeholder="Tuliskan hasil tindak lanjut atau catatan penanganan..."
                />
                {selected.nama_penanggap && selected.tanggal_ditanggapi && (
                  <p className="text-xs text-muted-foreground">
                    Terakhir ditanggapi oleh {selected.nama_penanggap} pada{" "}
                    {formatTanggal(selected.tanggal_ditanggapi)}
                  </p>
                )}
              </div>

              {feedback && (
                <div className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {feedback}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelected(null)}
                  disabled={saving}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Simpan Tanggapan
                </Button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  )
}
