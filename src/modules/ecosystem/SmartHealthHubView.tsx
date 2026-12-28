import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  FileHeart,
  Hospital,
  Phone,
  Pill,
  Search,
  ShieldCheck,
  Video,
} from 'lucide-react';
import type {
  DoctorAppointmentRecord,
  HealthConsentRecord,
  HealthHospitalRecord,
  MedicineGuideItem,
} from '../../types/masterEcosystem.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface SmartHealthHubViewProps {
  authToken: string | null;
  userName: string;
  onRequireAuth: () => void;
  onNavigate: (module: ModuleKey) => void;
}

type HealthTab = 'hospitals' | 'appointments' | 'records' | 'medicines' | 'emergency' | 'education';

const EMERGENCY_LINES = [
  { code: '907', label: 'Red Cross Ambulance (Ethiopia)', note: 'National emergency medical transport' },
  { code: '939', label: 'Fire & Emergency Services', note: 'Rescue and disaster response dispatch' },
  { code: '991', label: 'Federal Police Emergency', note: 'Immediate safety and emergency assistance' },
  { code: '8335', label: 'Ministry of Health Public Line', note: 'Public health advisory and outbreak reporting' },
];

const HEALTH_GUIDES = [
  {
    id: 'hg-1',
    title: 'Clean Water & Hygiene (Bishaan Qulqulluu fi Qulqullina)',
    lang: 'Afaan Oromoo / English',
    body: 'Boil or filter drinking water, wash hands with soap before meals and after toilet use, and store water in covered containers to prevent waterborne illness.',
  },
  {
    id: 'hg-2',
    title: 'Maternal & Child Immunization (Talaallii Haadholii fi Daa’immanii)',
    lang: 'Afaan Oromoo / Amharic',
    body: 'Follow the national Ministry of Health vaccination schedule at your nearest health center. Keep your child’s immunization card safe and bring it to every visit.',
  },
  {
    id: 'hg-3',
    title: 'Safe Medicine Use (Itti Fayyadama Qorichaa Sirrii)',
    lang: 'English / Amharic',
    body: 'Take antibiotics only with a licensed clinician’s prescription. Always complete the full prescribed course and never share leftover prescription drugs.',
  },
];

