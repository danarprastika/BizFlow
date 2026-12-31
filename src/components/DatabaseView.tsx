import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { SchemaAuditResult, TableDef, TableGroup } from '../core/types';

interface DatabaseViewProps {
  tables: TableDef[];
  audit: SchemaAuditResult | null;
}

const GROUPS: ('ALL' | TableGroup)[] = [
  'ALL',
  'Global Catalogue',
  'Identity & Security',
  'Tenant & Onboarding',
  'Authorization & Scope',
  'Catalog & Counterparties',
  'Operations',
  'Audit & Platform',
];

export function DatabaseView({ tables, audit }: DatabaseViewProps) {
  const [group, setGroup] = useState<'ALL' | TableGroup>('ALL');
  const [search, setSearch] = useState('');
  const [selectedName, setSelectedName] = useState<string>('sales');
  const [ddlPreview, setDdlPreview] = useState<string | null>(null);
  const [showDdl, setShowDdl] = useState(false);
  const [ddlError, setDdlError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tables.filter((t) => {
      if (group !== 'ALL' && t.group !== group) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
      );
    });
  }, [tables, group, search]);

  const selectedTable = useMemo(() => {
    return (
      tables.find((t) => t.name === selectedName) ??
      filteredTables[0] ??
      tables[0] ??
      null
    );
  }, [tables, filteredTables, selectedName]);

  useEffect(() => {
    if (!showDdl || ddlPreview !== null) return;
    setDdlError(null);
    fetch('/api/artifacts/schema_mysql_v2.sql')
      .then((res) => {
        if (!res.ok) throw new Error('Gagal memuat DDL MySQL.');
        return res.json() as Promise<{ content: string }>;
      })
      .then((data) => setDdlPreview(data.content))
      .catch((err: Error) => setDdlError(err.message));
  }, [showDdl, ddlPreview]);

  const handleCopyDdl = async () => {
    if (!ddlPreview) return;
    await navigator.clipboard.writeText(ddlPreview);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Validasi Skema Database &amp; Composite Tenant FK
          </h1>
          <p className="text-sm text-slate-600">
            Inspeksi seluruh tabel MySQL 8.4 LTS InnoDB hasil audit v2.0. Setiap relasi anak tenant-scoped diuji agar mengarah ke kunci komposit <span className="font-mono text-xs text-slate-800">(organization_id, id)</span> dan bebas konflik ERROR 1830/3823.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowDdl((v) => !v)}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            {showDdl ? 'Tutup SQL DDL' : 'Lihat SQL DDL'}
          </button>
          <a
            href="/api/artifacts/schema_mysql_v2.sql?download=1"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            <Download className="w-4 h-4" />
            <span>Unduh DDL</span>
          </a>
        </div>
      </section>

      {audit && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-5 py-3.5">
          <span className={audit.passed ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
            Audit Integritas: {audit.passed ? 'Lulus' : 'Gagal'}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">{audit.totalTables} total tabel</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">{audit.tenantScopedTables} tenant-scoped</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">{audit.compositeForeignKeyCount} composite FK</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">{audit.tablesAddedInReview} tabel baru hasil review</span>
        </div>
      )}

      {showDdl && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-medium text-slate-700">
              database/schema_mysql_v2.sql
            </span>
            <button
              type="button"
              onClick={handleCopyDdl}
              disabled={!ddlPreview}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md disabled:opacity-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Disalin' : 'Salin'}</span>
            </button>
          </div>
          {ddlError ? (
            <div className="p-5 text-sm text-red-700">{ddlError}</div>
          ) : ddlPreview === null ? (
            <div className="p-5 text-sm text-slate-500">Memuat database/schema_mysql_v2.sql...</div>
          ) : (
            <pre className="p-5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 overflow-auto max-h-96">
              {ddlPreview}
            </pre>
          )}
        </section>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <label className="sr-only" htmlFor="schema-group-select">
            Filter kelompok tabel
          </label>
          <select
            id="schema-group-select"
            value={group}
            onChange={(e) => setGroup(e.target.value as 'ALL' | TableGroup)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:border-blue-700"
          >
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {g === 'ALL' ? `Semua Kelompok (${tables.length})` : g}
              </option>
            ))}
          </select>
        </div>

        <label className="block w-full md:w-72">
          <span className="sr-only">Cari nama tabel</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari tabel..."
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-medium text-slate-500">
            Daftar Tabel ({filteredTables.length})
          </div>
          {filteredTables.length === 0 ? (
            <div className="p-4 text-sm text-slate-500">Tidak ada tabel yang cocok.</div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredTables.map((t) => {
                const active = selectedTable?.name === t.name;
                return (
                  <li key={t.name}>
                    <button
                      type="button"
                      onClick={() => setSelectedName(t.name)}
                      className={`w-full px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
                        active ? 'bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-xs font-medium truncate ${active ? 'text-blue-800' : 'text-slate-900'}`}>
                          {t.name}
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {t.addedInReview ? 'Baru' : t.tenantScoped ? 'Tenant' : 'Global'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {t.group} · {t.foreignKeys.length} FK
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {selectedTable ? (
            <>
              <div className="px-5 py-4 border-b border-slate-200 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{selectedTable.group}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedTable.tenantScoped ? 'Tenant-Scoped' : 'Global'}</span>
                  {selectedTable.addedInReview && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-700 font-medium">Ditambahkan hasil audit Tahap 1</span>
                    </>
                  )}
                </div>
                <h2 className="text-lg font-mono font-semibold text-slate-900">
                  {selectedTable.name}
                </h2>
                <p className="text-sm text-slate-600">{selectedTable.summary}</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5">Kolom</th>
                      <th className="px-4 py-2.5">Tipe Data</th>
                      <th className="px-4 py-2.5">Null</th>
                      <th className="px-4 py-2.5">Key</th>
                      <th className="px-5 py-2.5">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedTable.columns.map((col) => (
                      <tr key={col.name} className="hover:bg-slate-50">
                        <td className="px-5 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">
                          {col.name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {col.type}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                          {col.nullable ? 'NULL' : 'NOT NULL'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {col.key ?? '—'}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-500">
                          {col.note ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedTable.foreignKeys.length > 0 && (
                <div className="px-5 py-4 border-t border-slate-200 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Foreign Keys ({selectedTable.foreignKeys.length})
                  </h3>
                  <ul className="space-y-1.5">
                    {selectedTable.foreignKeys.map((fk) => (
                      <li key={fk.name} className="text-xs font-mono text-slate-600 flex flex-wrap items-center gap-x-2">
                        <span className="text-slate-900">({fk.columns.join(', ')})</span>
                        <span aria-hidden="true">-&gt;</span>
                        <span className="text-slate-900">
                          {fk.refTable}({fk.refColumns.join(', ')})
                        </span>
                        <span className="text-slate-400">· ON DELETE {fk.onDelete}</span>
                        {fk.compositeTenant && (
                          <span className="text-emerald-700 font-sans font-medium">
                            · Composite Tenant FK
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedTable.checks && selectedTable.checks.length > 0 && (
                <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="text-xs font-semibold text-slate-700">CHECK Constraints</div>
                  {selectedTable.checks.map((chk) => (
                    <div key={chk} className="text-xs font-mono text-slate-700">
                      {chk}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="p-6 text-sm text-slate-500">Pilih tabel untuk melihat detail.</div>
          )}
        </div>
      </div>
    </div>
  );
}
