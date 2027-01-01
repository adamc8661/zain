import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileArchive,
  LogOut,
  Mail,
  Play,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FbCanvasModal } from '../components/FbCanvasModal';
import {
  formatCzk,
  formatDateRangeCz,
  formatDateTimeCz,
  type AdminFinancialSummary,
  type AdminOffer,
  type AlertEntry,
  type NotificationLogEntry,
  type OfferStatus,
  type PropertyRecord,
  type ReservationSummary,
} from '../shared/types';

interface AdminPageProps {
  token: string | null;
  username: string | null;
  onLoginSuccess: (token: string, username: string) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
}

type AdminMainTab = 'properties' | 'offers' | 'reservations' | 'alerts' | 'notifications';
type OfferFilterTab = 'pending' | 'active' | 'checking' | 'sold' | 'expired';

const RESERVATION_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  waiting_owner: { label: 'Čeká na majitele', cls: 'bg-amber-100 text-amber-900' },
  waiting_payment: { label: 'Čeká na QR platbu', cls: 'bg-blue-100 text-blue-900' },
  confirmed: { label: 'Potvrzeno', cls: 'bg-emerald-100 text-emerald-900' },
  paid: { label: 'Zaplaceno', cls: 'bg-emerald-100 text-emerald-900' },
  rejected_owner: { label: 'Zamítnuto majitelem', cls: 'bg-red-100 text-red-900' },
  expired_owner: { label: 'Vypršelo (majitel)', cls: 'bg-zinc-200 text-zinc-800' },
  expired_payment: { label: 'Vypršelo (platba)', cls: 'bg-zinc-200 text-zinc-800' },
  cancelled: { label: 'Zrušeno', cls: 'bg-zinc-200 text-zinc-700' },
};

