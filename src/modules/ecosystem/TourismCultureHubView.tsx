import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Building2, Calendar, Compass, Landmark, Sparkles } from 'lucide-react';
import type {
  HotelDirectoryItem,
  NationalEventRecord,
  TourismBookingRequest,
} from '../../types/masterEcosystem.ts';
import type { ModuleKey, TourismSiteItem } from '../../types/uems.ts';

interface TourismCultureHubViewProps {
  authToken: string | null;
  userName: string;
  tourismSites: TourismSiteItem[];
  onRequireAuth: () => void;
  onNavigate: (module: ModuleKey) => void;
}

type TourismTab = 'guide' | 'hotels' | 'bookings' | 'culture' | 'events' | 'museum';

const MUSEUM_EXHIBITS = [
  {
    id: 'ex-gadaa',
    title: 'Gadaa System Democratic Heritage',
    category: 'Afaan Oromoo Culture · UNESCO Intangible Heritage',
    summary: 'Indigenous eight-year generational governance system of the Oromo people preserving peace, social justice, environmental stewardship, and democratic leadership transitions.',
  },
  {
    id: 'ex-attire',
    title: 'Ethiopian Traditional Clothing & Textiles',
    category: 'Heritage Textiles',
    summary: 'Handwoven regional attire including Oromo traditional cotton dress (Wandaboo / Bullukkoo), Habesha Kemis, Wolayta & Sidama woven garments, and ceremonial shawls.',
  },
  {
    id: 'ex-lalibela',
    title: 'Rock-Hewn Churches of Lalibela',
    category: 'Historical Architecture · UNESCO Site',
    summary: 'Eleventh-century monolithic churches carved from solid volcanic rock in the northern highlands, showcasing remarkable engineering and sacred artistry.',
  },
  {
    id: 'ex-sof-omar',
    title: 'Sof Omar Cave System (Bale)',
    category: 'Natural & Cultural Landmark',
    summary: 'One of the longest limestone cave systems in Africa carved by the Weyib River in Oromia, revered historically and ecologically.',
  },
];

const OROMO_CULTURE_ENTRIES = [
  {
    title: 'Irreecha',
    detail: 'Annual thanksgiving festival celebrating the transition from rainy winter (Ganna) to bright spring (Birraa), emphasizing peace (Nagaa), reconciliation, and gratitude.',
  },
  {
    title: 'Safuu & Nagaa',
    detail: 'Foundational ethical principles guiding respect for elders, community solidarity, honest speech, and harmony with nature.',
  },
  {
    title: 'Oral Literature & Oduu Durii',
    detail: 'Rich tradition of proverbs (Mammaaksa), folktales (Oduu Durii), and poetic storytelling passing history and wisdom across generations.',
  },
];