export const SmartHealthHubView: React.FC<SmartHealthHubViewProps> = ({
  authToken,
  userName,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<HealthTab>('hospitals');
  const [search, setSearch] = useState('');
  const [hospitals, setHospitals] = useState<HealthHospitalRecord[]>([]);
  const [appointments, setAppointments] = useState<DoctorAppointmentRecord[]>([]);
  const [records, setRecords] = useState<HealthConsentRecord[]>([]);
  const [medicines, setMedicines] = useState<MedicineGuideItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Add hospital form
  const [hospName, setHospName] = useState('');
  const [hospRegion, setHospRegion] = useState('Oromia');
  const [hospCity, setHospCity] = useState('');
  const [hospPhone, setHospPhone] = useState('');
  const [hospSpec, setHospSpec] = useState('');

  // Appointment form
  const [apptHospital, setApptHospital] = useState('');
  const [apptDept, setApptDept] = useState('General Medicine');
  const [apptDate, setApptDate] = useState('');
  const [apptMode, setApptMode] = useState<'in_person' | 'telemedicine'>('in_person');
  const [apptConsent, setApptConsent] = useState(false);
  const [apptNotes, setApptNotes] = useState('');

  // Health record form
  const [recType, setRecType] = useState<HealthConsentRecord['recordType']>('General Checkup');
  const [recFacility, setRecFacility] = useState('');
  const [recSummary, setRecSummary] = useState('');
  const [recScope, setRecScope] = useState<HealthConsentRecord['consentScope']>('owner_only');
  const [recConsent, setRecConsent] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint = authToken ? '/api/master-plan/state' : '/api/master-plan/public-directory';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      setHospitals(data.hospitals || []);
      setMedicines(data.medicines || []);
      setAppointments(data.doctorAppointments || []);
      setRecords(data.healthRecords || []);
      if (!apptHospital && data.hospitals?.length) {
        setApptHospital(data.hospitals[0].name);
      }
    } catch {
      setError('Could not load health directory.');
    } finally {
      setLoading(false);
    }
  }, [authToken, apptHospital]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const postJson = async (url: string, body: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    if (!authToken) {
      onRequireAuth();
      return null;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || 'Request failed.');
      return null;
    }
    return data;
  };

  const filteredHospitals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hospitals;
    return hospitals.filter((h) =>
      `${h.name} ${h.region} ${h.city} ${h.tier} ${h.specialties.join(' ')}`.toLowerCase().includes(q),
    );
  }, [hospitals, search]);

  const filteredMedicines = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter((m) => `${m.name} ${m.category} ${m.usageSummary}`.toLowerCase().includes(q));
  }, [medicines, search]);

  const tabs: Array<{ id: HealthTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'hospitals', label: 'Hospital Directory', icon: Hospital },
    { id: 'appointments', label: 'Doctor Appointments', icon: Calendar },
    { id: 'records', label: 'Consent Health Records', icon: FileHeart },
    { id: 'medicines', label: 'Medicine Info', icon: Pill },
    { id: 'emergency', label: 'Emergency Lines', icon: Phone },
    { id: 'education', label: 'Health Education', icon: BookOpen },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Section 4 · Smart Health System
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            National Health Directory &amp; Consent Records
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Hospital directories, doctor bookings, consent-gated personal health logs, medicine guidance, and emergency numbers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('smart-call-x')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Video className="h-3.5 w-3.5" />
            <span>Telemedicine Video Room</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('national-integrations')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Lab &amp; HMS API Status</span>
          </button>
        </div>
      </div>

      {/* Honest external integration notice */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>Integration Required for Live Clinical Systems:</strong> Laboratory Results (LIS/HL7 FHIR), Hospital Management (HMS/DHIS2), and licensed Telemedicine prescribing require formal Ministry of Health / clinic agreements. Directories, consent-based records, and appointment requests operate live inside this workspace.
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

      {/* Segmented tabs */}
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

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading health directory…
        </div>
      ) : (
        <>
          {tab === 'hospitals' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search hospitals, cities, regions, or specialties…"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {filteredHospitals.length === 0 ? (
                    <p className="p-6 text-sm text-slate-500">No hospitals match your search.</p>
                  ) : (
                    filteredHospitals.map((h) => (
                      <div key={h.id} className="p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{h.name}</h3>
                          <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                            {h.emergencyPhone}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {h.tier} · {h.city}, {h.region} · {h.specialties.join(', ') || 'General care'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const created = await postJson('/api/master-plan/health/hospitals', {
                    name: hospName,
                    region: hospRegion,
                    city: hospCity,
                    emergencyPhone: hospPhone,
                    specialties: hospSpec,
                  });
                  if (created) {
                    setHospName('');
                    setHospCity('');
                    setHospPhone('');
                    setHospSpec('');
                    setNotice('Hospital added to directory.');
                    await loadData();
                  }
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Register Facility</h3>
                <input
                  required
                  value={hospName}
                  onChange={(e) => setHospName(e.target.value)}
                  placeholder="Hospital or clinic name"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={hospRegion}
                    onChange={(e) => setHospRegion(e.target.value)}
                    placeholder="Region"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <input
                    value={hospCity}
                    onChange={(e) => setHospCity(e.target.value)}
                    placeholder="City"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <input
                  value={hospPhone}
                  onChange={(e) => setHospPhone(e.target.value)}
                  placeholder="Emergency phone"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  value={hospSpec}
                  onChange={(e) => setHospSpec(e.target.value)}
                  placeholder="Specialties (comma-separated)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Save Facility
                </button>
              </form>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const created = await postJson('/api/master-plan/health/appointments', {
                    hospitalName: apptHospital,
                    department: apptDept,
                    patientName: userName,
                    preferredDate: apptDate,
                    mode: apptMode,
                    consentGranted: apptConsent,
                    notes: apptNotes,
                  });
                  if (created) {
                    setApptDate('');
                    setApptNotes('');
                    setApptConsent(false);
                    setNotice('Doctor appointment request saved.');
                    await loadData();
                  }
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Request Doctor Appointment</h3>
                <select
                  required
                  value={apptHospital}
                  onChange={(e) => setApptHospital(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.name}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <input
                  value={apptDept}
                  onChange={(e) => setApptDept(e.target.value)}
                  placeholder="Department"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  required
                  type="date"
                  value={apptDate}
                  onChange={(e) => setApptDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <select
                  value={apptMode}
                  onChange={(e) => setApptMode(e.target.value as 'in_person' | 'telemedicine')}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="in_person">In-Person Visit</option>
                  <option value="telemedicine">Telemedicine (Integration Required)</option>
                </select>
                <textarea
                  rows={2}
                  value={apptNotes}
                  onChange={(e) => setApptNotes(e.target.value)}
                  placeholder="Brief visit reason (optional)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={apptConsent}
                    onChange={(e) => setApptConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I explicitly consent to storing this appointment request securely.</span>
                </label>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Submit Request
                </button>
              </form>

              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {!authToken ? (
                  <div className="p-6 text-sm text-slate-600 dark:text-slate-400">
                    Sign in to view or create personal doctor appointments.
                  </div>
                ) : appointments.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">No appointment requests recorded yet.</div>
                ) : (
                  appointments.map((a) => (
                    <div key={a.id} className="p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{a.hospitalName}</p>
                        <span className="font-mono text-xs text-slate-500">
                          {a.preferredDate} · {a.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {a.department} · {a.mode === 'telemedicine' ? 'Telemedicine (pending partner)' : 'In-person'} · {a.patientName}
                      </p>
                      {a.notes && <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{a.notes}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'records' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const created = await postJson('/api/master-plan/health/records', {
                    patientName: userName,
                    recordType: recType,
                    facilityName: recFacility,
                    summary: recSummary,
                    consentScope: recScope,
                    consentSigned: recConsent,
                  });
                  if (created) {
                    setRecFacility('');
                    setRecSummary('');
                    setRecConsent(false);
                    setNotice('Consent-gated health record saved.');
                    await loadData();
                  }
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Consent Health Record</h3>
                <select
                  value={recType}
                  onChange={(e) => setRecType(e.target.value as HealthConsentRecord['recordType'])}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option>General Checkup</option>
                  <option>Vaccination</option>
                  <option>Laboratory Summary</option>
                  <option>Prescription</option>
                  <option>Allergy Profile</option>
                </select>
                <input
                  value={recFacility}
                  onChange={(e) => setRecFacility(e.target.value)}
                  placeholder="Clinic / hospital name"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <textarea
                  required
                  rows={3}
                  value={recSummary}
                  onChange={(e) => setRecSummary(e.target.value)}
                  placeholder="Summary notes (do not paste national ID numbers here)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <select
                  value={recScope}
                  onChange={(e) => setRecScope(e.target.value as HealthConsentRecord['consentScope'])}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="owner_only">Owner Only</option>
                  <option value="hospital_authorized">Authorized Hospital Access</option>
                  <option value="emergency_only">Emergency Responders Only</option>
                </select>
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={recConsent}
                    onChange={(e) => setRecConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Mandatory consent: I authorize storing this record under the selected privacy scope.</span>
                </label>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Save Consent Record
                </button>
              </form>

              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {!authToken ? (
                  <div className="p-6 text-sm text-slate-600 dark:text-slate-400">
                    Sign in to access private consent-gated health records.
                  </div>
                ) : records.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">No consent-gated health records saved yet.</div>
                ) : (
                  records.map((r) => (
                    <div key={r.id} className="p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {r.recordType} · {r.facilityName}
                        </p>
                        <span className="font-mono text-xs text-slate-500">
                          {r.consentScope.replace(/_/g, ' ')} · {r.recordedAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{r.summary}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'medicines' && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine guidance…"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {filteredMedicines.map((m) => (
                  <div key={m.id} className="p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{m.name}</h3>
                      <span className="text-xs text-slate-500">
                        {m.category} · {m.prescriptionRequired ? 'Prescription Required' : 'OTC Guidance'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{m.usageSummary}</p>
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Safety: {m.safetyWarning}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'emergency' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {EMERGENCY_LINES.map((line) => (
                <div
                  key={line.code}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{line.label}</h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{line.note}</p>
                  </div>
                  <a
                    href={`tel:${line.code}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 font-mono text-sm font-semibold tabular-nums text-white hover:bg-red-800"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>{line.code}</span>
                  </a>
                </div>
              ))}
            </div>
          )}

          {tab === 'education' && (
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {HEALTH_GUIDES.map((g) => (
                <div key={g.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Activity className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      <span>{g.title}</span>
                    </h3>
                    <span className="text-xs text-slate-500">{g.lang}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{g.body}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