export function AdminPage({
  token,
  username,
  onLoginSuccess,
  onLogout,
  onNavigate,
}: AdminPageProps) {
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [loginUser, setLoginUser] = useState('admin');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [mainTab, setMainTab] = useState<AdminMainTab>('properties');
  const [offerTab, setOfferTab] = useState<OfferFilterTab>('active');
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [syncingPropId, setSyncingPropId] = useState<number | null>(null);
  const [offers, setOffers] = useState<AdminOffer[]>([]);
  const [reservations, setReservations] = useState<ReservationSummary[]>([]);
  const [alerts, setAlerts] = useState<AlertEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [financials, setFinancials] = useState<AdminFinancialSummary | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState('');

  const [fbOffer, setFbOffer] = useState<AdminOffer | null>(null);
  const [editingOffer, setEditingOffer] = useState<AdminOffer | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrivateName, setEditPrivateName] = useState('');
  const [editOrigPrice, setEditOrigPrice] = useState('');
  const [editDiscPrice, setEditDiscPrice] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  useEffect(() => {
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((d: { needsSetup?: boolean }) => {
        setNeedsSetup(Boolean(d.needsSetup));
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoadingData(true);
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as {
        properties?: PropertyRecord[];
        offers: AdminOffer[];
        reservations: ReservationSummary[];
        alerts: AlertEntry[];
        notifications: NotificationLogEntry[];
        financials?: AdminFinancialSummary;
      };
      setProperties(data.properties || []);
      setOffers(data.offers || []);
      setReservations(data.reservations || []);
      setAlerts(data.alerts || []);
      setNotifications(data.notifications || []);
      setFinancials(data.financials || null);
    } finally {
      setLoadingData(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    if (token) {
      void loadDashboard();
    }
  }, [token, loadDashboard]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const endpoint = needsSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser, password: loginPass }),
      });
      const data = (await res.json()) as { token?: string; username?: string; error?: string };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Přihlášení se nezdařilo.');
      } else {
        setNeedsSetup(false);
        setLoginPass('');
        onLoginSuccess(data.token, data.username || loginUser);
      }
    } catch {
      setLoginError('Nepodařilo se spojit se serverem.');
    } finally {
      setLoginLoading(false);
    }
  };

  const updateOffer = async (id: number, patch: Record<string, unknown>, msg: string) => {
    if (!token) return;
    const res = await fetch(`/api/admin/offers/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      showToast(msg);
      await loadDashboard();
    }
  };

  const deleteOffer = async (id: number) => {
    if (!token) return;
    const res = await fetch(`/api/admin/offers/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      showToast('Nabídka byla odstraněna.');
      await loadDashboard();
    }
  };

  const markPaid = async (resId: number) => {
    if (!token) return;
    const res = await fetch(`/api/admin/reservations/${resId}/mark-paid`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { message?: string; error?: string };
    showToast(data.message || data.error || 'Stav aktualizován.');
    await loadDashboard();
  };

  const cancelReservation = async (resId: number) => {
    if (!token) return;
    const res = await fetch(`/api/admin/reservations/${resId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { message?: string; error?: string };
    showToast(data.message || data.error || 'Rezervace zrušena.');
    await loadDashboard();
  };

  const runCron = async (kind: 'reminders' | 'bank-sync') => {
    if (!token) return;
    const res = await fetch(`/api/admin/cron/${kind}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { report?: Record<string, unknown> };
    if (kind === 'reminders' && data.report) {
      showToast(
        `Cron dokončen: připomínky ${data.report.remindersSent}, expirovaní majitelé ${data.report.expiredOwner}, expirované platby ${data.report.expiredPayment}, náhradníci ${data.report.waitlistNotified}.`
      );
    } else if (data.report) {
      showToast(String(data.report.message || 'Bankovní synchronizace dokončena.'));
    }
    await loadDashboard();
  };

  const syncPropertyIcal = async (propertyId: number) => {
    if (!token) return;
    setSyncingPropId(propertyId);
    try {
      const res = await fetch(`/api/admin/properties/${propertyId}/sync-ical`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { message?: string; error?: string };
      showToast(data.message || data.error || 'Synchronizace dokončena.');
      await loadDashboard();
    } finally {
      setSyncingPropId(null);
    }
  };

  const downloadAuthenticatedFile = async (url: string, filename: string) => {
    if (!token) return;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      showToast('Soubor se nepodařilo stáhnout.');
      return;
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(objectUrl);
  };

  const openEditModal = (offer: AdminOffer) => {
    setEditingOffer(offer);
    setEditTitle(offer.public_title);
    setEditPrivateName(offer.private_name);
    setEditOrigPrice(String(offer.original_price));
    setEditDiscPrice(String(offer.discount_price));
    setEditDesc(offer.description);
  };

  const saveEditOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingOffer) return;
    await updateOffer(
      editingOffer.id,
      {
        public_title: editTitle,
        private_name: editPrivateName,
        original_price: Number(editOrigPrice),
        discount_price: Number(editDiscPrice),
        description: editDesc,
      },
      'Změny nabídky byly uloženy.'
    );
    setEditingOffer(null);
  };

  // Unauthenticated view: Setup or Login
  if (!token) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="bg-white p-8 shadow-sm ring-1 ring-zinc-200 space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
              Administrace zain.cz
            </p>
            <h1 className="mt-1.5 text-2xl font-extrabold text-[#141518]">
              {needsSetup ? 'První nastavení administrátora' : 'Přihlášení do administrace'}
            </h1>
            <p className="mt-1.5 text-xs text-zinc-600 leading-relaxed">
              {needsSetup
                ? 'Vytvořte prosím první administrátorský účet. Heslo se bezpečně uloží jako kryptografický hash.'
                : 'Přihlaste se ke správě nabídek, rezervací, QR plateb, Hlídače a generátoru pro FB skupinu.'}
            </p>
          </div>

          {authChecked && (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Uživatelské jméno
                </label>
                <input
                  type="text"
                  required
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  className="w-full border border-zinc-200 px-3.5 py-2.5 text-sm focus:border-[#141518] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Heslo {needsSetup ? '(minimálně 8 znaků)' : ''}
                </label>
                <input
                  type="password"
                  required
                  minLength={needsSetup ? 8 : 1}
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="Zadejte heslo"
                  className="w-full border border-zinc-200 px-3.5 py-2.5 text-sm focus:border-[#141518] focus:outline-none"
                />
              </div>

              {loginError && (
                <div className="bg-red-50 p-3 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full bg-[#141518] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#00B86B] transition-colors disabled:opacity-60"
              >
                {loginLoading
                  ? 'Ověřuji...'
                  : needsSetup
                    ? 'Vytvořit účet a vstoupit'
                    : 'Přihlásit se'}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  const offerBuckets: Record<OfferFilterTab, AdminOffer[]> = {
    pending: offers.filter((o) => o.status === 'pending'),
    active: offers.filter((o) => o.status === 'active'),
    checking: offers.filter((o) => o.status === 'checking'),
    sold: offers.filter((o) => o.status === 'sold'),
    expired: offers.filter((o) => ['expired', 'rejected', 'withdrawn'].includes(o.status)),
  };

  const currentOffers = offerBuckets[offerTab];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header & Utility Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 shadow-sm ring-1 ring-zinc-200/80">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
            Administrace zain.cz • Přihlášen: {username}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-[#141518]">
            Správa nabídek, rezervací a hostingu
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void runCron('reminders')}
            className="inline-flex items-center gap-1.5 bg-zinc-100 px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-200"
          >
            <Play className="h-3.5 w-3.5" />
            Spustit cron (expirace)
          </button>

          <button
            type="button"
            onClick={() => void runCron('bank-sync')}
            className="inline-flex items-center gap-1.5 bg-zinc-100 px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-200"
          >
            <Play className="h-3.5 w-3.5" />
            Fio bankovní sync
          </button>

          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedFile(
                '/api/admin/reservations/export.csv',
                'zain-provize-rezervace.csv'
              )
            }
            className="inline-flex items-center gap-1.5 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export provizí (CSV)
          </button>

          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedFile(
                '/api/admin/export-php-zip',
                'zain-cz-php-mysql-hosting.zip'
              )
            }
            className="inline-flex items-center gap-1.5 bg-[#141518] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
          >
            <FileArchive className="h-3.5 w-3.5" />
            Stáhnout PHP + MySQL balíček (.zip)
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 border border-zinc-200 px-3.5 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Odhlásit
          </button>
        </div>
      </div>

      {/* 12% Commission & GMV Financial Summary */}
      {financials && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80">
            <div className="text-xs font-bold text-zinc-500">Vybrané provize (12 %)</div>
            <div className="mt-1.5 text-2xl font-extrabold text-[#009E5B] tabular-nums">
              {formatCzk(financials.collected_fees_czk)}
            </div>
            <div className="mt-1 text-xs text-zinc-500 tabular-nums">
              Z celkového GMV {formatCzk(financials.gross_bookings_czk)}
            </div>
          </div>

          <div className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80">
            <div className="text-xs font-bold text-zinc-500">Čeká na QR úhradu</div>
            <div className="mt-1.5 text-2xl font-extrabold text-blue-700 tabular-nums">
              {formatCzk(financials.pending_fees_czk)}
            </div>
            <div className="mt-1 text-xs text-zinc-500 tabular-nums">
              {financials.waiting_payment_count} čeká na QR • {financials.waiting_owner_count} na
              majitele
            </div>
          </div>

          <div className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80">
            <div className="text-xs font-bold text-zinc-500">Obrat majitelů (88 %)</div>
            <div className="mt-1.5 text-2xl font-extrabold text-[#141518] tabular-nums">
              {formatCzk(financials.owner_payout_czk)}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              Přímý doplatek hostů majitelům objektů
            </div>
          </div>

          <div className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80">
            <div className="text-xs font-bold text-zinc-500">Zaplacené rezervace</div>
            <div className="mt-1.5 text-2xl font-extrabold text-[#141518] tabular-nums">
              {financials.paid_count} / {reservations.length}
            </div>
            <div className="mt-1 text-xs text-zinc-500 tabular-nums">
              Konverze {financials.conversion_rate_percent} % ze všech rezervací
            </div>
          </div>
        </section>
      )}

      {toast && (
        <div className="bg-emerald-50 p-4 text-sm font-bold text-emerald-900 ring-1 ring-emerald-200">
          {toast}
        </div>
      )}

      {/* Main section tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'properties' as const, label: `Objekty a iCal (${properties.length})` },
          { id: 'offers' as const, label: `Termíny (${offers.length})` },
          { id: 'reservations' as const, label: `Rezervace (${reservations.length})` },
          { id: 'alerts' as const, label: `Hlídač termínů (${alerts.length})` },
          { id: 'notifications' as const, label: `E-maily a zprávy (${notifications.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMainTab(tab.id)}
            className={`px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer ${
 mainTab === tab.id
 ? 'bg-[#141518] text-white shadow-sm'
 : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100'
 }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingData ? (
        <div className="h-64 animate-pulse bg-white ring-1 ring-zinc-200" />
      ) : mainTab === 'properties' ? (
        <div className="space-y-4">
          {properties.length === 0 ? (
            <div className="bg-white p-10 text-center text-sm text-zinc-500 ring-1 ring-zinc-200">
              Zatím nejsou registrovány žádné objekty.
            </div>
          ) : (
            properties.map((prop) => (
              <div
                key={prop.id}
                className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80 flex flex-col lg:flex-row gap-5"
              >
                <img
                  src={prop.images[0] || ''}
                  alt={prop.name}
                  referrerPolicy="no-referrer"
                  className="h-32 w-full lg:w-44 shrink-0 object-cover bg-zinc-100"
                />

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 text-[#00B86B]">
                      <Building2 className="h-3.5 w-3.5" />
                      {prop.property_type}
                    </span>
                    <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                    <span className="text-zinc-600">
                      {prop.region}, {prop.city}
                    </span>
                    <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold ${
 prop.booking_mode === 'instant'
 ? 'bg-emerald-50 text-emerald-800'
 : 'bg-zinc-100 text-zinc-700'
 }`}
                    >
                      {prop.booking_mode === 'instant'
                        ? 'Okamžitá rezervace'
                        : 'Potvrzení majitelem'}
                    </span>
                  </div>

                  <div className="text-base font-extrabold text-[#141518]">{prop.name}</div>

                  <div className="text-xs text-zinc-600 space-y-0.5">
                    <div>
                      <strong>Adresa:</strong> {prop.address}
                    </div>
                    <div>
                      <strong>Majitel:</strong> {prop.owner_name}, {prop.owner_phone},{' '}
                      {prop.owner_email}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-zinc-600 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#141518]">
                      <Calendar className="h-3.5 w-3.5 text-[#00B86B]" />
                      Aktivní termíny: {prop.active_slots_count ?? 0}
                    </span>
                    <span>Blokované intervaly: {prop.blocked_ranges_count ?? 0}</span>
                    <span>
                      iCal:{' '}
                      {prop.ical_import_url
                        ? prop.ical_last_synced_at
                          ? `synchronizováno ${formatDateTimeCz(prop.ical_last_synced_at)}`
                          : 'připojeno, čeká na aktualizaci'
                        : 'bez externího kalendáře'}
                    </span>
                  </div>

                  {prop.ical_last_error && (
                    <div className="bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                      Chyba iCal: {prop.ical_last_error}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap lg:flex-col gap-2 shrink-0 lg:w-56">
                  {prop.owner_token && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/majitel?token=${prop.owner_token}`)}
                      className="inline-flex items-center justify-center gap-1.5 bg-[#141518] px-3.5 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Otevřít portál majitele
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={syncingPropId === prop.id}
                    onClick={() => void syncPropertyIcal(prop.id)}
                    className="inline-flex items-center justify-center gap-1.5 bg-zinc-100 px-3.5 py-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncingPropId === prop.id ? 'animate-spin' : ''}`}
                    />
                    {syncingPropId === prop.id ? 'Synchronizuji' : 'Synchronizovat iCal'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : mainTab === 'offers' ? (
        <div className="space-y-4">
          {/* Sub-tabs for offer statuses */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['pending', `Čeká na schválení (${offerBuckets.pending.length})`],
                ['active', `Aktivní (${offerBuckets.active.length})`],
                ['checking', `V ověřování (${offerBuckets.checking.length})`],
                ['sold', `Prodáno (${offerBuckets.sold.length})`],
                ['expired', `Expirované a stažené (${offerBuckets.expired.length})`],
              ] as [OfferFilterTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setOfferTab(key)}
                className={`px-3.5 py-2 text-xs font-bold transition-colors ${
 offerTab === key
 ? 'bg-[#00B86B] text-white'
 : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100'
 }`}
              >
                {label}
              </button>
            ))}
          </div>

          {currentOffers.length === 0 ? (
            <div className="bg-white p-10 text-center text-sm text-zinc-500 ring-1 ring-zinc-200">
              V této záložce momentálně nejsou žádné nabídky.
            </div>
          ) : (
            <div className="space-y-4">
              {currentOffers.map((offer) => (
                <div
                  key={offer.id}
                  className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80 flex flex-col lg:flex-row gap-5"
                >
                  <img
                    src={offer.images[0] || ''}
                    alt={offer.public_title}
                    referrerPolicy="no-referrer"
                    className="h-32 w-full lg:w-44 shrink-0 object-cover bg-zinc-100"
                  />

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="text-[#00B86B]">{offer.property_type}</span>
                      <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                      <span className="text-zinc-600">
                        {offer.region}, {offer.city}
                      </span>
                      <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                      <span className="text-zinc-800 tabular-nums">
                        {formatDateRangeCz(offer.date_from, offer.date_to)}
                      </span>
                      {offer.is_featured && (
                        <span className="bg-[#141518] px-2 py-0.5 text-[11px] text-white">
                          TOP
                        </span>
                      )}
                    </div>

                    <div className="text-base font-extrabold text-[#141518]">
                      {offer.public_title}
                    </div>

                    <div className="text-xs text-zinc-600 space-y-0.5">
                      <div>
                        <strong>Skutečný název a adresa:</strong> {offer.private_name},{' '}
                        {offer.private_address}
                      </div>
                      <div>
                        <strong>Majitel:</strong> {offer.owner_name}, {offer.owner_phone},{' '}
                        {offer.owner_email}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-sm tabular-nums">
                      <span className="text-zinc-400 line-through">
                        {formatCzk(offer.original_price)}
                      </span>
                      <span className="font-extrabold text-[#141518]">
                        {formatCzk(offer.discount_price)}
                      </span>
                      <span className="text-xs font-bold text-[#00B86B]">
                        Sleva {offer.discount_percent} % • Poplatek 12 %:{' '}
                        {formatCzk(offer.deposit_amount)} •{' '}
                        {offer.booking_mode === 'instant' ? 'Okamžitá rezervace' : 'Na potvrzení'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap lg:flex-col gap-2 shrink-0 lg:w-52">
                    {offer.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateOffer(offer.id, { status: 'active' as OfferStatus }, 'Nabídka schválena a zveřejněna.')
                        }
                        className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Schválit
                      </button>
                    )}

                    {offer.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateOffer(offer.id, { status: 'rejected' as OfferStatus }, 'Nabídka byla zamítnuta.')
                        }
                        className="inline-flex items-center justify-center gap-1.5 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Zamítnout
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setFbOffer(offer)}
                      className="inline-flex items-center justify-center gap-1.5 bg-[#00B86B] px-3 py-2 text-xs font-bold text-white hover:bg-[#009E5B]"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Připravit pro FB skupinu
                    </button>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(offer)}
                        className="inline-flex items-center justify-center bg-zinc-100 p-2 text-zinc-700 hover:bg-zinc-200"
                        title="Upravit nabídku"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void updateOffer(
                            offer.id,
                            { is_featured: !offer.is_featured },
                            offer.is_featured ? 'TOP označení odebráno.' : 'Nabídka označena jako TOP.'
                          )
                        }
                        className={`inline-flex items-center justify-center p-2 ${
 offer.is_featured
 ? 'bg-amber-100 text-amber-800'
 : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
 }`}
                        title="Přepnout TOP"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteOffer(offer.id)}
                        className="inline-flex items-center justify-center bg-red-50 p-2 text-red-700 hover:bg-red-100"
                        title="Smazat nabídku"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : mainTab === 'reservations' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-5 py-4 shadow-sm ring-1 ring-zinc-200/80">
            <div>
              <h2 className="text-sm font-extrabold text-[#141518]">
                Přehled rezervací a 12 % provizí
              </h2>
              <p className="text-xs text-zinc-500">
                Stáhněte kompletní CSV přehled pro účetnictví (VS, 12 % provize, 88 % doplatek
                majiteli, stavy).
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadAuthenticatedFile(
                  '/api/admin/reservations/export.csv',
                  'zain-provize-rezervace.csv'
                )
              }
              className="inline-flex items-center gap-1.5 self-start sm:self-auto bg-[#141518] px-4 py-2 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export provizí (CSV)
            </button>
          </div>

          {reservations.length === 0 ? (
            <div className="bg-white p-10 text-center text-sm text-zinc-500 ring-1 ring-zinc-200">
              Zatím nebyly vytvořeny žádné rezervace.
            </div>
          ) : (
            reservations.map((r) => {
              const badge = RESERVATION_STATUS_LABELS[r.status] || {
                label: r.status,
                cls: 'bg-zinc-100 text-zinc-700',
              };
              return (
                <div
                  key={r.id}
                  className="bg-white p-5 shadow-sm ring-1 ring-zinc-200/80 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#141518]">
                          Rezervace #{r.id}
                        </span>
                        <span className={`px-2.5 py-0.5 text-xs font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {r.variable_symbol && (
                          <span className="text-xs font-bold text-zinc-600 tabular-nums">
                            VS: {r.variable_symbol}
                          </span>
                        )}
                        {(r.waitlist_count || 0) > 0 && (
                          <span className="text-xs font-bold text-amber-800">
                            Náhradníků ve frontě: {r.waitlist_count}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-bold text-zinc-800">
                        {r.offer_title} ({r.offer_region},{' '}
                        {formatDateRangeCz(r.date_from || '', r.date_to || '')})
                      </div>
                    </div>

                    <div className="text-sm sm:text-right tabular-nums">
                      <div className="font-extrabold text-[#141518]">
                        Celkem: {formatCzk(r.total_price)}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {r.deposit_amount > 0
                          ? `Poplatek 12 %: ${formatCzk(r.deposit_amount)} • Doplatek 88 %: ${formatCzk(r.remaining_amount)}`
                          : '0 Kč poplatek • Platba přímo majiteli'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F7F8FA] p-3.5 text-xs text-zinc-700">
                    <div>
                      <strong>Host:</strong> {r.guest_name}, {r.guest_email}, {r.guest_phone}
                      {r.note ? <div className="mt-1 text-zinc-500">Poznámka: {r.note}</div> : null}
                    </div>
                    <div className="space-y-1">
                      {r.status === 'waiting_owner' && r.owner_expires_at && (
                        <div className="inline-flex items-center gap-1.5 font-bold text-amber-800">
                          <Clock className="h-3.5 w-3.5" />
                          Limit majitele do: {formatDateTimeCz(r.owner_expires_at)}
                        </div>
                      )}
                      {r.status === 'waiting_payment' && r.payment_expires_at && (
                        <div className="inline-flex items-center gap-1.5 font-bold text-blue-800">
                          <Clock className="h-3.5 w-3.5" />
                          Limit QR platby do: {formatDateTimeCz(r.payment_expires_at)}
                        </div>
                      )}
                      {r.paid_at && (
                        <div className="font-bold text-emerald-700">
                          Zaplaceno dne: {formatDateTimeCz(r.paid_at)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {r.status === 'waiting_owner' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/confirm-owner?token=${r.owner_token}`)}
                        className="inline-flex items-center gap-1.5 bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Otevřít potvrzovací odkaz majitele
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onNavigate(`/platba?token=${r.guest_token}`)}
                      className="inline-flex items-center gap-1.5 bg-zinc-100 px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-200 cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Stránka QR platby hosta
                    </button>

                    {(r.status === 'confirmed' || r.status === 'paid') && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/doklad?token=${r.guest_token}`)}
                        className="inline-flex items-center gap-1.5 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Doklad (PDF)
                      </button>
                    )}

                    {['waiting_owner', 'waiting_payment'].includes(r.status) && (
                      <>
                        <button
                          type="button"
                          onClick={() => void markPaid(r.id)}
                          className="inline-flex items-center gap-1.5 bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Ručně potvrdit platbu (12 %)
                        </button>

                        <button
                          type="button"
                          onClick={() => void cancelReservation(r.id)}
                          className="inline-flex items-center gap-1.5 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Zrušit a uvolnit termín
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : mainTab === 'alerts' ? (
        <div className="bg-white p-6 shadow-sm ring-1 ring-zinc-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#141518]">
                Zájemci z Hlídače volných termínů
              </h2>
              <p className="text-xs text-zinc-500">
                Exportujte kontakty do CSV pro rozesílku nebo import do e-mailingu.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadAuthenticatedFile(
                  '/api/admin/alerts/export.csv',
                  'zain-hlidac-zajemci.csv'
                )
              }
              className="inline-flex items-center gap-2 bg-[#141518] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B]"
            >
              <Download className="h-4 w-4" />
              Exportovat do CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 text-xs font-bold uppercase text-zinc-500">
                  <th className="py-2.5 pr-4">E-mail</th>
                  <th className="py-2.5 pr-4">Telefon</th>
                  <th className="py-2.5 pr-4">Region</th>
                  <th className="py-2.5 pr-4">Styl pobytu</th>
                  <th className="py-2.5 pr-4">Max. cena</th>
                  <th className="py-2.5">Zapsáno</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 pr-4 font-semibold text-[#141518]">{a.email}</td>
                    <td className="py-3 pr-4 text-zinc-600">{a.phone || 'neuvedeno'}</td>
                    <td className="py-3 pr-4 text-zinc-700">{a.region || 'Všechny regiony'}</td>
                    <td className="py-3 pr-4 text-zinc-700">{a.mood_tag || 'Libovolný'}</td>
                    <td className="py-3 pr-4 tabular-nums text-zinc-700">
                      {a.max_price ? formatCzk(a.max_price) : 'bez limitu'}
                    </td>
                    <td className="py-3 text-xs text-zinc-500 tabular-nums">
                      {formatDateTimeCz(a.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className="bg-white p-4 shadow-sm ring-1 ring-zinc-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Mail className="h-3.5 w-3.5 text-[#00B86B]" />
                  <span className="uppercase text-zinc-500">{n.channel}</span>
                  <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                  <span className="text-[#141518]">{n.recipient}</span>
                  <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                  <span className="text-zinc-500 tabular-nums">{formatDateTimeCz(n.created_at)}</span>
                </div>
                <div className="text-sm font-bold text-[#141518]">{n.subject}</div>
                <p className="text-xs text-zinc-600 leading-relaxed">{n.body}</p>
              </div>
              {n.action_url && (
                <button
                  type="button"
                  onClick={() => onNavigate(n.action_url!)}
                  className="shrink-0 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00B86B]"
                >
                  Otevřít odkaz
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Facebook 1080x1350 Canvas Modal */}
      {fbOffer && <FbCanvasModal offer={fbOffer} onClose={() => setFbOffer(null)} />}

      {/* Edit Offer Modal */}
      {editingOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveEditOffer}
            className="w-full max-w-xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h2 className="text-lg font-extrabold text-[#141518]">Upravit nabídku</h2>
              <button
                type="button"
                onClick={() => setEditingOffer(null)}
                className="p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">Veřejný název</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full border border-zinc-200 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Skutečný název (soukromý)
              </label>
              <input
                type="text"
                required
                value={editPrivateName}
                onChange={(e) => setEditPrivateName(e.target.value)}
                className="w-full border border-zinc-200 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Běžná cena (Kč)</label>
                <input
                  type="number"
                  required
                  value={editOrigPrice}
                  onChange={(e) => setEditOrigPrice(e.target.value)}
                  className="w-full border border-zinc-200 px-3.5 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Akční cena (Kč)</label>
                <input
                  type="number"
                  required
                  value={editDiscPrice}
                  onChange={(e) => setEditDiscPrice(e.target.value)}
                  className="w-full border border-zinc-200 px-3.5 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">Popis</label>
              <textarea
                rows={4}
                required
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full border border-zinc-200 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingOffer(null)}
                className="bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-700"
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="bg-[#141518] px-5 py-2 text-sm font-bold text-white hover:bg-[#00B86B]"
              >
                Uložit změny
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