export const TourismCultureHubView: React.FC<TourismCultureHubViewProps> = ({
  authToken,
  userName,
  tourismSites,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<TourismTab>('guide');
  const [hotels, setHotels] = useState<HotelDirectoryItem[]>([]);
  const [bookings, setBookings] = useState<TourismBookingRequest[]>([]);
  const [events, setEvents] = useState<NationalEventRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Hotel form
  const [hotelName, setHotelName] = useState('');
  const [hotelCity, setHotelCity] = useState('');
  const [hotelRegion, setHotelRegion] = useState('Oromia');
  const [hotelPrice, setHotelPrice] = useState('3500');
  const [hotelPhone, setHotelPhone] = useState('');

  // Booking form
  const [bookType, setBookType] = useState<TourismBookingRequest['itemType']>('hotel');
  const [bookTarget, setBookTarget] = useState('');
  const [bookDate, setBookDate] = useState('');
  const [bookGuests, setBookGuests] = useState('2');

  // Event form
  const [evtTitle, setEvtTitle] = useState('');
  const [evtCat, setEvtCat] = useState<NationalEventRecord['category']>('Cultural');
  const [evtRegion, setEvtRegion] = useState('Oromia');
  const [evtDates, setEvtDates] = useState('');
  const [evtDesc, setEvtDesc] = useState('');

  const loadData = useCallback(async () => {
    try {
      const endpoint = authToken ? '/api/master-plan/state' : '/api/master-plan/public-directory';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      setHotels(data.hotels || []);
      setBookings(data.tourismBookings || []);
      setEvents(data.nationalEvents || []);
      if (!bookTarget && data.hotels?.length) setBookTarget(data.hotels[0].name);
    } catch {
      setError('Could not load tourism & culture catalog.');
    }
  }, [authToken, bookTarget]);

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

  const tabs: Array<{ id: TourismTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'guide', label: 'Tourism Guide', icon: Compass },
    { id: 'hotels', label: 'Hotel Directory', icon: Building2 },
    { id: 'bookings', label: 'Bookings (Sandbox)', icon: Sparkles },
    { id: 'culture', label: 'Afaan Oromoo & Heritage', icon: BookOpen },
    { id: 'events', label: 'Events Calendar', icon: Calendar },
    { id: 'museum', label: 'Digital Museum', icon: Landmark },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Section 10 · Smart Tourism &amp; Culture
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Ethiopian Heritage, Hotels, Events &amp; Digital Museum
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Explore historical landmarks, regional hotels, Afaan Oromoo cultural heritage, traditional attire, national festivals, and digital exhibitions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('national-integrations')}
          className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          Partner Booking APIs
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

      {tab === 'guide' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tourismSites.map((site) => (
            <div key={site.id} className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{site.name}</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {site.region} · {site.category} · Best season: {site.bestSeason}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">{site.summary}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'hotels' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {hotels.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{h.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {h.city}, {h.region} · {h.stars}-Star · {h.contactPhone}
                  </p>
                </div>
                <p className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {h.pricePerNightEtb.toLocaleString()} ETB / night
                </p>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await postJson('/api/master-plan/tourism/hotels', {
                name: hotelName,
                city: hotelCity,
                region: hotelRegion,
                pricePerNightEtb: Number(hotelPrice),
                contactPhone: hotelPhone,
              });
              if (res) {
                setHotelName('');
                setHotelCity('');
                setHotelPhone('');
                setNotice('Hotel added to directory.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">List Hotel / Lodge</h3>
            <input
              required
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              placeholder="Hotel name"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={hotelCity}
                onChange={(e) => setHotelCity(e.target.value)}
                placeholder="City"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                value={hotelRegion}
                onChange={(e) => setHotelRegion(e.target.value)}
                placeholder="Region"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={hotelPrice}
                onChange={(e) => setHotelPrice(e.target.value)}
                placeholder="ETB / night"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                value={hotelPhone}
                onChange={(e) => setHotelPhone(e.target.value)}
                placeholder="Phone"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Add Hotel
            </button>
          </form>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await postJson('/api/master-plan/tourism/bookings', {
                itemType: bookType,
                targetName: bookTarget,
                guestName: userName,
                checkInDate: bookDate,
                guests: Number(bookGuests),
              });
              if (res) {
                setBookDate('');
                setNotice('Sandbox booking request recorded. Live hotel payment awaits partner API.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Request Booking (Sandbox)</h3>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Integration Required for live hotel confirmation &amp; payments. Free owner sandbox enabled.
            </p>
            <select
              value={bookType}
              onChange={(e) => setBookType(e.target.value as TourismBookingRequest['itemType'])}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="hotel">Hotel Stay</option>
              <option value="tour_package">Tour Package</option>
              <option value="museum_pass">Digital Museum Pass</option>
              <option value="event">Festival / Event</option>
            </select>
            <input
              required
              value={bookTarget}
              onChange={(e) => setBookTarget(e.target.value)}
              placeholder="Destination, hotel, or event"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="date"
                value={bookDate}
                onChange={(e) => setBookDate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                min={1}
                value={bookGuests}
                onChange={(e) => setBookGuests(e.target.value)}
                placeholder="Guests"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Save Sandbox Request
            </button>
          </form>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {!authToken ? (
              <p className="p-6 text-sm text-slate-500">Sign in to view or submit sandbox booking requests.</p>
            ) : bookings.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No booking requests yet.</p>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{b.targetName}</p>
                    <span className="font-mono text-xs text-slate-500">
                      {b.checkInDate} · {b.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {b.itemType.replace(/_/g, ' ')} · {b.guests} guest(s) · {b.guestName}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'culture' && (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {OROMO_CULTURE_ENTRIES.map((c) => (
            <div key={c.title} className="p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{c.detail}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'events' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {events.map((ev) => (
              <div key={ev.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ev.title}</h3>
                  <span className="text-xs text-slate-500">{ev.dateRange}</span>
                </div>
                <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                  {ev.category} · {ev.region}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{ev.description}</p>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await postJson('/api/master-plan/tourism/events', {
                title: evtTitle,
                category: evtCat,
                region: evtRegion,
                dateRange: evtDates,
                description: evtDesc,
              });
              if (res) {
                setEvtTitle('');
                setEvtDates('');
                setEvtDesc('');
                setNotice('Event added to national calendar.');
                await loadData();
              }
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add National Event</h3>
            <input
              required
              value={evtTitle}
              onChange={(e) => setEvtTitle(e.target.value)}
              placeholder="Event title"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={evtCat}
                onChange={(e) => setEvtCat(e.target.value as NationalEventRecord['category'])}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option>Cultural</option>
                <option>Festival</option>
                <option>Exhibition</option>
                <option>Sports</option>
                <option>Tech Summit</option>
              </select>
              <input
                value={evtRegion}
                onChange={(e) => setEvtRegion(e.target.value)}
                placeholder="Region"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <input
              value={evtDates}
              onChange={(e) => setEvtDates(e.target.value)}
              placeholder="Date range"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <textarea
              rows={2}
              value={evtDesc}
              onChange={(e) => setEvtDesc(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Publish Event
            </button>
          </form>
        </div>
      )}

      {tab === 'museum' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {MUSEUM_EXHIBITS.map((ex) => (
            <div key={ex.id} className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{ex.category}</p>
              <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">{ex.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{ex.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
