import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  MapPin,
  Navigation,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Ticket,
  WifiOff,
} from 'lucide-react';
import type {
  ComplaintStatus,
  DriverShiftRecord,
  FareCalculationResult,
  FareTariffRule,
  GpsFreshnessStatus,
  JourneyPlanOption,
  JourneySessionRecord,
  TransitPricingModel,
  TransportCity,
  TransportComplaintRecord,
  TransportModeDef,
  TransportRoute,
  TransportStop,
  TransportVehicle,
} from '../../types/universalTransit.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface UniversalTransitViewProps {
  authToken: string | null;
  userRole?: string;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type TransitTab =
  | 'planner'
  | 'radar'
  | 'fare'
  | 'report'
  | 'driver'
  | 'admin'
  | 'modes'
  | 'report_status';

interface DirectoryPayload {
  updatedAt: string;
  dataHonestyNote: string;
  cities: TransportCity[];
  modes: TransportModeDef[];
  stops: TransportStop[];
  routes: TransportRoute[];
  vehicles: TransportVehicle[];
  tariffs: FareTariffRule[];
  liveVehiclesCount: number;
}

const CACHE_KEY = 'esnx_transit_directory_cache_v1';

const PRICING_MODELS: Array<{ id: TransitPricingModel; label: string }> = [
  { id: 'distance_based', label: 'Distance (Base + km)' },
  { id: 'fixed_route', label: 'Fixed Route' },
  { id: 'zone_based', label: 'Zone-Based' },
  { id: 'stage_based', label: 'Stage-Based' },
  { id: 'time_based', label: 'Time-Based' },
  { id: 'meter_based', label: 'Meter (Base + km + min)' },
  { id: 'provider_defined', label: 'Provider-Defined' },
  { id: 'pass_subscription', label: 'Pass / Subscription' },
  { id: 'multi_leg', label: 'Multi-Leg Transfer' },
];

const FRESHNESS_STYLES: Record<GpsFreshnessStatus, string> = {
  LIVE: 'text-emerald-700 dark:text-emerald-400',
  'RECENT UPDATE': 'text-sky-700 dark:text-sky-400',
  DELAYED: 'text-amber-700 dark:text-amber-400',
  'GPS SIGNAL WEAK': 'text-amber-700 dark:text-amber-400',
  'GPS SIGNAL LOST': 'text-rose-700 dark:text-rose-400',
  'LAST LOCATION RECEIVED': 'text-slate-600 dark:text-slate-400',
  'LOCATION UNAVAILABLE': 'text-slate-600 dark:text-slate-400',
};

const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'RECEIVED',
  'UNDER REVIEW',
  'OPERATOR RESPONSE REQUIRED',
  'VERIFIED',
  'NOT SUBSTANTIATED',
  'RESOLVED',
  'CLOSED',
];

