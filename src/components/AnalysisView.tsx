import { useMemo, useState } from 'react';
import type { Severity, SpecInconsistency } from '../core/types';

interface AnalysisViewProps {
  items: SpecInconsistency[];
}

const SEVERITY_FILTERS: ('ALL' | Severity)[] = [
  'ALL',
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
];

const SEVERITY_TEXT_CLASS: Record<Severity, string> = {
  CRITICAL: 'text-red-700 font-semibold',
  HIGH: 'text-amber-700 font-semibold',
  MEDIUM: 'text-slate-700 font-medium',
  LOW: 'text-slate-500',
};

export function AnalysisView({ items }: AnalysisViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | Severity>('ALL');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.area.toLowerCase().includes(q) ||
        item.finding.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [items, severityFilter, search]);

  return (
    <div className="space-y-6">
      <section className="space-y-2 border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Analisis Spesifikasi &amp; Temuan Arsitektur
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Hasil audit terhadap Master Project Specification v1.0, AI Developer Prompt, dan ERD Overview sebelum implementasi kode dimulai.
        </p>
      </section>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full" role="tablist" aria-label="Filter tingkat keparahan">
          {SEVERITY_FILTERS.map((sev) => (
            <button
              key={sev}
              type="button"
              role="tab"
              aria-selected={severityFilter === sev}
              onClick={() => setSeverityFilter(sev)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
                severityFilter === sev
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sev === 'ALL' ? `Semua (${items.length})` : sev}
            </button>
          ))}
        </div>

        <label className="block w-full md:w-72">
          <span className="sr-only">Cari temuan spesifikasi</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, area, atau temuan..."
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
          />
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Tidak ada temuan yang cocok dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSeverityFilter('ALL');
                setSearch('');
              }}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Reset filter
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((item) => (
              <article key={item.id} className="p-5 md:p-6 space-y-2.5 hover:bg-slate-50/70 transition-colors">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                  <span className="font-mono text-slate-500">{item.id}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className={SEVERITY_TEXT_CLASS[item.severity]}>
                    {item.severity}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-600">{item.area}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-500">{item.specRef}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span
                    className={
                      item.status === 'Fixed in DDL/Docs'
                        ? 'text-emerald-700 font-medium'
                        : item.status === 'Requires Decision'
                          ? 'text-amber-700 font-medium'
                          : 'text-slate-600 font-medium'
                    }
                  >
                    {item.status}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.finding}</p>
                <p className="text-sm text-slate-800 leading-relaxed pt-1">
                  <span className="font-medium text-slate-900">Resolusi: </span>
                  {item.resolution}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
