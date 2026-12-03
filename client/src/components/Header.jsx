import React from 'react';
import { Printer, Globe, Shield, ArrowUpRight } from 'lucide-react';
import { useTranslation } from '../i18n';
export const Header = ({ currentView = 'customer', shopName }) => {
    const { lang, setLanguage, t } = useTranslation();
    return (<header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between">
        <a href="#/print" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center text-white">
            <Printer className="w-5 h-5"/>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 tracking-tight text-base">Printora</span>
              <span className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-200">
                POS
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium truncate max-w-[180px] sm:max-w-xs">
              {shopName || t.shop_title}
            </p>
          </div>
        </a>

        <div className="flex items-center gap-2">
          {/* Language Switcher */}
          <button onClick={() => setLanguage(lang === 'en' ? 'hi' : 'en')} className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors" title="Toggle Language / भाषा बदलें">
            <Globe className="w-3.5 h-3.5 text-slate-600"/>
            <span>{lang === 'en' ? 'हिंदी' : 'English'}</span>
          </button>

          {/* Admin Navigation */}
          {currentView === 'customer' ? (<a href="#/admin" className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors">
              <Shield className="w-3.5 h-3.5 text-slate-500"/>
              <span className="hidden sm:inline">Counter Login</span>
            </a>) : (<a href="#/print" className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors border border-slate-200">
              <span>Customer View</span>
              <ArrowUpRight className="w-3.5 h-3.5"/>
            </a>)}
        </div>
      </div>
    </header>);
};