export const UniversalTransitView: React.FC<UniversalTransitViewProps> = ({
  authToken,
  userRole,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<TransitTab>('planner');
  const [cityId, setCityId] = useState('city-addis');
  const [directory, setDirectory] = useState<DirectoryPayload | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Planner
  const [fromStop, setFromStop] = useState('Piassa');
  const [toStop, setToStop] = useState('Megenagna');
  const [planMode, setPlanMode] = useState('');
  const [customKm, setCustomKm] = useState('');
  const [planOptions, setPlanOptions] = useState<JourneyPlanOption[]>([]);
  const [planning, setPlanning] = useState(false);

  // Active Journey / History
  const [journeys, setJourneys] = useState<JourneySessionRecord[]>([]);
  const [showReceiptFor, setShowReceiptFor] = useState<string | null>(null);
  const [showBreakdownFor, setShowBreakdownFor] = useState<string | null>(null);
  const [payProvider, setPayProvider] = useState('cash');

  // Fare Calculator
  const [calcMode, setCalcMode] = useState('city_bus');
  const [calcModel, setCalcModel] = useState<TransitPricingModel>('distance_based');
  const [calcKm, setCalcKm] = useState('8.5');
  const [calcMin, setCalcMin] = useState('25');
  const [calcTransfer, setCalcTransfer] = useState(false);
  const [calcPeak, setCalcPeak] = useState(false);
  const [calcPass, setCalcPass] = useState(false);
  const [calcResult, setCalcResult] = useState<FareCalculationResult | null>(null);

  // Complaint (Overcharging Report)
  const [cmpRoute, setCmpRoute] = useState('Piassa → Megenagna');
  const [cmpVehicle, setCmpVehicle] = useState('');
  const [cmpType, setCmpType] = useState<TransportComplaintRecord['complaintType']>('fare_overcharging');
  const [cmpExpected, setCmpExpected] = useState('20');
  const [cmpRequested, setCmpRequested] = useState('');
  const [cmpPaid, setCmpPaid] = useState('');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpEvidence, setCmpEvidence] = useState('');
  const [cmpTripRef, setCmpTripRef] = useState('');
  const [complaints, setComplaints] = useState<TransportComplaintRecord[]>([]);

  // Driver Shift
  const [drvVehicleId, setDrvVehicleId] = useState('veh-bus-101');
  const [drvConsent, setDrvConsent] = useState(false);
  const [activeShift, setActiveShift] = useState<DriverShiftRecord | null>(null);
  const [gpsStatusMsg, setGpsStatusMsg] = useState('');

  // Admin
  const [adminOverview, setAdminOverview] = useState<{
    counts: Record<string, number>;
    complaints: TransportComplaintRecord[];
    auditLogs: Array<{ id: string; action: string; summary: string; createdAt: string }>;
  } | null>(null);
  const [newVehCode, setNewVehCode] = useState('');
  const [newVehPlate, setNewVehPlate] = useState('');
  const [newVehMode, setNewVehMode] = useState('city_bus');
  const [newTrfName, setNewTrfName] = useState('');
  const [newTrfSource, setNewTrfSource] = useState('');
  const [newTrfBase, setNewTrfBase] = useState('5');
  const [newTrfKm, setNewTrfKm] = useState('1.5');
  const [newTrfOfficial, setNewTrfOfficial] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<Record<string, { status: ComplaintStatus; note: string }>>({});

  // Test report
  const [testReport, setTestReport] = useState<{
    version: string;
    storageMode: string;
    items: Array<{ area: string; status: string; note: string }>;
  } | null>(null);

  const loadDirectory = useCallback(async (selectedCity = cityId) => {
    try {
      const res = await fetch(`/api/transit/directory?cityId=${encodeURIComponent(selectedCity)}`);
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as DirectoryPayload;
      setDirectory(data);
      setUsingCache(false);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore storage quota errors
      }
    } catch {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        setDirectory(JSON.parse(raw) as DirectoryPayload);
        setUsingCache(true);
      }
    }
  }, [cityId]);

  const loadUserRecords = useCallback(async () => {
    if (!authToken) return;
    try {
      const [jr, cm] = await Promise.all([
        fetch('/api/transit/journeys/me', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/transit/complaints', { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      if (jr.ok) {
        const jd = await jr.json();
        setJourneys(jd.journeys || []);
      }
      if (cm.ok) {
        const cd = await cm.json();
        setComplaints(cd.complaints || []);
      }
    } catch {
      // offline fallback silently retains in-memory data
    }
  }, [authToken]);

  const loadAdminOverview = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/transit/admin/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setAdminOverview(await res.json());
      }
    } catch {
      // ignore
    }
  }, [authToken]);

  const loadTestReport = useCallback(async () => {
    try {
      const res = await fetch('/api/transit/test-report');
      if (res.ok) setTestReport(await res.json());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadDirectory(cityId);
  }, [cityId, loadDirectory]);

  useEffect(() => {
    void loadUserRecords();
    void loadTestReport();
  }, [loadUserRecords, loadTestReport]);

  useEffect(() => {
    if (tab === 'admin') void loadAdminOverview();
  }, [tab, loadAdminOverview]);

  const activeJourney = useMemo(
    () => journeys.find((j) => j.status === 'active' || j.status === 'destination_approaching') || null,
    [journeys],
  );

  const cityStops = directory?.stops || [];
  const canSeeAdmin = Boolean(
    userRole && ['national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar'].includes(userRole),
  );

  const handlePlanJourney = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setNotice('');
    setPlanning(true);
    try {
      const res = await fetch('/api/transit/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: fromStop,
          to: toStop,
          cityId,
          modeCode: planMode || undefined,
          distanceKm: customKm ? Number(customKm) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not calculate routes.');
        return;
      }
      setPlanOptions(data.options || []);
      setNotice(`Found ${(data.options || []).length} route/fare option(s).`);
    } catch {
      setError('Offline — cached routes remain visible under Modes & Live Radar.');
    } finally {
      setPlanning(false);
    }
  };

  const handleStartJourney = async (opt: JourneyPlanOption) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError('');
    setNotice('');
    const res = await fetch('/api/transit/journeys/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        cityId,
        modeCode: opt.modeCode,
        routeId: opt.routeId,
        boardingStopName: opt.fromStopName,
        destinationStopName: opt.toStopName,
        distanceKm: opt.distanceKm,
        durationMin: opt.estimatedDurationMin,
        checkinMethod: 'manual',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not start journey.');
      return;
    }
    setNotice(`Journey ${data.journey.tripRef} started — ticket ${data.journey.ticketReceipt.ticketCode} ready.`);
    await loadUserRecords();
  };

  const handleEndJourney = async (j: JourneySessionRecord) => {
    if (!authToken) return;
    const res = await fetch(`/api/transit/journeys/${j.id}/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ actualDistanceKm: j.distanceKm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not end journey.');
      return;
    }
    setNotice(`Trip ${j.tripRef} completed. Final calculated fare: ${data.journey.finalFareAmount} ${data.journey.currencyCode}.`);
    await loadUserRecords();
  };

  const handlePayJourney = async (j: JourneySessionRecord) => {
    if (!authToken) return;
    const res = await fetch(`/api/transit/journeys/${j.id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        providerName: payProvider,
        idempotencyKey: `pay-${j.id}-${payProvider}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Payment record failed.');
      return;
    }
    setNotice(data.payment.note);
    await loadUserRecords();
  };

  const openOverchargeFromJourney = (j: JourneySessionRecord) => {
    setCmpRoute(j.routeLabel);
    setCmpVehicle(j.vehicleCode || '');
    setCmpExpected(String(j.expectedFareAmount));
    setCmpTripRef(j.tripRef);
    setCmpType('fare_overcharging');
    setTab('report');
  };

  const handleCalculateFare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/transit/fare/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cityId,
          modeCode: calcMode,
          pricingModel: calcModel,
          distanceKm: Number(calcKm) || 0,
          durationMin: Number(calcMin) || 0,
          isTransfer: calcTransfer,
          isPeakHour: calcPeak,
          passActive: calcPass,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Fare calculation failed.');
        return;
      }
      setCalcResult(data.fareBreakdown);
    } catch {
      setError('Cannot reach fare engine while offline.');
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError('');
    setNotice('');
    const res = await fetch('/api/transit/complaints', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        cityId,
        routeLabel: cmpRoute,
        vehiclePlateOrId: cmpVehicle,
        complaintType: cmpType,
        expectedFare: cmpExpected,
        requestedFare: cmpRequested,
        paidFare: cmpPaid,
        description: cmpDesc,
        evidenceNote: cmpEvidence,
        tripRef: cmpTripRef,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not submit report.');
      return;
    }
    setNotice(`Report ${data.complaint.complaintRef} submitted (${data.complaint.status}). ${data.fairnessNotice}`);
    setCmpDesc('');
    setCmpRequested('');
    setCmpPaid('');
    setCmpEvidence('');
    await loadUserRecords();
  };

  const handleStartShift = async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError('');
    setGpsStatusMsg('');
    const res = await fetch('/api/transit/driver/shifts/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ vehicleId: drvVehicleId, gpsConsentGranted: drvConsent }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not start shift.');
      return;
    }
    setActiveShift(data.shift);
    setNotice(`Shift active for ${data.shift.vehicleCode}. GPS sends ONLY when you trigger location share.`);
    await loadDirectory();
  };

  const handleSendRealGpsPing = () => {
    if (!activeShift || !authToken) return;
    if (!('geolocation' in navigator)) {
      setError('Device geolocation API is unavailable in this browser.');
      return;
    }
    setGpsStatusMsg('Reading real device GPS...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await fetch(`/api/transit/driver/shifts/${activeShift.id}/gps`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy || 15,
            speedKmh: pos.coords.speed ? pos.coords.speed * 3.6 : 0,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'GPS upload failed.');
          setGpsStatusMsg('');
          return;
        }
        setGpsStatusMsg(`Real GPS sent: ${data.freshnessStatus} (±${Math.round(pos.coords.accuracy)} m)`);
        await loadDirectory();
      },
      (geoErr) => {
        setGpsStatusMsg('');
        setError(`GPS permission denied or unavailable: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleEndShift = async () => {
    if (!activeShift || !authToken) return;
    const res = await fetch(`/api/transit/driver/shifts/${activeShift.id}/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setActiveShift(null);
      setGpsStatusMsg('');
      setNotice('Shift ended — live GPS tracking stopped immediately.');
      await loadDirectory();
    }
  };

  const tabs: Array<{ id: TransitTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'planner', label: 'FROM → TO', icon: Compass },
    { id: 'radar', label: 'Live Radar', icon: Navigation },
    { id: 'fare', label: 'Fare Calc', icon: Calculator },
    { id: 'report', label: 'Overcharge', icon: AlertTriangle },
    { id: 'driver', label: 'Driver GPS', icon: Bus },
    { id: 'admin', label: 'Admin', icon: ShieldCheck },
    { id: 'modes', label: '20 Modes', icon: MapPin },
    { id: 'report_status', label: 'Status', icon: ClipboardCheck },
  ];

  const expectedNum = Number(cmpExpected);
  const actualCmpNum = cmpPaid !== '' ? Number(cmpPaid) : cmpRequested !== '' ? Number(cmpRequested) : NaN;
  const liveDiff =
    Number.isFinite(expectedNum) && Number.isFinite(actualCmpNum)
      ? Math.round((actualCmpNum - expectedNum) * 100) / 100
      : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              ESN-X Mobility v6.0 + v7.0 · Low-Data Ready
            </p>
            <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <Bus className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="min-w-0 break-words">ETHIO SMART TRANSIT X & AUTO FARE</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Bakka irraa kaatu (FROM) fi bakka geessu (TO) barreessi; fageenya km, gatii sirrii, tikkeettii dijitaalaa fi yoo gatii ol-ka’aa si gaafatan yeruma sana gabaasi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="City"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {(directory?.cities || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.status === 'pilot_reference' ? 'Ref' : 'Expansion'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onNavigate('smart-transport-hub')}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              Schedules & Parking
            </button>
          </div>
        </div>
        {usingCache && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            Offline mode: displaying locally cached transit directory.
          </p>
        )}
      </div>

      {/* Prominent Universal Active Journey & Fare Display */}
      {activeJourney && (
        <div className="rounded-xl border-2 border-emerald-700 bg-emerald-50/70 p-4 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-300">
                MY ACTIVE JOURNEY & FARE · {activeJourney.tripRef}
              </p>
              <h2 className="mt-0.5 break-words text-base font-extrabold text-slate-950 dark:text-white">
                {activeJourney.boardingStopName} → {activeJourney.destinationStopName}
              </h2>
              <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                {activeJourney.modeCode.replace(/_/g, ' ')}
                {activeJourney.vehicleCode ? ` · ${activeJourney.vehicleCode}` : ''} ·{' '}
                <span className="tabular-nums">{activeJourney.distanceKm} km</span> ·{' '}
                {activeJourney.ticketReceipt.ticketCode}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">Expected Fare</p>
              <p className="font-mono text-2xl font-black tabular-nums text-emerald-900 dark:text-emerald-300">
                {activeJourney.finalFareAmount.toFixed(2)} {activeJourney.currencyCode}
              </p>
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {activeJourney.officialTariffVerified ? 'Verified Tariff' : 'Reference Draft Rate'}
              </p>
            </div>
          </div>

          {activeJourney.status === 'destination_approaching' && (
            <div className="mt-3 rounded-lg border border-amber-500 bg-amber-100 px-3 py-2 text-xs font-extrabold text-amber-950 dark:bg-amber-950/60 dark:text-amber-200">
              YOUR DESTINATION IS APPROACHING — prepare to alight at {activeJourney.destinationStopName}.
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              aria-label="Payment method"
              value={payProvider}
              onChange={(e) => setPayProvider(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="cash">Cash (Self-Reported)</option>
              <option value="telebirr">Telebirr (Pending API)</option>
              <option value="cbe_birr">CBE Birr (Pending API)</option>
            </select>
            <button
              type="button"
              onClick={() => handlePayJourney(activeJourney)}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              PAY NOW
            </button>
            <button
              type="button"
              onClick={() => setShowBreakdownFor(showBreakdownFor === activeJourney.id ? null : activeJourney.id)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              VIEW FARE BREAKDOWN
            </button>
            <button
              type="button"
              onClick={() => setShowReceiptFor(showReceiptFor === activeJourney.id ? null : activeJourney.id)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              VIEW DIGITAL RECEIPT
            </button>
            <button
              type="button"
              onClick={() => openOverchargeFromJourney(activeJourney)}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
            >
              REPORT FARE OVERCHARGING
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!authToken) return;
                await fetch(`/api/transit/journeys/${activeJourney.id}/approaching`, {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${authToken}` },
                });
                await loadUserRecords();
              }}
              className="rounded-lg border border-amber-500 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 dark:bg-amber-950/40 dark:text-amber-200"
            >
              Approaching Check
            </button>
            <button
              type="button"
              onClick={() => handleEndJourney(activeJourney)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-950"
            >
              End Trip
            </button>
          </div>

          {showBreakdownFor === activeJourney.id && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
              <p className="font-bold text-slate-950 dark:text-white">{activeJourney.fareBreakdown.formulaText}</p>
              <p className="mt-1 text-slate-700 dark:text-slate-300">
                Source: {activeJourney.fareBreakdown.authoritySource} · Effective {activeJourney.fareBreakdown.effectiveFrom}
              </p>
            </div>
          )}

          {showReceiptFor === activeJourney.id && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
              <p className="flex items-center gap-1.5 font-extrabold text-slate-950 dark:text-white">
                <Receipt className="h-4 w-4 text-emerald-700" />
                Digital Ticket {activeJourney.ticketReceipt.ticketCode} / Receipt {activeJourney.ticketReceipt.receiptCode}
              </p>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-700 dark:text-slate-300">
                QR: {activeJourney.ticketReceipt.qrPayload}
              </p>
              <p className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
                Payment Status: {activeJourney.ticketReceipt.paymentStatus}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Alerts */}
      {notice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError('');
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                active
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* PLANNER TAB */}
      {tab === 'planner' && (
        <div className="space-y-4">
          <form
            onSubmit={handlePlanJourney}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                Bakka Irraa Kaatu (FROM)
              </label>
              <input
                list="esnx-transit-stops"
                value={fromStop}
                onChange={(e) => setFromStop(e.target.value)}
                placeholder="e.g. Piassa, Mexico"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                Bakka Geessu (TO)
              </label>
              <input
                list="esnx-transit-stops"
                value={toStop}
                onChange={(e) => setToStop(e.target.value)}
                placeholder="e.g. Megenagna, Bole"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                Gosa Geejjibaa (Mode)
              </label>
              <select
                value={planMode}
                onChange={(e) => setPlanMode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="">All Modes Compare</option>
                {(directory?.modes || []).slice(0, 12).map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name} ({m.localNameOm})
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                Distance km (Optional)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={customKm}
                onChange={(e) => setCustomKm(e.target.value)}
                placeholder="Auto from route"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <datalist id="esnx-transit-stops">
              {cityStops.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.localNameOm} ({s.code})
                </option>
              ))}
            </datalist>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={planning}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {planning ? 'Calculating...' : 'Find Routes & Approved Fare'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCmpRoute(`${fromStop} → ${toStop}`);
                  setTab('report');
                }}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
              >
                Report Overcharging
              </button>
            </div>
          </form>

          {planOptions.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {planOptions.map((opt) => (
                <div
                  key={opt.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-400">
                        {opt.routeCode} · {opt.modeName}
                      </p>
                      <h3 className="break-words text-sm font-extrabold text-slate-950 dark:text-white">
                        {opt.routeName}
                      </h3>
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        <span className="tabular-nums">{opt.distanceKm} km</span> · ~
                        <span className="tabular-nums">{opt.estimatedDurationMin} min</span> · {opt.transferNotes}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-xl font-black tabular-nums text-emerald-800 dark:text-emerald-300">
                        {opt.fareBreakdown.totalFare.toFixed(2)} {opt.fareBreakdown.currencyCode}
                      </p>
                      <p className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                        {opt.officialVerified ? 'Verified Tariff' : 'Reference Draft'}
                      </p>
                    </div>
                  </div>
                  <p className="rounded bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    {opt.fareBreakdown.formulaText}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartJourney(opt)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <Ticket className="h-3.5 w-3.5" />
                      Start Journey & Ticket
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCmpRoute(`${opt.fromStopName} → ${opt.toStopName} (${opt.routeCode})`);
                        setCmpExpected(String(opt.fareBreakdown.totalFare));
                        setTab('report');
                      }}
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                    >
                      Overcharged on this route?
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {journeys.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">My Recent Trips & Digital Receipts</h3>
              <div className="space-y-2">
                {journeys.slice(0, 6).map((j) => (
                  <div
                    key={j.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-950 dark:text-white">
                        {j.tripRef} · {j.boardingStopName} → {j.destinationStopName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {j.ticketReceipt.ticketCode} · {j.status} · {j.ticketReceipt.paymentStatus}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-emerald-800 dark:text-emerald-400">
                      {j.finalFareAmount.toFixed(2)} {j.currencyCode}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* LIVE RADAR TAB */}
      {tab === 'radar' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Live Bus Tracking X (Low-Data Text View)</h2>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Zero fake live GPS markers. Positions appear only when an authorized active driver shift transmits real GPS.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadDirectory()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {(directory?.vehicles || []).map((v) => (
              <div key={v.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-extrabold text-slate-950 dark:text-white">{v.vehicleCode}</p>
                  <span className={`font-mono text-[11px] font-bold ${FRESHNESS_STYLES[v.freshnessStatus]}`}>
                    {v.freshnessStatus}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                  {v.modeCode.replace(/_/g, ' ')} · Plate {v.plateNumber} · Cap {v.capacity}
                  {v.accessible ? ' · Accessible' : ''}
                </p>
                {v.lastLocation ? (
                  <p className="mt-1 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {v.lastLocation.lat.toFixed(5)}, {v.lastLocation.lng.toFixed(5)} · ±{Math.round(v.lastLocation.accuracyM)}m · {new Date(v.lastLocation.recordedAt).toLocaleTimeString()}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    No active driver GPS feed received yet.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAIR FARE CALCULATOR TAB */}
      {tab === 'fare' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <form onSubmit={handleCalculateFare} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select value={calcMode} onChange={(e) => setCalcMode(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
              {(directory?.modes || []).map((m) => (
                <option key={m.code} value={m.code}>{m.name}</option>
              ))}
            </select>
            <select value={calcModel} onChange={(e) => setCalcModel(e.target.value as TransitPricingModel)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
              {PRICING_MODELS.map((pm) => (
                <option key={pm.id} value={pm.id}>{pm.label}</option>
              ))}
            </select>
            <input type="number" step="0.1" min="0" value={calcKm} onChange={(e) => setCalcKm(e.target.value)} placeholder="Distance km" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input type="number" min="0" value={calcMin} onChange={(e) => setCalcMin(e.target.value)} placeholder="Duration min" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-800 sm:col-span-2 lg:col-span-4 dark:text-slate-200">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={calcTransfer} onChange={(e) => setCalcTransfer(e.target.checked)} /> Transfer Discount</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={calcPeak} onChange={(e) => setCalcPeak(e.target.checked)} /> Peak Multiplier</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={calcPass} onChange={(e) => setCalcPass(e.target.checked)} /> Active Pass</label>
            </div>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white sm:w-fit">Calculate Fare</button>
          </form>

          {calcResult && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
              <p className="font-mono text-2xl font-black tabular-nums text-emerald-900 dark:text-emerald-300">
                {calcResult.totalFare.toFixed(2)} {calcResult.currencyCode}
              </p>
              <p className="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{calcResult.formulaText}</p>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                {calcResult.tariffName} · {calcResult.dataSourceNote} · Effective {calcResult.effectiveFrom}
              </p>
            </div>
          )}
        </div>
      )}

      {/* REPORT FARE OVERCHARGING TAB */}
      {tab === 'report' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitComplaint} className="space-y-3 rounded-xl border border-rose-200 bg-white p-4 shadow-sm dark:border-rose-900 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-rose-800 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              REPORT FARE OVERCHARGING / Gabaasa Gatii Ol-Ka’aa
            </h2>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Konkolaachisaan yoo gatii sirrii ol si gaafate as irratti gabaasi. Systemni gatii eegamuufi isa kaffalte wal-bira qabee lakk. CMP-* siif kenna.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input required value={cmpRoute} onChange={(e) => setCmpRoute(e.target.value)} placeholder="Route / Corridor (e.g. Piassa → Megenagna)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={cmpVehicle} onChange={(e) => setCmpVehicle(e.target.value)} placeholder="Plate / Vehicle ID (optional)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <select value={cmpType} onChange={(e) => setCmpType(e.target.value as TransportComplaintRecord['complaintType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="fare_overcharging">Fare Overcharging</option>
                <option value="refused_boarding">Refused Boarding</option>
                <option value="unsafe_driving">Unsafe Driving</option>
                <option value="route_deviation">Route Deviation</option>
                <option value="no_receipt">No Ticket / Receipt</option>
                <option value="accessibility">Accessibility Issue</option>
                <option value="other">Other</option>
              </select>
              <input type="number" step="0.5" value={cmpExpected} onChange={(e) => setCmpExpected(e.target.value)} placeholder="Expected Approved Fare (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input type="number" step="0.5" value={cmpRequested} onChange={(e) => setCmpRequested(e.target.value)} placeholder="Amount Driver Requested (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input type="number" step="0.5" value={cmpPaid} onChange={(e) => setCmpPaid(e.target.value)} placeholder="Amount You Paid (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            </div>
            {liveDiff !== null && (
              <p className={`rounded-lg px-3 py-2 font-mono text-xs font-bold ${liveDiff > 0 ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200' : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'}`}>
                Difference: {liveDiff > 0 ? `+${liveDiff.toFixed(2)} ETB ABOVE EXPECTED` : `${liveDiff.toFixed(2)} ETB`}
              </p>
            )}
            <textarea required rows={3} value={cmpDesc} onChange={(e) => setCmpDesc(e.target.value)} placeholder="Describe what happened clearly (time, stop, driver demand)..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input value={cmpEvidence} onChange={(e) => setCmpEvidence(e.target.value)} placeholder="Evidence note / receipt code (optional)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button type="submit" className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800">
              Submit Fairness Report
            </button>
          </form>

          {complaints.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Submitted Reports</h3>
              {complaints.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-950 dark:text-white">{c.complaintRef} · {c.routeLabel}</span>
                    <span className="font-mono font-bold text-amber-800 dark:text-amber-300">{c.status}</span>
                  </div>
                  <p className="mt-1 text-slate-800 dark:text-slate-200">
                    Expected: {c.expectedFare ?? '—'} · Requested: {c.requestedFare ?? '—'} · Paid: {c.paidFare ?? '—'} {c.currencyCode}
                    {c.overchargeDifference !== null && c.overchargeDifference > 0 ? ` (+${c.overchargeDifference} over)` : ''}
                  </p>
                  {c.operatorResponse && (
                    <p className="mt-1 font-semibold text-emerald-800 dark:text-emerald-300">Response: {c.operatorResponse}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DRIVER SHIFT & CONSENTED GPS TAB */}
      {tab === 'driver' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Driver Shift & Transparent GPS Sharing</h2>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            Tracking is strictly opt-in during an active shift and stops immediately when you end your shift.
          </p>
          {!activeShift ? (
            <div className="space-y-3">
              <select value={drvVehicleId} onChange={(e) => setDrvVehicleId(e.target.value)} className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                {(directory?.vehicles || []).map((v) => (
                  <option key={v.id} value={v.id}>{v.vehicleCode} ({v.plateNumber})</option>
                ))}
              </select>
              <label className="flex items-start gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <input type="checkbox" checked={drvConsent} onChange={(e) => setDrvConsent(e.target.checked)} className="mt-0.5" />
                I consent to sharing vehicle GPS location strictly while this shift is active.
              </label>
              <button type="button" onClick={handleStartShift} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white">
                Start Shift
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
              <p className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
                ACTIVE SHIFT: {activeShift.vehicleCode} (Started {new Date(activeShift.startedAt).toLocaleTimeString()})
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleSendRealGpsPing} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">
                  Send Real GPS Ping
                </button>
                <button type="button" onClick={handleEndShift} className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white">
                  End Shift (Stop GPS)
                </button>
              </div>
              {gpsStatusMsg && <p className="font-mono text-xs font-bold text-emerald-900 dark:text-emerald-300">{gpsStatusMsg}</p>}
            </div>
          )}
        </div>
      )}

      {/* ADMIN TAB */}
      {tab === 'admin' && (
        <div className="space-y-4">
          {!authToken || !canSeeAdmin ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Administrator or authorized transport reviewer role required.
              {!authToken && (
                <button type="button" onClick={onRequireAuth} className="ml-3 rounded bg-amber-700 px-3 py-1 text-white">
                  Sign In
                </button>
              )}
            </div>
          ) : (
            <>
              {adminOverview && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {Object.entries(adminOverview.counts).map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{k}</p>
                      <p className="font-mono text-xl font-black tabular-nums text-slate-950 dark:text-white">{v}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetch('/api/transit/admin/vehicles', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ vehicleCode: newVehCode, plateNumber: newVehPlate, modeCode: newVehMode, cityId }),
                    });
                    if (res.ok) {
                      setNewVehCode('');
                      setNewVehPlate('');
                      setNotice('Vehicle registered.');
                      await loadDirectory();
                      await loadAdminOverview();
                    }
                  }}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Register Vehicle</h3>
                  <input required value={newVehCode} onChange={(e) => setNewVehCode(e.target.value)} placeholder="Vehicle Code (e.g. BUS-ADD-205)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input value={newVehPlate} onChange={(e) => setNewVehPlate(e.target.value)} placeholder="Plate Number" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <select value={newVehMode} onChange={(e) => setNewVehMode(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                    {(directory?.modes || []).map((m) => (
                      <option key={m.code} value={m.code}>{m.name}</option>
                    ))}
                  </select>
                  <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Add Vehicle</button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetch('/api/transit/admin/tariffs', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({
                        cityId,
                        modeCode: newVehMode,
                        tariffName: newTrfName,
                        authoritySource: newTrfSource,
                        baseFare: Number(newTrfBase),
                        ratePerKm: Number(newTrfKm),
                        officialVerified: newTrfOfficial,
                      }),
                    });
                    if (res.ok) {
                      setNewTrfName('');
                      setNewTrfSource('');
                      setNotice('Tariff rule saved.');
                      await loadDirectory();
                    }
                  }}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Configure Tariff Rule</h3>
                  <input required value={newTrfName} onChange={(e) => setNewTrfName(e.target.value)} placeholder="Tariff Name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input required value={newTrfSource} onChange={(e) => setNewTrfSource(e.target.value)} placeholder="Authority Source / Gazette Ref" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" step="0.5" value={newTrfBase} onChange={(e) => setNewTrfBase(e.target.value)} placeholder="Base ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                    <input type="number" step="0.25" value={newTrfKm} onChange={(e) => setNewTrfKm(e.target.value)} placeholder="Rate / km" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <input type="checkbox" checked={newTrfOfficial} onChange={(e) => setNewTrfOfficial(e.target.checked)} />
                    Officially Verified Authority Rate
                  </label>
                  <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Save Tariff</button>
                </form>
              </div>

              {adminOverview && adminOverview.complaints.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Complaint Review Queue</h3>
                  {adminOverview.complaints.map((c) => {
                    const draft = reviewDraft[c.id] || { status: c.status, note: c.operatorResponse || '' };
                    return (
                      <div key={c.id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                        <p className="font-bold text-slate-950 dark:text-white">{c.complaintRef} · {c.routeLabel} ({c.status})</p>
                        <p className="text-slate-700 dark:text-slate-300">{c.description}</p>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={draft.status}
                            onChange={(e) => setReviewDraft({ ...reviewDraft, [c.id]: { ...draft, status: e.target.value as ComplaintStatus } })}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          >
                            {COMPLAINT_STATUSES.map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                          <input
                            value={draft.note}
                            onChange={(e) => setReviewDraft({ ...reviewDraft, [c.id]: { ...draft, note: e.target.value } })}
                            placeholder="Operator / review response"
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(`/api/transit/complaints/${c.id}/review`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                                body: JSON.stringify({ status: draft.status, operatorResponse: draft.note }),
                              });
                              if (res.ok) {
                                setNotice(`Updated ${c.complaintRef} → ${draft.status}`);
                                await loadAdminOverview();
                              }
                            }}
                            className="rounded bg-emerald-700 px-3 py-1 text-xs font-bold text-white"
                          >
                            Update
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 20 MODES & CITIES TAB */}
      {tab === 'modes' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(directory?.modes || []).map((m, idx) => (
            <div key={m.code} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">#{idx + 1} · {m.categoryGroup.replace(/_/g, ' ')}</p>
              <p className="text-sm font-extrabold text-slate-950 dark:text-white">{m.name}</p>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{m.localNameOm}</p>
            </div>
          ))}
        </div>
      )}

      {/* STATUS & LIGHT BUILD REPORT TAB */}
      {tab === 'report_status' && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            {testReport?.version || 'Transit X Verification Report'}
          </h2>
          {(testReport?.items || []).map((item) => (
            <div key={item.area} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-950 dark:text-white">{item.area}</p>
                <p className="text-slate-700 dark:text-slate-300">{item.note}</p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold ${
                  item.status === 'PASS'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : item.status === 'PARTIAL'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
