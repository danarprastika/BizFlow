import {
  Activity,
  Database,
  FileSearch,
  GitBranch,
  ShieldCheck,
  X,
} from 'lucide-react';

export type NavTab =
  | 'overview'
  | 'analysis'
  | 'database'
  | 'access-guard'
  | 'roadmap';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  inconsistencyCount: number;
  tableCount: number;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: typeof Activity;
}[] = [
  { id: 'overview', label: 'Environment & Gate', icon: Activity },
  { id: 'analysis', label: 'Spec Analysis', icon: FileSearch },
  { id: 'database', label: 'Database & DDL', icon: Database },
  { id: 'access-guard', label: 'Access Guard Lab', icon: ShieldCheck },
  { id: 'roadmap', label: 'Roadmap & Security', icon: GitBranch },
];

export function Sidebar({
  activeTab,
  onSelect,
  mobileOpen,
  onCloseMobile,
  inconsistencyCount,
  tableCount,
}: SidebarProps) {
  const handleClick = (id: NavTab) => {
    onSelect(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          BizFlow
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup navigasi"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Navigasi Tahap 1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count =
            item.id === 'analysis'
              ? inconsistencyCount
              : item.id === 'database'
                ? tableCount
                : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleClick(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700 ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && count > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums shrink-0 ${
                    active ? 'text-blue-700' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <div className="font-medium text-slate-700">Tahap 1</div>
        <div>Repository &amp; Environment</div>
        <div className="font-mono tabular-nums text-slate-400">Target: 31 Des 2026</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
