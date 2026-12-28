import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FilePlus2,
  Laptop,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import type {
  DevicePlatform,
  DeviceRecoveryCase,
  DeviceSecurityEvent,
  DeviceType,
  RegisteredDeviceRecord,
  TrustedContactItem,
} from '../../types/safetyAndDevice.ts';

interface DeviceProtectViewProps {
  authToken: string | null;
  isAdmin: boolean;
  onRequireAuth: () => void;
}

export const DeviceProtectView: React.FC<DeviceProtectViewProps> = ({
  authToken,
  isAdmin,
  onRequireAuth,
}) => {
  const [devices, setDevices] = useState<RegisteredDeviceRecord[]>([]);
  const [contacts, setContacts] = useState<TrustedContactItem[]>([]);
  const [events, setEvents] = useState<DeviceSecurityEvent[]>([]);
  const [cases, setCases] = useState<DeviceRecoveryCase[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Device registration form
  const [brandModel, setBrandModel] = useState('');
  const [deviceType, setDeviceType] = useState<DeviceType>('mobile');
  const [osPlatform, setOsPlatform] = useState<DevicePlatform>('android');
  const [serialNumber, setSerialNumber] = useState('');
  const [imei, setImei] = useState('');
  const [consent, setConsent] = useState(false);

  // Trusted contact form
  const [contactName, setContactName] = useState('');
  const [contactChannel, setContactChannel] = useState('');

  // Lost Mode confirmation
  const [recoveryMsg, setRecoveryMsg] = useState('Lost device — please contact owner via ESN-X.');
  const [confirmDeviceRef, setConfirmDeviceRef] = useState<string | null>(null);

  // Voluntary Evidence
  const [evCaseId, setEvCaseId] = useState('');
  const [evFileName, setEvFileName] = useState('');
  const [evNote, setEvNote] = useState('');

  // Admin inventory justification
  const [adminJustification, setAdminJustification] = useState('');
  const [adminStats, setAdminStats] = useState<{ deviceCount: number; lostDevicesCount: number } | null>(null);

  const loadDevices = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/devices', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const d = await res.json();
        setDevices(d.devices || []);
        setContacts(d.trustedContacts || []);
        setEvents(d.securityEvents || []);
        setCases(d.recoveryCases || []);
        if (!evCaseId && d.recoveryCases?.[0]?.recoveryCaseId) setEvCaseId(d.recoveryCases[0].recoveryCaseId);
      }
    } catch {
      // keep local state if offline
    }
  }, [authToken, evCaseId]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const registerDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        brandModel,
        deviceType,
        osPlatform,
        serialNumber,
        imei,
        ownerConsentGranted: consent,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Could not register device.');
      return;
    }
    setBrandModel('');
    setSerialNumber('');
    setImei('');
    setConsent(false);
    setNotice(`Device registered with encrypted identifier: ${d.device.deviceRefId}`);
    await loadDevices();
  };

  const toggleLostMode = async (dev: RegisteredDeviceRecord, activate: boolean) => {
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch(`/api/devices/${dev.deviceRefId}/lost-mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        activate,
        confirmed: true,
        recoveryMessage: recoveryMsg,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Could not update Lost Mode.');
      return;
    }
    setConfirmDeviceRef(null);
    setNotice(
      activate && d.recoveryCase
        ? `Lost Mode activated. Recovery Case ${d.recoveryCase.recoveryCaseId} opened (email dispatch pending SMTP provider).`
        : `Lost Mode deactivated for ${dev.deviceRefId}.`,
    );
    await loadDevices();
  };

  const addTrustedContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/devices/trusted-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ contactName, contactChannel }),
    });
    if (res.ok) {
      setContactName('');
      setContactChannel('');
      setNotice('Trusted recovery contact saved.');
      await loadDevices();
    }
  };

  const submitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch(`/api/devices/recovery-cases/${evCaseId}/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ fileName: evFileName, note: evNote }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Could not submit evidence.');
      return;
    }
    setEvFileName('');
    setEvNote('');
    setNotice('Voluntary evidence logged with SHA-256 hash and labeled UNVERIFIED.');
    await loadDevices();
  };

  const loadAdminOverview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/admin/sensitive-overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ justification: adminJustification }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Admin access denied.');
      return;
    }
    setAdminStats({ deviceCount: d.deviceCount, lostDevicesCount: d.lostDevicesCount });
    setNotice('Admin read logged immutably — serial numbers & IMEIs stay encrypted and masked.');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
          <Smartphone className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span className="break-words">ETHIO DEVICE PROTECT X & RECOVERY X v2.0</span>
        </h1>
        <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
          Owner-consented device registration, encrypted & masked serial/IMEI storage, Lost Device Mode, voluntary UNVERIFIED evidence, and recovery cases.
        </p>
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">
            Honest Platform Notice: A web/PWA application alone cannot silently capture photos, record audio, read GPS without permission, force loud alarms, or remotely lock stolen devices. Native OS remote lock/alarm requires officially authorized Android/iOS/Windows/macOS MDM enrollment. No facial recognition or National ID guessing is ever performed.
          </span>
        </div>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {/* Module 1: Register Device */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
          <Laptop className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          1. Register Your Device (Encrypted Serial/IMEI)
        </h2>
        <form onSubmit={registerDevice} className="grid gap-3 sm:grid-cols-2">
          <input required value={brandModel} onChange={(e) => setBrandModel(e.target.value)} placeholder="Brand & Model (e.g. Samsung A55, HP ProBook)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          <select value={deviceType} onChange={(e) => setDeviceType(e.target.value as DeviceType)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            <option value="mobile">Mobile Phone</option>
            <option value="laptop">Laptop</option>
            <option value="tablet">Tablet</option>
            <option value="desktop">Desktop</option>
            <option value="other">Other</option>
          </select>
          <select value={osPlatform} onChange={(e) => setOsPlatform(e.target.value as DevicePlatform)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            <option value="android">Android</option>
            <option value="ios">iOS</option>
            <option value="windows">Windows</option>
            <option value="macos">macOS</option>
            <option value="linux">Linux</option>
            <option value="web_pwa">Web / PWA Only</option>
          </select>
          <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial Number (optional, encrypted)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI where legally available (encrypted)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-200 sm:col-span-2">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="h-4 w-4 accent-emerald-700" />
            I confirm I am the lawful owner of this device and consent to encrypted registration.
          </label>
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit">
            Register Device
          </button>
        </form>
      </div>

      {/* Enrolled Devices & Lost Mode */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
          <Lock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          2. My Devices & Lost Device Mode
        </h2>
        <input value={recoveryMsg} onChange={(e) => setRecoveryMsg(e.target.value)} placeholder="Recovery message shown on Lost Mode record..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
        <div className="space-y-2">
          {devices.map((dev) => (
            <div key={dev.id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">
                    <span className="font-mono text-emerald-800 dark:text-emerald-400">{dev.deviceRefId}</span> · {dev.brandModel}
                  </p>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {dev.osPlatform.toUpperCase()} · {dev.serialMasked ? `Serial: ${dev.serialMasked}` : 'No serial'} · {dev.imeiMasked ? `IMEI: ${dev.imeiMasked}` : 'No IMEI'}
                  </p>
                </div>
                <span className={`font-mono text-[11px] font-bold uppercase ${dev.status === 'lost_mode' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-800 dark:text-emerald-400'}`}>
                  {dev.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{dev.platformSupportNote}</p>
              {confirmDeviceRef === dev.deviceRefId ? (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void toggleLostMode(dev, dev.status !== 'lost_mode')} className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white">
                    Confirm {dev.status === 'lost_mode' ? 'Deactivate' : 'Activate'} Lost Mode
                  </button>
                  <button type="button" onClick={() => setConfirmDeviceRef(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeviceRef(dev.deviceRefId)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold text-white ${dev.status === 'lost_mode' ? 'bg-emerald-700' : 'bg-rose-700 hover:bg-rose-800'}`}
                >
                  {dev.status === 'lost_mode' ? 'Deactivate Lost Mode' : 'Activate Lost Mode'}
                </button>
              )}
            </div>
          ))}
          {devices.length === 0 && (
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {authToken ? 'No devices registered yet.' : 'Sign in to register and protect your devices.'}
            </p>
          )}
        </div>
      </div>

      {/* Recovery Cases & Voluntary Evidence + Trusted Contacts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <FilePlus2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            3. Recovery Cases & Voluntary Evidence
          </h2>
          <form onSubmit={submitEvidence} className="space-y-2">
            <input required value={evCaseId} onChange={(e) => setEvCaseId(e.target.value)} placeholder="Recovery Case ID (e.g. RCV-XXXXXX)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input required value={evFileName} onChange={(e) => setEvFileName(e.target.value)} placeholder="Evidence filename / receipt label" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Short note (labeled UNVERIFIED until reviewed)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">
              Attach Voluntary Evidence
            </button>
          </form>
          {cases.map((c) => (
            <div key={c.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs font-bold text-slate-950 dark:text-slate-100">
                <span className="font-mono text-emerald-800 dark:text-emerald-400">{c.recoveryCaseId}</span> · {c.deviceBrandModel} ({c.caseStatus})
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Evidence count: {c.evidenceItems.length} · All items marked UNVERIFIED until reviewed.
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <UserPlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            4. Trusted Recovery Contacts & Events
          </h2>
          <form onSubmit={addTrustedContact} className="flex flex-wrap gap-2">
            <input required value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Contact name" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input required value={contactChannel} onChange={(e) => setContactChannel(e.target.value)} placeholder="Email or phone" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Save</button>
          </form>
          {contacts.map((ct) => (
            <p key={ct.id} className="text-xs font-semibold text-slate-900 dark:text-slate-200">{ct.contactName} · {ct.contactChannel}</p>
          ))}
          <div className="space-y-1 border-t border-slate-200 pt-2 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">Recent Security Events</p>
            {events.slice(0, 6).map((ev) => (
              <p key={ev.id} className="text-[11px] font-medium text-slate-800 dark:text-slate-300">
                {new Date(ev.occurredAt).toLocaleString()} · {ev.summary}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* Admin Inventory Gate */}
      {isAdmin && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Scoped Administrator Device Overview (Justification Required)
          </h2>
          <form onSubmit={loadAdminOverview} className="flex flex-wrap gap-2">
            <input required minLength={8} value={adminJustification} onChange={(e) => setAdminJustification(e.target.value)} placeholder="Written access justification (min 8 chars)..." className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">View Masked Stats</button>
          </form>
          {adminStats && (
            <p className="font-mono text-xs font-bold tabular-nums text-slate-950 dark:text-slate-100">
              Total Enrolled Devices: {adminStats.deviceCount} · Active Lost Mode Reports: {adminStats.lostDevicesCount}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
