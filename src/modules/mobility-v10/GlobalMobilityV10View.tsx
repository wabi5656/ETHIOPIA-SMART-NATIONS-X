import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Bus,
  ClipboardCheck,
  Construction,
  Globe,
  ParkingSquare,
  ShieldCheck,
  Truck,
  Users,
  WifiOff,
} from 'lucide-react';
import type {
  FreightShipmentRecord,
  InstitutionalIntegrationItem,
  ParkingFacilityRecord,
  RoadIncidentRecord,
  RoadMaintenanceReport,
  SchoolMobilityProfile,
  TrafficEventRecord,
  VehicleMaintenanceLog,
} from '../../types/globalMobilityV10.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface GlobalMobilityV10ViewProps {
  authToken: string | null;
  userRole?: string;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type V10Tab = 'traffic' | 'maintenance' | 'parking_freight' | 'school' | 'brain' | 'gateways' | 'control' | 'report';

interface PublicOverview {
  updatedAt: string;
  honestyNotice: string;
  trafficEvents: TrafficEventRecord[];
  roadIncidents: RoadIncidentRecord[];
  roadMaintenance: RoadMaintenanceReport[];
  parkingFacilities: ParkingFacilityRecord[];
  institutionalIntegrations: InstitutionalIntegrationItem[];
  intelligence: {
    metrics: Record<string, number>;
    recurringIncidentLocations: Array<{ location: string; count: number }>;
    recommendations: string[];
    dataLimitationNotice: string;
  };
}

const CACHE_KEY = 'esnx_mobility_v10_overview_v1';

