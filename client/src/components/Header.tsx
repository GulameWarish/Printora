import React from 'react';
import { Printer, Globe, Shield, Sparkles } from 'lucide-react';
import { useTranslation } from '../i18n';

interface HeaderProps {
  currentView?: 'customer' | 'admin';
  shopName?: string;
}

export const Header: React.FC<HeaderProps> = ({ currentView = 'customer', shopName }) => {
  const { lang, setLanguage, t } = useTranslation();

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
        <a href="#/print" className="flex items-center gap-2.5 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20 group-hover:scale-105 transition-transform">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 tracking-tight text-lg">CyberPrint</span>
              <span className="bg-brand-50 text-brand-700 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-brand-200">
                Auto-QR
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium truncate max-w-[200px] sm:max-w-xs">
              {shopName || t.shop_title}
            </p>
          </div>
        </a>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Language Switcher */}
          <button
            onClick={() => setLanguage(lang === 'en' ? 'hi' : 'en')}
            className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
            title="Toggle Language / भाषा बदलें"
          >
            <Globe className="w-3.5 h-3.5 text-brand-600" />
            <span>{lang === 'en' ? 'हिंदी' : 'English'}</span>
          </button>

          {/* Admin Navigation */}
          {currentView === 'customer' ? (
            <a
              href="#/admin"
              className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Admin / Counter</span>
            </a>
          ) : (
            <a
              href="#/print"
              className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg text-brand-600 bg-brand-50 hover:bg-brand-100 transition-colors border border-brand-200"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Customer Scan View</span>
            </a>
          )}
        </div>
      </div>
    </header>
  );
};
