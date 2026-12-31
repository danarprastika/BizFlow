import { useState } from 'react';
import type { Priority, RepoNode, RoadmapItem, SecurityRisk } from '../core/types';

interface RoadmapSecurityViewProps {
  roadmap: RoadmapItem[];
  securityRisks: SecurityRisk[];
  repoStructure: RepoNode[];
}

export function RoadmapSecurityView({
  roadmap,
  securityRisks,
  repoStructure,
}: RoadmapSecurityViewProps) {
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | Priority>('ALL');

  const filteredRoadmap =
    priorityFilter === 'ALL'
      ? roadmap
      : roadmap.filter((r) => r.priority === priorityFilter);

  return (
    <div className="space-y-8">
      <section className="space-y-2 border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Roadmap P0/P1/P2, Risiko Keamanan &amp; Struktur Repo
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Urutan implementasi berbasis gate pengujian, matriks risiko multi-tenant RBAC, dan struktur repository final Tahap 1.
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Implementation Roadmap
          </h2>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Filter prioritas roadmap">
            {(['ALL', 'P0', 'P1', 'P2'] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={priorityFilter === p}
                onClick={() => setPriorityFilter(p)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  priorityFilter === p
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p === 'ALL' ? 'Semua' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5">Tahap</th>
                  <th className="px-4 py-2.5">Prioritas</th>
                  <th className="px-4 py-2.5">Fokus &amp; Deliverable</th>
                  <th className="px-4 py-2.5">Gate Uji</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRoadmap.map((item) => (
                  <tr key={item.stage} className="align-top hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">
                        Tahap {item.stage}
                      </div>
                      <div className="text-slate-500 mt-0.5">{item.dateWindow}</div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {item.priority}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{item.title}</div>
                      <ul className="mt-1 space-y-0.5 text-xs text-slate-600 list-disc pl-4">
                        {item.deliverables.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 max-w-xs">
                      {item.gate}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          item.status === 'Done'
                            ? 'text-emerald-700'
                            : item.status === 'In Progress'
                              ? 'text-blue-700'
                              : item.status === 'Pending Gate'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Risiko Keamanan: Multi-Tenant Isolation &amp; RBAC
        </h2>
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {securityRisks.map((risk) => (
            <div key={risk.id} className="p-5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono text-slate-500">{risk.id}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span
                  className={
                    risk.severity === 'CRITICAL'
                      ? 'text-red-700 font-semibold'
                      : 'text-amber-700 font-semibold'
                  }
                >
                  {risk.severity}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-medium text-slate-800">{risk.category}</span>
              </div>
              <p className="text-sm text-slate-900">{risk.threat}</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                <span className="font-medium text-slate-800">Mitigasi:</span> {risk.mitigation}
              </p>
              <p className="text-xs font-mono text-slate-500">{risk.verificationTest}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Struktur Repository Final (Tahap 1)
        </h2>
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5">Path</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Fungsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {repoStructure.map((node) => (
                  <tr key={node.path} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">
                      {node.path}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          node.stage1State === 'Created'
                            ? 'text-emerald-700'
                            : node.stage1State === 'Blocked (Stack Gate)'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }
                      >
                        {node.stage1State}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-600">{node.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