export const GlobalMobilityV10View: React.FC<GlobalMobilityV10ViewProps> = ({
  authToken,
  userRole,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<V10Tab>('traffic');
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [offlineCache, setOfflineCache] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Traffic form
  const [tCity, setTCity] = useState('Addis Ababa');
  const [tCorridor, setTCorridor] = useState('');
  const [tSeverity, setTSeverity] = useState<TrafficEventRecord['severity']>('moderate');
  const [tCause, setTCause] = useState('');
  const [tAlt, setTAlt] = useState('');
  const [tConsent, setTConsent] = useState(false);

  // Incident form
  const [iLoc, setILoc] = useState('');
  const [iCat, setICat] = useState<RoadIncidentRecord['category']>('hazard');
  const [iDesc, setIDesc] = useState('');
  const [iConsent, setIConsent] = useState(false);

  // Road maintenance form
  const [mLoc, setMLoc] = useState('');
  const [mType, setMType] = useState<RoadMaintenanceReport['issueType']>('pothole');
  const [mDesc, setMDesc] = useState('');
  const [mConsent, setMConsent] = useState(false);

  // Parking & Freight
  const [pfName, setPfName] = useState('');
  const [pfCity, setPfCity] = useState('Addis Ababa');
  const [pfRate, setPfRate] = useState('20');
  const [frCargo, setFrCargo] = useState('');
  const [frOrigin, setFrOrigin] = useState('Addis Ababa');
  const [frDest, setFrDest] = useState('Adama');
  const [frQuote, setFrQuote] = useState('');
  const [shipments, setShipments] = useState<FreightShipmentRecord[]>([]);

  // School mobility (strict child privacy)
  const [scSchool, setScSchool] = useState('');
  const [scAccess, setScAccess] = useState('');
  const [scApprove, setScApprove] = useState(true);
  const [schoolProfiles, setSchoolProfiles] = useState<SchoolMobilityProfile[]>([]);

  // Fleet maintenance + Admin dashboard
  const [vmCode, setVmCode] = useState('');
  const [vmType, setVmType] = useState('Oil & Brake Service');
  const [vmCost, setVmCost] = useState('');
  const [maintLogs, setMaintLogs] = useState<VehicleMaintenanceLog[]>([]);

  // 5-category report
  const [implReport, setImplReport] = useState<{
    version: string;
    storageMode: string;
    categories: Array<{ category: string; items: string[] }>;
  } | null>(null);

  const canAdmin = Boolean(
    userRole && ['national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar'].includes(userRole),
  );

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/mobility-v10/public-overview');
      if (!res.ok) throw new Error('err');
      const d = (await res.json()) as PublicOverview;
      setOverview(d);
      setOfflineCache(false);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch { /* ignore */ }
    } catch {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        setOverview(JSON.parse(raw) as PublicOverview);
        setOfflineCache(true);
      }
    }
  }, []);

  const loadProtected = useCallback(async () => {
    if (!authToken) return;
    const h = { Authorization: `Bearer ${authToken}` };
    try {
      const [fr, sc] = await Promise.all([
        fetch('/api/mobility-v10/freight', { headers: h }),
        fetch('/api/mobility-v10/school-mobility', { headers: h }),
      ]);
      if (fr.ok) setShipments((await fr.json()).shipments || []);
      if (sc.ok) setSchoolProfiles((await sc.json()).profiles || []);
      if (canAdmin) {
        const dash = await fetch('/api/mobility-v10/admin/dashboard', { headers: h });
        if (dash.ok) setMaintLogs((await dash.json()).maintenanceLogs || []);
      }
    } catch { /* ignore offline */ }
  }, [authToken, canAdmin]);

  useEffect(() => {
    void loadOverview();
    void loadProtected();
    fetch('/api/mobility-v10/implementation-report')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setImplReport(d))
      .catch(() => {});
  }, [loadOverview, loadProtected]);

  const needLogin = () => {
    if (!authToken) { onRequireAuth(); return true; }
    return false;
  };

  const tabs: Array<{ id: V10Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'traffic', label: 'Traffic & Safety', icon: AlertTriangle },
    { id: 'maintenance', label: 'Road Maint.', icon: Construction },
    { id: 'parking_freight', label: 'Parking & Freight', icon: Truck },
    { id: 'school', label: 'School & Access', icon: Users },
    { id: 'brain', label: 'AI Brain & Fleet', icon: Brain },
    { id: 'gateways', label: 'Gov Gateways', icon: Globe },
    { id: 'control', label: 'Control Desk', icon: ShieldCheck },
    { id: 'report', label: 'v10 Report', icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              ESN-X Version 10.0 · Global Smart Mobility
            </p>
            <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <Bus className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="min-w-0 break-words">SMART MOBILITY & TRANSPORT INTELLIGENCE</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Traffic, road safety, road maintenance, parking, freight logistics, child-safe school mobility, AI demand intelligence, and institutional gateways.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate('ethio-smart-transit')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800">
              Transit X & Auto Fare (v6–7)
            </button>
            <button type="button" onClick={() => onNavigate('smart-transport-hub')} className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              Legacy Schedules
            </button>
          </div>
        </div>
        {offlineCache && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            Offline mode: displaying locally cached overview.
          </p>
        )}
      </div>

      {notice && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id); setError(''); }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${
                tab === t.id ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TRAFFIC & SAFETY */}
      {tab === 'traffic' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Emergency Notice: ESN-X does NOT replace police, ambulance, or fire dispatch. In life-threatening emergencies, call your official local emergency number directly.
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (needLogin()) return;
                const res = await fetch('/api/mobility-v10/traffic', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ city: tCity, corridor: tCorridor, severity: tSeverity, causeSummary: tCause, alternativeRouteNote: tAlt, locationConsentGranted: tConsent }),
                });
                if (res.ok) {
                  setTCorridor(''); setTCause(''); setTAlt('');
                  setNotice('Traffic condition report saved (labeled user_report_unverified unless submitted by operator/authority).');
                  await loadOverview();
                }
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Report Traffic / Congestion</h2>
              <div className="grid grid-cols-2 gap-2">
                <input value={tCity} onChange={(e) => setTCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <select value={tSeverity} onChange={(e) => setTSeverity(e.target.value as TrafficEventRecord['severity'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                  <option value="road_closed">Road Closed</option>
                </select>
              </div>
              <input required value={tCorridor} onChange={(e) => setTCorridor(e.target.value)} placeholder="Corridor (e.g. Bole Road)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required value={tCause} onChange={(e) => setTCause(e.target.value)} placeholder="Cause / observation" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={tAlt} onChange={(e) => setTAlt(e.target.value)} placeholder="Alternative route suggestion (optional)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <input type="checkbox" checked={tConsent} onChange={(e) => setTConsent(e.target.checked)} /> I consent to attaching location info.
              </label>
              <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Submit Traffic Report</button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (needLogin()) return;
                const res = await fetch('/api/mobility-v10/incidents', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ city: tCity, corridorOrLocation: iLoc, category: iCat, description: iDesc, locationConsentGranted: iConsent }),
                });
                const d = await res.json();
                if (res.ok) {
                  setILoc(''); setIDesc('');
                  setNotice(`Road incident ${d.incident.incidentRef} recorded. ${d.emergencyReminder}`);
                  await loadOverview();
                }
              }}
              className="space-y-2 rounded-xl border border-rose-200 bg-white p-4 dark:border-rose-900 dark:bg-slate-900"
            >
              <h2 className="text-sm font-extrabold text-rose-800 dark:text-rose-300">Report Road Safety Incident / Hazard</h2>
              <input required value={iLoc} onChange={(e) => setILoc(e.target.value)} placeholder="Location / Junction" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <select value={iCat} onChange={(e) => setICat(e.target.value as RoadIncidentRecord['category'])} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="hazard">Hazard</option>
                <option value="accident">Accident</option>
                <option value="obstruction">Obstruction</option>
                <option value="signal_failure">Signal Failure</option>
                <option value="pedestrian_risk">Pedestrian Risk</option>
                <option value="flooding">Flooding</option>
              </select>
              <textarea required rows={2} value={iDesc} onChange={(e) => setIDesc(e.target.value)} placeholder="Factual incident details..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <input type="checkbox" checked={iConsent} onChange={(e) => setIConsent(e.target.checked)} /> I consent to attaching location info.
              </label>
              <button type="submit" className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white">Submit Incident</button>
            </form>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(overview?.trafficEvents || []).map((t) => (
              <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="font-bold text-slate-950 dark:text-white">{t.city} · {t.corridor} ({t.severity})</p>
                <p className="text-slate-700 dark:text-slate-300">{t.causeSummary} · {t.sourceType}</p>
              </div>
            ))}
            {(overview?.roadIncidents || []).map((inc) => (
              <div key={inc.id} className="rounded-lg border border-rose-200 bg-white p-3 text-xs dark:border-rose-900 dark:bg-slate-900">
                <p className="font-mono font-bold text-rose-800 dark:text-rose-300">{inc.incidentRef} · {inc.category} ({inc.status})</p>
                <p className="text-slate-800 dark:text-slate-200">{inc.corridorOrLocation} — {inc.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ROAD MAINTENANCE */}
      {tab === 'maintenance' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (needLogin()) return;
              const res = await fetch('/api/mobility-v10/maintenance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ city: tCity, locationLabel: mLoc, issueType: mType, description: mDesc, locationConsentGranted: mConsent }),
              });
              const d = await res.json();
              if (res.ok) {
                setMLoc(''); setMDesc('');
                setNotice(`Maintenance ticket ${d.report.ticketRef} created.`);
                await loadOverview();
              }
            }}
            className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Report Damaged Road / Infrastructure</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <input required value={mLoc} onChange={(e) => setMLoc(e.target.value)} placeholder="Street / Location" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <select value={mType} onChange={(e) => setMType(e.target.value as RoadMaintenanceReport['issueType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="pothole">Pothole</option>
                <option value="damaged_road">Damaged Road</option>
                <option value="blocked_drainage">Blocked Drainage</option>
                <option value="missing_signage">Missing Signage</option>
                <option value="broken_lighting">Broken Lighting</option>
                <option value="unsafe_crossing">Unsafe Crossing</option>
              </select>
            </div>
            <textarea required rows={2} value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Describe road damage..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <input type="checkbox" checked={mConsent} onChange={(e) => setMConsent(e.target.checked)} /> I consent to sharing location details with road maintenance agencies.
            </label>
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Submit Maintenance Ticket</button>
          </form>

          {(overview?.roadMaintenance || []).map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-mono font-bold text-slate-950 dark:text-white">{r.ticketRef} · {r.issueType} · {r.locationLabel}</p>
                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">{r.repairStatus}</span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{r.description} · {r.assignedAgency}</p>
            </div>
          ))}
        </div>
      )}

      {/* PARKING & FREIGHT */}
      {tab === 'parking_freight' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-950 dark:text-white">
              <ParkingSquare className="h-4 w-4 text-emerald-700" />
              Smart Parking Facilities
            </h2>
            {canAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/mobility-v10/parking/facilities', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                    body: JSON.stringify({ name: pfName, city: pfCity, ratePerHour: Number(pfRate) }),
                  });
                  if (res.ok) { setPfName(''); setNotice('Parking facility registered (occupancy: unavailable_no_sensor).'); await loadOverview(); }
                }}
                className="flex flex-wrap gap-2"
              >
                <input required value={pfName} onChange={(e) => setPfName(e.target.value)} placeholder="Facility name" className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input value={pfCity} onChange={(e) => setPfCity(e.target.value)} placeholder="City" className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input type="number" value={pfRate} onChange={(e) => setPfRate(e.target.value)} placeholder="ETB/h" className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <button type="submit" className="rounded bg-emerald-700 px-3 py-1 text-xs font-bold text-white">Add</button>
              </form>
            )}
            {(overview?.parkingFacilities || []).length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">No parking facilities registered yet. Zero fake occupancy counters shown.</p>
            ) : (
              (overview?.parkingFacilities || []).map((f) => (
                <div key={f.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                  <p className="font-bold text-slate-950 dark:text-white">{f.name} · {f.city}</p>
                  <p className="text-slate-700 dark:text-slate-300">{f.ratePerHour} {f.currencyCode}/hr · Occupancy: {f.occupancySource}</p>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-950 dark:text-white">
              <Truck className="h-4 w-4 text-emerald-700" />
              Freight & Logistics Requests
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (needLogin()) return;
                const res = await fetch('/api/mobility-v10/freight', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ cargoSummary: frCargo, originCity: frOrigin, destinationCity: frDest, quotedCharge: Number(frQuote) }),
                });
                const d = await res.json();
                if (res.ok) { setFrCargo(''); setFrQuote(''); setNotice(`Freight request ${d.shipment.shipmentRef} created.`); await loadProtected(); }
              }}
              className="grid gap-2 sm:grid-cols-2"
            >
              <input required value={frCargo} onChange={(e) => setFrCargo(e.target.value)} placeholder="Cargo description" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required value={frOrigin} onChange={(e) => setFrOrigin(e.target.value)} placeholder="Origin city" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required value={frDest} onChange={(e) => setFrDest(e.target.value)} placeholder="Destination city" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required type="number" value={frQuote} onChange={(e) => setFrQuote(e.target.value)} placeholder="Quoted ETB" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Request Freight</button>
            </form>
            {shipments.map((s) => (
              <div key={s.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <p className="font-mono font-bold text-slate-950 dark:text-white">{s.shipmentRef} · {s.originCity} → {s.destinationCity}</p>
                <p className="text-slate-700 dark:text-slate-300">{s.cargoSummary} · {s.totalEstimated} {s.currencyCode} · {s.status}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SCHOOL & ACCESSIBLE MOBILITY */}
      {tab === 'school' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            Child Privacy Protection: Student mobility profiles use masked references only (STU-MASK-*). Children&apos;s live locations are permanently disabled from public view.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (needLogin()) return;
              const res = await fetch('/api/mobility-v10/school-mobility', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ schoolName: scSchool, accessibilityNeeds: scAccess, parentNotificationsApproved: scApprove }),
              });
              const d = await res.json();
              if (res.ok) { setScSchool(''); setScAccess(''); setNotice(`Protected profile ${d.profile.maskedStudentRef} saved.`); await loadProtected(); }
            }}
            className="grid gap-2 sm:grid-cols-2"
          >
            <input required value={scSchool} onChange={(e) => setScSchool(e.target.value)} placeholder="School Name" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input value={scAccess} onChange={(e) => setScAccess(e.target.value)} placeholder="Accessibility needs (optional)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 sm:col-span-2 dark:text-slate-200">
              <input type="checkbox" checked={scApprove} onChange={(e) => setScApprove(e.target.checked)} />
              Guardian approves private boarding/arrival notifications (never public).
            </label>
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white sm:w-fit">Save Protected Profile</button>
          </form>
          {schoolProfiles.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <p className="font-mono font-bold text-slate-950 dark:text-white">{p.maskedStudentRef} · {p.schoolName}</p>
              <p className="text-slate-700 dark:text-slate-300">Accessibility: {p.accessibilityNeeds} · Public GPS: DISABLED</p>
            </div>
          ))}
        </div>
      )}

      {/* AI BRAIN & FLEET MAINTENANCE */}
      {tab === 'brain' && (
        <div className="space-y-4">
          {overview?.intelligence && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">AI Transport Intelligence Brain (Real Records Only)</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Object.entries(overview.intelligence.metrics).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <p className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">{k}</p>
                    <p className="font-mono text-xl font-black tabular-nums text-slate-950 dark:text-white">{v}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-1 text-xs">
                {overview.intelligence.recommendations.map((rec) => (
                  <p key={rec} className="font-semibold text-emerald-900 dark:text-emerald-300">• {rec}</p>
                ))}
                <p className="text-slate-600 dark:text-slate-400">{overview.intelligence.dataLimitationNotice}</p>
              </div>
            </div>
          )}

          {canAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch('/api/mobility-v10/fleet-maintenance', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ vehicleCode: vmCode, serviceType: vmType, costAmount: Number(vmCost) || 0 }),
                });
                if (res.ok) { setVmCode(''); setVmCost(''); setNotice('Fleet maintenance log saved.'); await loadProtected(); }
              }}
              className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <input required value={vmCode} onChange={(e) => setVmCode(e.target.value)} placeholder="Vehicle Code" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required value={vmType} onChange={(e) => setVmType(e.target.value)} placeholder="Service Type" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input type="number" value={vmCost} onChange={(e) => setVmCost(e.target.value)} placeholder="Cost ETB" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Log Service</button>
            </form>
          )}
          {maintLogs.map((l) => (
            <div key={l.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="font-mono font-bold text-slate-950 dark:text-white">{l.vehicleCode}</span> — {l.serviceType} · {l.costAmount} {l.currencyCode} ({l.serviceDate})
            </div>
          ))}
        </div>
      )}

      {/* GOV GATEWAYS */}
      {tab === 'gateways' && (
        <div className="grid gap-3 md:grid-cols-2">
          {(overview?.institutionalIntegrations || []).map((g) => (
            <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300">{g.connectionStatus}</p>
              <p className="text-sm font-extrabold text-slate-950 dark:text-white">{g.institutionName}</p>
              <p className="text-slate-700 dark:text-slate-300">{g.institutionType} · {g.protocolLabel}</p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">{g.notes}</p>
            </div>
          ))}
        </div>
      )}

      {/* CONTROL DASHBOARD */}
      {tab === 'control' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
          {!authToken || !canAdmin ? (
            <p className="font-bold text-amber-900 dark:text-amber-300">Administrator role required to view National Transport Control logs.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-extrabold text-slate-950 dark:text-white">National Transport Control Snapshot</p>
              <p className="text-slate-700 dark:text-slate-300">
                Active Traffic Reports: {overview?.intelligence.metrics.activeTrafficReports ?? 0} · Incidents: {overview?.intelligence.metrics.totalRoadIncidents ?? 0} · Open Maintenance: {overview?.intelligence.metrics.openRoadMaintenance ?? 0} · Fare Complaints: {overview?.intelligence.metrics.fareDiscrepancyComplaints ?? 0}
              </p>
              <button type="button" onClick={() => onNavigate('ethio-smart-transit')} className="rounded bg-emerald-700 px-3 py-1.5 font-bold text-white">
                Manage Vehicles, Tariffs & Complaints
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5-CATEGORY IMPLEMENTATION REPORT */}
      {tab === 'report' && (
        <div className="space-y-3">
          {(implReport?.categories || []).map((cat) => (
            <div key={cat.category} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-extrabold text-slate-950 dark:text-white">{cat.category}</p>
              <ul className="mt-1.5 space-y-1 text-slate-800 dark:text-slate-200">
                {cat.items.map((item) => <li key={item}>• {item}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
