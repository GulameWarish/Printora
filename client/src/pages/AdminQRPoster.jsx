import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, Sparkles, MapPin } from 'lucide-react';
export const AdminQRPoster = ({ token }) => {
    const [shop, setShop] = useState({
        id: 'shop_cyberprint_main',
        name: 'SpeedPrint Cyber & Xerox Center',
        tagline: 'Instant Mobile Document Upload & High-Speed Printing',
        address: 'Shop No. 4, College Main Road, Opposite Gate #2',
        phone: '+91 98765 43210',
        upi_id: 'speedprint@upi',
    });
    const [saving, setSaving] = useState(false);
    const [networkBaseUrl, setNetworkBaseUrl] = useState(() => {
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        return isLocal ? '' : window.location.origin;
    });
    useEffect(() => {
        axios.get('/api/admin/settings', {
            headers: { Authorization: `Bearer ${token}` },
        }).then(res => {
            if (res.data?.shop)
                setShop(res.data.shop);
        }).catch(err => console.error(err));
        // Fetch real LAN IP / Public URL so mobile QR works even when Admin is opened on localhost
        axios.get('/api/network-info').then(res => {
            if (res.data?.publicUrl) {
                const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                if (isLocal) {
                    setNetworkBaseUrl(res.data.publicUrl);
                }
            }
        }).catch(() => { });
    }, [token]);
    const handleUpdateShop = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            await axios.put('/api/admin/settings/shop', shop, {
                headers: { Authorization: `Bearer ${token}` },
            });
            alert('Shop branding updated!');
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to update shop details');
        }
        finally {
            setSaving(false);
        }
    };
    const handlePrintPoster = () => {
        window.print();
    };
    // URL that mobile phone will open when scanning the QR
    const effectiveBase = (networkBaseUrl || window.location.origin).replace(/\/+$/, '');
    const qrTargetUrl = `${effectiveBase}/#/print?shop=${shop.id}`;
    return (<div className="space-y-6">
      {/* Action Header */}
      <div className="flex items-center justify-between no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Shop QR Standee & Poster</h2>
          <p className="text-xs text-slate-500">
            Print this permanent QR poster and place it on your Cyber Café counter for customers to scan.
          </p>
        </div>

        <button onClick={handlePrintPoster} className="flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-2xl text-xs font-bold shadow-md shadow-brand-600/20">
          <Printer className="w-4 h-4"/>
          Print Counter Standee (A4)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Printable Standee Sheet (A4 Proportion) */}
        <div className="lg:col-span-2 flex justify-center">
          <div id="printable-poster" className="w-full max-w-[480px] bg-white rounded-3xl border-4 border-slate-900 shadow-2xl p-6 sm:p-8 text-center flex flex-col justify-between print:border-none print:shadow-none print:max-w-none print:w-full print:p-0">
            {/* Header / Shop Branding */}
            <div className="border-b-2 border-slate-100 pb-4">
              <div className="inline-flex items-center gap-1.5 bg-brand-600 text-white text-[11px] font-black uppercase px-3 py-1 rounded-full mb-2 tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-amber-300"/>
                <span>Self-Service Mobile Xerox</span>
              </div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                {shop.name}
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {shop.tagline}
              </p>
            </div>

            {/* Main QR Code Box */}
            <div className="my-6 p-6 bg-slate-50 rounded-3xl border-2 border-dashed border-brand-300 flex flex-col items-center justify-center">
              <h3 className="text-base font-black text-slate-900 mb-1">
                SCAN HERE TO PRINT
              </h3>
              <p className="text-xs font-bold text-brand-600 mb-4">
                यहाँ स्कैन करके तुरंत प्रिंट निकालें
              </p>

              <div className="p-4 bg-white rounded-2xl shadow-md border border-slate-200">
                <QRCodeSVG value={qrTargetUrl} size={220} level="H" includeMargin className="rounded-lg"/>
              </div>

              <p className="text-[11px] text-slate-400 font-mono mt-3 max-w-[280px] truncate">
                {qrTargetUrl}
              </p>
            </div>

            {/* 3 Step Instructions */}
            <div className="grid grid-cols-3 gap-2 text-left mb-6">
              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-6 h-6 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs font-black mb-1">
                  1
                </div>
                <p className="text-[11px] font-bold text-slate-900">Scan & Upload</p>
                <p className="text-[9px] text-slate-500">PDF or photos from phone</p>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-6 h-6 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs font-black mb-1">
                  2
                </div>
                <p className="text-[11px] font-bold text-slate-900">Select Copies</p>
                <p className="text-[9px] text-slate-500">Color/B&W & see exact price</p>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-6 h-6 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs font-black mb-1">
                  3
                </div>
                <p className="text-[11px] font-bold text-slate-900">Pay & Collect</p>
                <p className="text-[9px] text-slate-500">Auto prints at counter</p>
              </div>
            </div>

            {/* Footer with Shop Details & UPI */}
            <div className="border-t-2 border-slate-100 pt-4 text-xs text-slate-600 space-y-1">
              <div className="flex items-center justify-center gap-1.5 font-bold text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-brand-600"/>
                <span>{shop.address}</span>
              </div>
              <div className="flex items-center justify-center gap-3 text-[11px] text-slate-500">
                {shop.phone && <span>Helpline: {shop.phone}</span>}
                {shop.upi_id && <span>UPI: {shop.upi_id}</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Shop Branding Configuration Form */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4 no-print h-fit">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Edit Shop Standee Details
          </h3>

          <form onSubmit={handleUpdateShop} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Cyber Café Name</label>
              <input type="text" value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"/>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tagline</label>
              <input type="text" value={shop.tagline || ''} onChange={(e) => setShop({ ...shop, tagline: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"/>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Shop Address</label>
              <input type="text" value={shop.address || ''} onChange={(e) => setShop({ ...shop, address: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"/>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number</label>
              <input type="text" value={shop.phone || ''} onChange={(e) => setShop({ ...shop, phone: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"/>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Shop UPI VPA</label>
              <input type="text" value={shop.upi_id || ''} onChange={(e) => setShop({ ...shop, upi_id: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-mono"/>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-brand-700 mb-1">
                Mobile QR Base URL (Real IP / Public URL)
              </label>
              <input type="text" value={networkBaseUrl} onChange={(e) => setNetworkBaseUrl(e.target.value)} placeholder="http://192.168.x.x:5000 or https://..." className="w-full px-3 py-2 text-xs border border-brand-300 bg-brand-50/40 rounded-xl font-mono text-slate-800"/>
              <p className="text-[10px] text-slate-500 mt-1">
                Phone par scan karne ke liye yahan aapka Wi-Fi IP ya Cloudflare/Ngrok HTTPS URL hona chahiye (localhost nahi).
              </p>
            </div>

            <button type="submit" disabled={saving} className="w-full mt-2 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs">
              {saving ? 'Updating...' : 'Update Standee Text'}
            </button>
          </form>
        </div>
      </div>
    </div>);
};
