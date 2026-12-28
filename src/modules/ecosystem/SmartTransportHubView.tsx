import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bus, Car, MapPin, Package, Search, ShieldCheck, Ticket, TriangleAlert } from 'lucide-react';
import type {
  DeliveryTrackingRecord,
  ParkingZoneRecord,
  TrafficIncidentRecord,
  TransportRouteSchedule,
} from '../../types/masterEcosystem.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface SmartTransportHubViewProps {
  authToken: string | null;
  userName: string;
  onRequireAuth: () => void;
  onNavigate: (module: ModuleKey) => void;
}

type TransportTab = 'schedules' | 'traffic' | 'parking' | 'delivery' | 'integrations';

export const SmartTransportHubView: React.FC<SmartTransportHubViewProps> = ({
  authToken,
  userName,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<TransportTab>('schedules');
  const [search, setSearch] = useState('');
  const [schedules, setSchedules] = useState<TransportRouteSchedule[]>([]);
  const [traffic, setTraffic] = useState<TrafficIncidentRecord[]>([]);
  const [parking, setParking] = useState<ParkingZoneRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryTrackingRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Schedule form
  const [routeCode, setRouteCode] = useState('');
  const [operator, setOperator] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [fareEtb, setFareEtb] = useState('25');
  const [times, setTimes] = useState('06:30, 09:00, 14:00, 17:30');

  // Traffic form
  const [corridor, setCorridor] = useState('');
  const [trfRegion, setTrfRegion] = useState('Addis Ababa');
  const [trfSeverity, setTrfSeverity] = useState<'low' | 'moderate' | 'high'>('moderate');
  const [trfSummary, setTrfSummary] = useState('');

  // Parking form
  const [prkName, setPrkName] = useState('');
  const [prkCity, setPrkCity] = useState('Addis Ababa');
  const [prkTotal, setPrkTotal] = useState('100');
  const [prkAvail, setPrkAvail] = useState('45');
  const [prkRate, setPrkRate] = useState('20');

  // Delivery form
  const [dlvRecipient, setDlvRecipient] = useState('');
  const [dlvOrigin, setDlvOrigin] = useState('Addis Ababa');
  const [dlvDest, setDlvDest] = useState('Adama');
  const [dlvSummary, setDlvSummary] = useState('');

  const loadData = useCallback(async () => {
    try {
      const endpoint = authToken ? '/api/master-plan/state' : '/api/master-plan/public-directory';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      setSchedules(data.transportSchedules || []);
      setTraffic(data.trafficIncidents || []);
      setParking(data.parkingZones || []);
      setDeliveries(data.deliveries || []);
    } catch {
      setError('Could not load transportation data.');
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const mutate = async (url: string, method: 'POST' | 'PATCH', body: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    if (!authToken) {
      onRequireAuth();
      return null;
    }
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || 'Operation failed.');
      return null;
    }
    return data;
  };

  const filteredSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return schedules;
    return schedules.filter((s) => `${s.routeCode} ${s.operator} ${s.origin} ${s.destination} ${s.mode}`.toLowerCase().includes(q));
  }, [schedules, search]);

  const tabs: Array<{ id: TransportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'schedules', label: 'Bus & Route Schedules', icon: Bus },
    { id: 'traffic', label: 'Traffic Alerts', icon: TriangleAlert },
    { id: 'parking', label: 'Parking Zones', icon: Car },
    { id: 'delivery', label: 'Delivery Tracking', icon: Package },
    { id: 'integrations', label: 'Ticketing & Vehicle APIs', icon: Ticket },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Section 7 · Smart Transportation System
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Transit Schedules, Traffic, Parking &amp; Delivery
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Public transit routes, citizen traffic alerts, parking availability, parcel tracking, and official ticketing/vehicle integration status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('national-integrations')}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Transport API Agreements</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <span className="font-semibold text-emerald-950 dark:text-emerald-200">
          Need FROM → TO distance (km) fare calculation, digital ticket receipts, or overcharging reports?
        </span>
        <button
          type="button"
          onClick={() => onNavigate('ethio-smart-transit')}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
        >
          Open Ethio Smart Transit X
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'schedules' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search origin, destination, route code, or operator…"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Route</th>
                    <th className="px-4 py-2.5 font-medium">Corridor</th>
                    <th className="px-4 py-2.5 font-medium">Departures</th>
                    <th className="px-4 py-2.5 text-right font-medium">Fare (ETB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredSchedules.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {s.routeCode}
                        <p className="font-sans text-[11px] font-normal text-slate-500">{s.mode}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {s.origin} → {s.destination}
                        <p className="text-[11px] text-slate-500">{s.operator}</p>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {s.departureTimes.join(' · ')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                        {s.fareEtb.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate('/api/master-plan/transport/schedules', 'POST', {
                routeCode,
                operator,
                origin,
                destination,
                fareEtb: Number(fareEtb),
                departureTimes: times,
              });
              if (res) {
                setRouteCode('');
                setOperator('');
                setOrigin('');
                setDestination('');
                setNotice('Bus route schedule saved.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add Route Schedule</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={routeCode}
                onChange={(e) => setRouteCode(e.target.value)}
                placeholder="Code (e.g. AA-12)"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={fareEtb}
                onChange={(e) => setFareEtb(e.target.value)}
                placeholder="Fare ETB"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <input
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
              placeholder="Operator name"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              required
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Origin station"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Destination station"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              value={times}
              onChange={(e) => setTimes(e.target.value)}
              placeholder="Departure times (comma-separated)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Save Schedule
            </button>
          </form>
        </div>
      )}

      {tab === 'traffic' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate('/api/master-plan/transport/traffic', 'POST', {
                corridor,
                region: trfRegion,
                severity: trfSeverity,
                summary: trfSummary,
              });
              if (res) {
                setCorridor('');
                setTrfSummary('');
                setNotice('Traffic alert published.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Report Traffic Alert</h3>
            <input
              required
              value={corridor}
              onChange={(e) => setCorridor(e.target.value)}
              placeholder="Road / corridor (e.g. Ring Road)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={trfRegion}
                onChange={(e) => setTrfRegion(e.target.value)}
                placeholder="City / Region"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                value={trfSeverity}
                onChange={(e) => setTrfSeverity(e.target.value as 'low' | 'moderate' | 'high')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            <textarea
              required
              rows={2}
              value={trfSummary}
              onChange={(e) => setTrfSummary(e.target.value)}
              placeholder="Describe congestion, detour, or road hazard"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Post Alert
            </button>
          </form>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {traffic.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No active traffic alerts reported.</p>
            ) : (
              traffic.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.corridor}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.region} · Severity: {t.severity} · {t.status} · Reported by {t.reportedBy}
                    </p>
                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{t.summary}</p>
                  </div>
                  {t.status === 'active' && authToken && (
                    <button
                      type="button"
                      onClick={async () => {
                        await mutate(`/api/master-plan/transport/traffic/${t.id}/clear`, 'PATCH', {});
                        await loadData();
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Mark Cleared
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'parking' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {parking.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>{p.name}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {p.city} · {p.ratePerHourEtb} ETB/hr · {p.status}
                  </p>
                </div>
                <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {p.availableSpaces} / {p.totalSpaces} open
                </p>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate('/api/master-plan/transport/parking', 'POST', {
                name: prkName,
                city: prkCity,
                totalSpaces: Number(prkTotal),
                availableSpaces: Number(prkAvail),
                ratePerHourEtb: Number(prkRate),
              });
              if (res) {
                setPrkName('');
                setNotice('Parking zone registered.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add Parking Zone</h3>
            <input
              required
              value={prkName}
              onChange={(e) => setPrkName(e.target.value)}
              placeholder="Parking zone name"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              value={prkCity}
              onChange={(e) => setPrkCity(e.target.value)}
              placeholder="City"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                value={prkTotal}
                onChange={(e) => setPrkTotal(e.target.value)}
                placeholder="Total"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={prkAvail}
                onChange={(e) => setPrkAvail(e.target.value)}
                placeholder="Open"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={prkRate}
                onChange={(e) => setPrkRate(e.target.value)}
                placeholder="ETB/h"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Save Zone
            </button>
          </form>
        </div>
      )}

      {tab === 'delivery' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate('/api/master-plan/transport/deliveries', 'POST', {
                senderName: userName,
                recipientName: dlvRecipient,
                originCity: dlvOrigin,
                destinationCity: dlvDest,
                parcelSummary: dlvSummary,
              });
              if (res) {
                setDlvRecipient('');
                setDlvSummary('');
                setNotice(`Parcel registered with tracking code ${(res as DeliveryTrackingRecord).trackingCode}.`);
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Register Parcel Tracking</h3>
            <input
              required
              value={dlvRecipient}
              onChange={(e) => setDlvRecipient(e.target.value)}
              placeholder="Recipient name"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={dlvOrigin}
                onChange={(e) => setDlvOrigin(e.target.value)}
                placeholder="Origin city"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                required
                value={dlvDest}
                onChange={(e) => setDlvDest(e.target.value)}
                placeholder="Destination city"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <input
              value={dlvSummary}
              onChange={(e) => setDlvSummary(e.target.value)}
              placeholder="Parcel contents summary"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Generate Tracking Code
            </button>
          </form>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {!authToken ? (
              <p className="p-6 text-sm text-slate-500">Sign in to register and track parcel deliveries.</p>
            ) : deliveries.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No parcels registered yet.</p>
            ) : (
              deliveries.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{d.trackingCode}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {d.originCity} → {d.destinationCity} · To: {d.recipientName} · {d.parcelSummary}
                    </p>
                  </div>
                  <select
                    value={d.status}
                    onChange={async (e) => {
                      await mutate(`/api/master-plan/transport/deliveries/${d.id}/status`, 'PATCH', {
                        status: e.target.value,
                      });
                      await loadData();
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <option value="registered">Registered</option>
                    <option value="in_transit">In Transit</option>
                    <option value="out_for_delivery">Out for Delivery</option>
                    <option value="delivered">Delivered</option>
                  </select>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {[
            {
              title: 'Digital Ticketing Integration',
              agency: 'City Bus / Intercity Operators & Licensed PSPs',
              note: 'Integration Required — live ticket issuance activates only after operator fare API and Telebirr/bank merchant agreements.',
            },
            {
              title: 'Vehicle Registration Integration',
              agency: 'Ministry of Transport & Logistics (MoTL)',
              note: 'Integration Required — real plate/owner lookup is intentionally locked until authorized government API access is granted.',
            },
            {
              title: 'Travel Booking Integration',
              agency: 'Airlines & Regional Coach Networks',
              note: 'Integration Required — live seat reservations activate upon partner API onboarding.',
            },
          ].map((item) => (
            <div key={item.title} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</h3>
                <p className="mt-0.5 text-xs text-slate-500">{item.agency} · Integration Required</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{item.note}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('national-integrations')}
                className="whitespace-nowrap rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Open Agreement Tracker
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
