import { Download, RefreshCw } from 'lucide-react';
import type {
  ArtifactMeta,
  EnvCheckItem,
  HealthPayload,
  SchemaAuditResult,
} from '../core/types';

interface OverviewViewProps {
  health: HealthPayload | null;
  envChecks: EnvCheckItem[];
  schemaAudit: SchemaAuditResult | null;
  inconsistencyCount: number;
  artifacts: ArtifactMeta[];
  loading: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: 'analysis' | 'database' | 'access-guard' | 'roadmap') => void;
}

const STATUS_LABEL: Record<EnvCheckItem['status'], string> = {
  ok: 'OK',
  warning: 'Dev Warning',
  missing: 'Missing',
};

const STATUS_CLASS: Record<EnvCheckItem['status'], string> = {
  ok: 'text-emerald-700',
  warning: 'text-amber-700',
  missing: 'text-red-700',
};

export function OverviewView({
  health,
  envChecks,
  schemaAudit,
  inconsistencyCount,
  artifacts,
  loading,
  onRefresh,
  onNavigateTab,
}: OverviewViewProps) {
  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900" style={{ textWrap: 'balance' }}>
            BizFlow Stage 1: Analisis Spesifikasi &amp; MySQL 8.4 Gate
          </h1>
          <p className="text-sm md:text-base text-slate-600 leading-relaxed">
            Inspeksi runtime aktual, validasi skema multi-tenant <strong>MySQL 8.4 LTS v2.0</strong> (32 tabel, 28 composite FK, 6 koreksi <span className="font-mono text-xs text-slate-800">RESTRICT</span>), dan uji gerbang akses 8 langkah sebelum masuk ke Tahap 2.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Periksa Ulang Runtime</span>
        </button>
      </section>

      <section aria-label="Status Stack Opsi C & MySQL 8.4 LTS Gate" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Stack Opsi C Disetujui — Menunggu Lulus MySQL 8.4 LTS Gate
          </h2>
          <span className="text-xs font-medium text-amber-700">
            Tahap 2 Ditahan Sampai Gate Lulus
          </span>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Keputusan ADR-001 menetapkan <strong>React + TypeScript, Node.js + Express, Drizzle ORM, <span className="font-mono">mysql2</span>, dan MySQL 8.4 LTS</strong>. Karena sandbox ini tidak memiliki MySQL lokal dan memblokir TCP port <span className="font-mono">3306</span>, pengujian database dipindahkan ke lingkungan lokal Docker/native, VPS, atau GitHub Actions CI.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
          <div className="space-y-1.5">
            <div className="text-sm font-semibold text-slate-900">
              Skema v2.0 &amp; Seed Zero-Warning Siap
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              6 koreksi <span className="font-mono text-xs">ON DELETE RESTRICT</span> diterapkan pada <span className="font-mono text-xs">database/schema_mysql_v2.sql</span> dan <span className="font-mono text-xs">0001_fix_referential_actions.sql</span>. Ketiga file seed memakai sintaks row-alias MySQL 8.4 LTS.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-sm font-semibold text-slate-900">
              Jalankan 8 Kriteria Database Gate
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gunakan <span className="font-mono text-xs">docker-compose.mysql.yml</span> atau CI <span className="font-mono text-xs">.github/workflows/mysql-gate.yml</span>, lalu jalankan <span className="font-mono text-xs">npm run test:mysql-gate</span> sesuai <span className="font-mono text-xs">docs/MYSQL_GATE_GUIDE.md</span>.
            </p>
          </div>
        </div>
      </section>

      <section aria-label="Ringkasan Inspeksi Tahap 1" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <div className="bg-white p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Runtime Server</div>
          <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {health?.environmentChecks.nodeVersion ?? '—'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Uptime {health ? `${health.uptimeSeconds}s` : '—'} · /api/health
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('analysis')}
          className="bg-white p-5 space-y-1 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <div className="text-xs font-medium text-slate-500">Temuan Spesifikasi</div>
          <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {inconsistencyCount}
          </div>
          <div className="text-xs text-blue-700">Lihat analisis arsitektur</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('database')}
          className="bg-white p-5 space-y-1 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <div className="text-xs font-medium text-slate-500">Tabel Schema v1</div>
          <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {schemaAudit ? `${schemaAudit.totalTables} tabel` : '—'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {schemaAudit
              ? `${schemaAudit.compositeForeignKeyCount} composite FK · ${schemaAudit.passed ? 'Valid' : 'Error'}`
              : 'Memvalidasi...'}
          </div>
        </button>

        <div className="bg-white p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Koneksi Database</div>
          <div className="text-xl font-semibold text-amber-700">
            {health?.database.connected ? 'Connected' : 'Belum Terhubung'}
          </div>
          <div className="text-xs text-slate-500">
            MySQL &amp; psql tidak terpasang
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Inspeksi Environment &amp; Binary Runtime
            </h2>
            <span className="text-xs font-mono text-slate-500">
              {health?.requestId ? `req ${health.requestId}` : 'live'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5">Komponen</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Detail Aktual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                    python3 / pip
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-amber-700 whitespace-nowrap">
                    {health?.environmentChecks.pipAvailable ? 'OK' : 'Partial'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {health
                      ? `${health.environmentChecks.pythonAvailable} · pip: ${health.environmentChecks.pipAvailable ? 'tersedia' : 'tidak tersedia'}`
                      : 'Memeriksa...'}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                    mysql / psql
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-red-700 whitespace-nowrap">
                    Missing
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    mysql: {health?.environmentChecks.mysqlClientAvailable ? 'ada' : 'tidak ada'} · psql: {health?.environmentChecks.postgresClientAvailable ? 'ada' : 'tidak ada'}
                  </td>
                </tr>
                {envChecks.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {item.key}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${STATUS_CLASS[item.status]}`}>
                      {STATUS_LABEL[item.status]}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Artifact Tahap 1 di Repository
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {artifacts.length} file
            </span>
          </div>
          {artifacts.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-500">
              Tidak ada artifact yang termuat.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {artifacts.map((art) => (
                <li key={art.name} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-medium text-slate-900 truncate">
                      {art.path}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {art.category} · {(art.bytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <a
                    href={`/api/artifacts/${encodeURIComponent(art.name)}?download=1`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
