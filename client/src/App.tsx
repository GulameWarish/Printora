import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { CustomerUpload } from './pages/CustomerUpload';
import { OrderTracking } from './pages/OrderTracking';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminPricing } from './pages/AdminPricing';
import { AdminPrinters } from './pages/AdminPrinters';
import { AdminQRPoster } from './pages/AdminQRPoster';
import { AdminReports } from './pages/AdminReports';
import { AdminLogin } from './pages/AdminLogin';
import {
  Printer, QrCode, DollarSign, BarChart3, Settings, LogOut,
  Layers, Shield, Sparkles
} from 'lucide-react';
import { useTranslation } from './i18n';

export const App: React.FC = () => {
  const { t } = useTranslation();
  const [route, setRoute] = useState<string>(() => window.location.hash || '#/print');
  const [adminToken, setAdminToken] = useState<string | null>(() => localStorage.getItem('cyberprint_admin_token'));
  const [adminUser, setAdminUser] = useState<any | null>(() => {
    const saved = localStorage.getItem('cyberprint_admin_user');
    return saved ? JSON.parse(saved) : null;
  });

  // Listen to hash changes for smooth zero-config client routing
  useEffect(() => {
    const handleHashChange = () => {
      setRoute(window.location.hash || '#/print');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleLoginSuccess = (token: string, user: any) => {
    setAdminToken(token);
    setAdminUser(user);
    localStorage.setItem('cyberprint_admin_token', token);
    localStorage.setItem('cyberprint_admin_user', JSON.stringify(user));
    window.location.hash = '#/admin';
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminUser(null);
    localStorage.removeItem('cyberprint_admin_token');
    localStorage.removeItem('cyberprint_admin_user');
    window.location.hash = '#/print';
  };

  // Route parsing
  const isTracking = route.startsWith('#/track/');
  const trackingOrderId = isTracking ? route.replace('#/track/', '') : null;
  const isAdminRoute = route.startsWith('#/admin');

  // If customer is on tracking page
  if (isTracking && trackingOrderId) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans">
        <Header currentView="customer" />
        <OrderTracking orderId={trackingOrderId} />
      </div>
    );
  }

  // If on Admin routes
  if (isAdminRoute) {
    if (!adminToken) {
      return (
        <div className="min-h-screen bg-slate-50 font-sans">
          <Header currentView="admin" />
          <AdminLogin onLoginSuccess={handleLoginSuccess} />
        </div>
      );
    }

    const currentAdminTab = route.split('?')[0];

    return (
      <div className="min-h-screen bg-slate-50 font-sans">
        <Header currentView="admin" />

        {/* Admin Navigation Sub-Header */}
        <div className="bg-white border-b border-slate-200 sticky top-14 z-20 no-print">
          <div className="max-w-6xl mx-auto px-4 flex items-center justify-between overflow-x-auto gap-2">
            <div className="flex items-center gap-1 py-2">
              <a
                href="#/admin"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  currentAdminTab === '#/admin'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Live Queue</span>
              </a>

              <a
                href="#/admin/poster"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  currentAdminTab === '#/admin/poster'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Shop QR Standee</span>
              </a>

              <a
                href="#/admin/printers"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  currentAdminTab === '#/admin/printers'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Printers</span>
              </a>

              <a
                href="#/admin/pricing"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  currentAdminTab === '#/admin/pricing'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>Pricing</span>
              </a>

              <a
                href="#/admin/reports"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  currentAdminTab === '#/admin/reports'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Reports</span>
              </a>
            </div>

            <button
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl flex items-center gap-1 shrink-0"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Admin Content Area */}
        <main className="max-w-6xl mx-auto px-4 py-6">
          {currentAdminTab === '#/admin' && <AdminDashboard token={adminToken} />}
          {currentAdminTab === '#/admin/pricing' && <AdminPricing token={adminToken} />}
          {currentAdminTab === '#/admin/printers' && <AdminPrinters token={adminToken} />}
          {currentAdminTab === '#/admin/poster' && <AdminQRPoster token={adminToken} />}
          {currentAdminTab === '#/admin/reports' && <AdminReports token={adminToken} />}
        </main>
      </div>
    );
  }

  // Default: Customer Mobile-First Document Upload Screen
  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <Header currentView="customer" />
      <CustomerUpload />
    </div>
  );
};

export default App;
