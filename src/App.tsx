import { useCallback, useEffect, useState } from 'react';
import { Download, Menu } from 'lucide-react';
import { AccessGuardView } from './components/AccessGuardView';
import { AnalysisView } from './components/AnalysisView';
import { DatabaseView } from './components/DatabaseView';
import { OverviewView } from './components/OverviewView';
import { RoadmapSecurityView } from './components/RoadmapSecurityView';
import { Sidebar, type NavTab } from './components/Sidebar';
import type {
  ArtifactMeta,
  EnvCheckItem,
  HealthPayload,
  RepoNode,
  RoadmapItem,
  SchemaAuditResult,
  SecurityRisk,
  SpecInconsistency,
  TableDef,
} from './core/types';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Environment & Gate',
  analysis: 'Spec Analysis',
  database: 'Database & DDL',
  'access-guard': 'Access Guard Lab',
  roadmap: 'Roadmap & Security',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [envChecks, setEnvChecks] = useState<EnvCheckItem[]>([]);
  const [inconsistencies, setInconsistencies] = useState<SpecInconsistency[]>([]);
  const [tables, setTables] = useState<TableDef[]>([]);
  const [schemaAudit, setSchemaAudit] = useState<SchemaAuditResult | null>(null);
  const [roadmap, setRoadmap] = useState<RoadmapItem[]>([]);
  const [securityRisks, setSecurityRisks] = useState<SecurityRisk[]>([]);
  const [repoStructure, setRepoStructure] = useState<RepoNode[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, eRes, iRes, sRes, rRes, aRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/environment'),
        fetch('/api/spec/inconsistencies'),
        fetch('/api/spec/schema'),
        fetch('/api/spec/roadmap'),
        fetch('/api/artifacts'),
      ]);

      if (!hRes.ok || !eRes.ok || !iRes.ok || !sRes.ok || !rRes.ok || !aRes.ok) {
        throw new Error('Sebagian endpoint Stage 1 mengembalikan respons gagal.');
      }

      const [hData, eData, iData, sData, rData, aData] = await Promise.all([
        hRes.json() as Promise<HealthPayload>,
        eRes.json() as Promise<{ checks: EnvCheckItem[] }>,
        iRes.json() as Promise<{ items: SpecInconsistency[] }>,
        sRes.json() as Promise<{ tables: TableDef[]; audit: SchemaAuditResult }>,
        rRes.json() as Promise<{
          roadmap: RoadmapItem[];
          securityRisks: SecurityRisk[];
          repoStructure: RepoNode[];
        }>,
        aRes.json() as Promise<{ artifacts: ArtifactMeta[] }>,
      ]);

      setHealth(hData);
      setEnvChecks(eData.checks);
      setInconsistencies(iData.items);
      setTables(sData.tables);
      setSchemaAudit(sData.audit);
      setRoadmap(rData.roadmap);
      setSecurityRisks(rData.securityRisks);
      setRepoStructure(rData.repoStructure);
      setArtifacts(aData.artifacts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat data Stage 1 dari server.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        inconsistencyCount={inconsistencies.length}
        tableCount={tables.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 whitespace-nowrap">BizFlow</span>
              <span aria-hidden="true" className="text-slate-300">/</span>
              <span className="font-medium text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </span>
            </nav>
          </div>

          <a
            href="/api/artifacts/schema_mysql_v2.sql?download=1"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            <Download className="w-4 h-4" />
            <span>
              <span className="sm:hidden">DDL</span>
              <span className="hidden sm:inline">Download MySQL DDL</span>
            </span>
          </a>
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {error && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-lg px-5 py-4 text-sm text-red-800 flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="text-xs font-semibold underline hover:text-red-900"
              >
                Coba lagi
              </button>
            </div>
          )}

          {loading && !health ? (
            <div className="space-y-4" aria-live="polite" aria-busy="true">
              <div className="h-8 w-80 bg-slate-200/70 rounded animate-pulse" />
              <div className="h-28 bg-slate-200/50 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="h-24 bg-slate-200/50 rounded-lg animate-pulse" />
                <div className="h-24 bg-slate-200/50 rounded-lg animate-pulse" />
                <div className="h-24 bg-slate-200/50 rounded-lg animate-pulse" />
                <div className="h-24 bg-slate-200/50 rounded-lg animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  health={health}
                  envChecks={envChecks}
                  schemaAudit={schemaAudit}
                  inconsistencyCount={inconsistencies.length}
                  artifacts={artifacts}
                  loading={loading}
                  onRefresh={() => void loadAll()}
                  onNavigateTab={setActiveTab}
                />
              )}
              {activeTab === 'analysis' && <AnalysisView items={inconsistencies} />}
              {activeTab === 'database' && (
                <DatabaseView tables={tables} audit={schemaAudit} />
              )}
              {activeTab === 'access-guard' && <AccessGuardView />}
              {activeTab === 'roadmap' && (
                <RoadmapSecurityView
                  roadmap={roadmap}
                  securityRisks={securityRisks}
                  repoStructure={repoStructure}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
