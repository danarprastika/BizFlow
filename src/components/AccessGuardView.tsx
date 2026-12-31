import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import type {
  AccessDecisionResult,
  AccessScope,
  MembershipStatus,
  OrgStatus,
  RoleCode,
} from '../core/types';

const ROLES: RoleCode[] = [
  'OWNER',
  'ADMIN',
  'MANAGER',
  'SUPERVISOR',
  'STAFF',
  'ACCOUNTANT',
  'AUDITOR',
  'VIEWER',
];

const ALL_MODULES = ['CATALOG', 'WAREHOUSES', 'INVENTORY', 'SALES', 'CUSTOMERS', 'FINANCE', 'REPORTS'];

export function AccessGuardView() {
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [sessionRevoked, setSessionRevoked] = useState(false);
  const [activeOrgId, setActiveOrgId] = useState('org-retail-a');
  const [clientSuppliedOrgId, setClientSuppliedOrgId] = useState('');
  const [targetResourceOrgId, setTargetResourceOrgId] = useState('org-retail-a');
  const [organizationStatus, setOrganizationStatus] = useState<OrgStatus>('active');
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus>('active');
  const [roleCode, setRoleCode] = useState<RoleCode>('MANAGER');
  const [requiredModule, setRequiredModule] = useState('INVENTORY');
  const [enabledModules, setEnabledModules] = useState<string[]>([
    'CATALOG',
    'WAREHOUSES',
    'INVENTORY',
    'SALES',
    'CUSTOMERS',
  ]);
  const [requiredPermission, setRequiredPermission] = useState('inventory.adjust');
  const [accessScope, setAccessScope] = useState<AccessScope>('assigned_branches');
  const [assignedBranchIds, setAssignedBranchIds] = useState('br-jakarta');
  const [targetBranchId, setTargetBranchId] = useState('br-jakarta');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    evaluatedAtUtc: string;
    requestId: string;
    decision: AccessDecisionResult;
  } | null>(null);

  const toggleModule = (mod: string) => {
    setEnabledModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const applyPreset = (preset: 'happy' | 'spoof' | 'cross-tenant' | 'disabled-mod' | 'branch') => {
    setError(null);
    setIsAuthenticated(true);
    setSessionRevoked(false);
    setOrganizationStatus('active');
    setMembershipStatus('active');
    setActiveOrgId('org-retail-a');
    setEnabledModules(['CATALOG', 'WAREHOUSES', 'INVENTORY', 'SALES', 'CUSTOMERS']);
    setRequiredModule('INVENTORY');
    setRequiredPermission('inventory.adjust');
    setRoleCode('MANAGER');
    setAccessScope('assigned_branches');
    setAssignedBranchIds('br-jakarta');
    setTargetBranchId('br-jakarta');
    setClientSuppliedOrgId('');
    setTargetResourceOrgId('org-retail-a');

    if (preset === 'spoof') {
      setClientSuppliedOrgId('org-services-b');
      setTargetResourceOrgId('org-services-b');
    } else if (preset === 'cross-tenant') {
      setTargetResourceOrgId('org-services-b');
    } else if (preset === 'disabled-mod') {
      setRoleCode('OWNER');
      setEnabledModules(['CATALOG']);
    } else if (preset === 'branch') {
      setTargetBranchId('br-bekasi');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/verify/access-decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isAuthenticated,
          sessionRevoked,
          activeOrgId,
          clientSuppliedOrgId: clientSuppliedOrgId || undefined,
          targetResourceOrgId,
          organizationStatus,
          membershipStatus,
          roleCode,
          requiredModule,
          enabledModules,
          requiredPermission,
          accessScope,
          assignedBranchIds: assignedBranchIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          targetBranchId: targetBranchId || undefined,
          metadata: {
            note: 'stage1_guard_check',
            password: 'demo-input-should-redact',
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Gagal mengevaluasi aturan akses.');
        return;
      }
      setResult(data);
    } catch {
      setError('Gagal menghubungi endpoint /api/verify/access-decision.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2 border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Access Guard Lab (8-Step Server Decision)
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Uji logika otorisasi multi-tenant BizFlow secara langsung melalui endpoint backend <span className="font-mono text-xs text-slate-800">POST /api/verify/access-decision</span>. Engine ini menggunakan kode murni yang sama dengan unit test Tahap 1.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500 mr-1">Skenario cepat:</span>
        <button
          type="button"
          onClick={() => applyPreset('happy')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          Request Valid
        </button>
        <button
          type="button"
          onClick={() => applyPreset('spoof')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          Tenant Spoofing
        </button>
        <button
          type="button"
          onClick={() => applyPreset('cross-tenant')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          IDOR Lintas Tenant
        </button>
        <button
          type="button"
          onClick={() => applyPreset('disabled-mod')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          Modul Nonaktif
        </button>
        <button
          type="button"
          onClick={() => applyPreset('branch')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          Luar Cabang
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isAuthenticated}
                onChange={(e) => setIsAuthenticated(e.target.checked)}
                className="w-4 h-4 accent-blue-700"
              />
              <span>Terautentikasi</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sessionRevoked}
                onChange={(e) => setSessionRevoked(e.target.checked)}
                className="w-4 h-4 accent-blue-700"
              />
              <span>Sesi Dicabut</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Active Org (dari Sesi Server)</span>
              <input
                type="text"
                value={activeOrgId}
                onChange={(e) => setActiveOrgId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Client-Supplied Org ID (opsional)</span>
              <input
                type="text"
                value={clientSuppliedOrgId}
                onChange={(e) => setClientSuppliedOrgId(e.target.value)}
                placeholder="Kosongkan jika tidak dikirim"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Pemilik Resource Target Org</span>
              <input
                type="text"
                value={targetResourceOrgId}
                onChange={(e) => setTargetResourceOrgId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Role Organisasi</span>
              <select
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value as RoleCode)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Status Organisasi</span>
              <select
                value={organizationStatus}
                onChange={(e) => setOrganizationStatus(e.target.value as OrgStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              >
                <option value="active">active</option>
                <option value="suspended">suspended</option>
                <option value="archived">archived</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Status Membership</span>
              <select
                value={membershipStatus}
                onChange={(e) => setMembershipStatus(e.target.value as MembershipStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              >
                <option value="active">active</option>
                <option value="invited">invited</option>
                <option value="suspended">suspended</option>
                <option value="removed">removed</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Modul yang Diperlukan</span>
              <select
                value={requiredModule}
                onChange={(e) => setRequiredModule(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              >
                {ALL_MODULES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Permission Code</span>
              <input
                type="text"
                value={requiredPermission}
                onChange={(e) => setRequiredPermission(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Access Scope</span>
              <select
                value={accessScope}
                onChange={(e) => setAccessScope(e.target.value as AccessScope)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              >
                <option value="assigned_branches">assigned_branches</option>
                <option value="all_branches">all_branches</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Target Branch ID</span>
              <input
                type="text"
                value={targetBranchId}
                onChange={(e) => setTargetBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Assigned Branch IDs (pisahkan koma)</span>
            <input
              type="text"
              value={assignedBranchIds}
              onChange={(e) => setAssignedBranchIds(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </label>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-700">
              Modul Aktif pada <span className="font-mono">organization_modules</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALL_MODULES.map((m) => {
                const active = enabledModules.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleModule(m)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {error && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{submitting ? 'Mengevaluasi...' : 'Jalankan Evaluasi Server'}</span>
          </button>
        </form>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Hasil Evaluasi Server</h2>
            {result && (
              <span className="text-xs font-mono text-slate-500">
                req {result.requestId}
              </span>
            )}
          </div>

          {!result ? (
            <div className="p-6 text-sm text-slate-500 leading-relaxed">
              Pilih skenario atau ubah parameter di sebelah kiri, lalu tekan <strong>Jalankan Evaluasi Server</strong> untuk menguji pipeline otorisasi 8 langkah secara langsung.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              <div className="p-5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      result.decision.allowed ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {result.decision.allowed ? 'ALLOWED' : 'DENIED'} · HTTP {result.decision.httpStatus}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    {result.decision.reasonCode}
                  </span>
                </div>
                <p className="text-sm text-slate-700">{result.decision.summary}</p>
              </div>

              <div className="p-5 space-y-3">
                <div className="text-xs font-semibold text-slate-700">Jejak Gerbang Server</div>
                <ol className="space-y-2.5">
                  {result.decision.steps.map((s) => (
                    <li key={s.step} className="text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {s.step}. {s.name}
                        </span>
                        <span className={s.passed ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                          {s.passed ? 'PASS' : 'BLOCK'}
                        </span>
                      </div>
                      <div className="text-slate-600">{s.detail}</div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="p-5 bg-slate-50/70 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Metadata Audit Log Tersanitasi
                </div>
                <pre className="text-[11px] font-mono text-slate-700 overflow-x-auto leading-relaxed">
                  {JSON.stringify(result.decision.sanitizedAuditMetadata, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
