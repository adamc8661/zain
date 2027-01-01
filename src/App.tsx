import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { AddOfferPage } from './pages/AddOfferPage';
import { AdminPage } from './pages/AdminPage';
import { DemandGuestPage } from './pages/DemandGuestPage';
import { DemandRespondPage } from './pages/DemandRespondPage';
import { DemandsPage } from './pages/DemandsPage';
import { DetailPage } from './pages/DetailPage';
import { ForOwnersPage } from './pages/ForOwnersPage';
import { HomePage } from './pages/HomePage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { LocationsPage } from './pages/LocationsPage';
import { MapPage } from './pages/MapPage';
import { OwnerConfirmPage } from './pages/OwnerConfirmPage';
import { OwnerPortalPage } from './pages/OwnerPortalPage';
import { PaymentPage } from './pages/PaymentPage';
import { ReceiptPage } from './pages/ReceiptPage';
import { WatchdogPage } from './pages/WatchdogPage';
import { WithdrawPage } from './pages/WithdrawPage';

interface RouteState {
  pathname: string;
  search: string;
}

function getCurrentRoute(): RouteState {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

function getPageTitle(pathname: string): string {
  if (pathname === '/mapa') return 'Mapa volných termínů | zain.cz';
  if (pathname === '/lokality') return 'Lokality a typy pobytů | zain.cz';
  if (pathname === '/poptavky') return 'Poptávky ubytování | zain.cz';
  if (pathname === '/nabidnout') return 'Odpověď na poptávku | zain.cz';
  if (pathname === '/poptavka') return 'Vaše poptávka a nabídky | zain.cz';
  if (pathname === '/hlidac') return 'Hlídač volných termínů | zain.cz';
  if (pathname === '/jak-to-funguje') return 'Jak funguje rezervace | zain.cz';
  if (pathname === '/pro-majitele') return 'Pro majitele a hotely | zain.cz';
  if (pathname === '/majitel') return 'Portál majitele | zain.cz';
  if (pathname === '/pridat-termin') return 'Přidat objekt zdarma | zain.cz';
  if (pathname.startsWith('/admin')) return 'Administrace | zain.cz';
  return 'zain.cz | Last minute pobyty v Česku a na Slovensku';
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(getCurrentRoute);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<string | null>(null);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setRoute(getCurrentRoute());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(getCurrentRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.title = getPageTitle(route.pathname);
  }, [route.pathname]);

  const params = new URLSearchParams(route.search);
  const tokenParam = params.get('token') || '';
  const actionParam = params.get('action') || '';
  const pathname = route.pathname;

  const renderPage = () => {
    if (pathname === '/' || pathname === '/index.php') {
      return <HomePage onNavigate={navigate} search={route.search} />;
    }

    if (pathname === '/mapa') {
      return <MapPage onNavigate={navigate} />;
    }

    if (pathname === '/lokality') {
      return <LocationsPage onNavigate={navigate} />;
    }

    if (pathname === '/hlidac') {
      return <WatchdogPage onNavigate={navigate} />;
    }

    if (pathname === '/jak-to-funguje') {
      return <HowItWorksPage onNavigate={navigate} />;
    }

    if (pathname === '/poptavky') {
      return <DemandsPage onNavigate={navigate} />;
    }

    if (pathname === '/nabidnout') {
      return <DemandRespondPage token={tokenParam} onNavigate={navigate} />;
    }

    if (pathname === '/poptavka') {
      return <DemandGuestPage token={tokenParam} onNavigate={navigate} />;
    }

    if (pathname === '/pro-majitele') {
      return <ForOwnersPage onNavigate={navigate} />;
    }

    if (pathname.startsWith('/detail/')) {
      const slug = decodeURIComponent(pathname.slice('/detail/'.length));
      return <DetailPage slug={slug} search={location.search} onNavigate={navigate} />;
    }
    if (pathname === '/detail.php' && params.get('slug')) {
      return (
        <DetailPage
          slug={params.get('slug') || ''}
          search={location.search}
          onNavigate={navigate}
        />
      );
    }

    if (pathname === '/pridat-termin' || pathname === '/pridat-termin.php') {
      return <AddOfferPage onNavigate={navigate} search={route.search} />;
    }

    if (pathname === '/majitel' || pathname === '/majitel.php') {
      return (
        <OwnerPortalPage
          token={tokenParam}
          demoMode={params.get('demo') === '1'}
          onNavigate={navigate}
        />
      );
    }

    if (pathname === '/confirm-owner' || pathname === '/confirm-owner.php') {
      return (
        <OwnerConfirmPage
          token={tokenParam}
          initialAction={actionParam}
          onNavigate={navigate}
        />
      );
    }

    if (
      pathname === '/rezervace' ||
      pathname === '/platba' ||
      pathname === '/platba.php'
    ) {
      return <PaymentPage token={tokenParam} onNavigate={navigate} />;
    }

    if (pathname === '/doklad' || pathname === '/doklad.php') {
      return <ReceiptPage token={tokenParam} onNavigate={navigate} />;
    }

    if (pathname === '/stahnout-nabidku' || pathname === '/stahnout-nabidku.php') {
      return <WithdrawPage token={tokenParam} onNavigate={navigate} />;
    }

    if (pathname.startsWith('/admin')) {
      return (
        <AdminPage
          token={adminToken}
          username={adminUser}
          onLoginSuccess={(t, u) => {
            setAdminToken(t);
            setAdminUser(u);
          }}
          onLogout={() => {
            setAdminToken(null);
            setAdminUser(null);
          }}
          onNavigate={navigate}
        />
      );
    }

    return <HomePage onNavigate={navigate} search={route.search} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1A1A1A]">
      <Header currentPath={pathname} onNavigate={navigate} />
      <div className="flex-1">{renderPage()}</div>
      <Footer onNavigate={navigate} />
    </div>
  );
}
