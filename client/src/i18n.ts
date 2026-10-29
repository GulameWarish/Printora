import { useState, useEffect } from 'react';

export type Language = 'en' | 'hi';

export const translations = {
  en: {
    shop_title: 'CyberPrint Digital Xerox & Print Hub',
    scan_to_print: 'Scan QR to Print Documents',
    step1_upload: '1. Upload Document',
    step2_options: '2. Print Options',
    step3_summary: '3. Price & Pay',
    step4_status: '4. Print Status',
    drag_drop_text: 'Tap here to upload PDF or Images from your phone',
    drag_drop_sub: 'Supports PDF, JPG, PNG, WEBP (Single or Multiple files)',
    camera_btn: 'Take Photo / Scan Document',
    auto_recommend: 'Auto Recommended Settings',
    remove_file: 'Remove',
    pages_detected: 'pages detected',
    copies: 'Copies',
    color_mode: 'Color Mode',
    black_white: 'Black & White (B&W)',
    color: 'Full Color',
    paper_size: 'Paper Size',
    sides: 'Print Sides',
    single_side: 'Single Sided',
    double_side: 'Double Sided (Back-to-Back)',
    page_selection: 'Page Selection',
    all_pages: 'All Pages',
    custom_pages: 'Selected Pages / Range',
    range_placeholder: 'e.g. 1-5, 8, 10-12',
    range_hint: 'Only valid pages inside document are accepted.',
    price_breakdown: 'Price Breakdown',
    rate_per_page: 'Rate per page',
    total_sheets: 'Total paper sheets',
    service_charge: 'Service charge',
    grand_total: 'Total Amount to Pay',
    pay_upi: 'Pay via UPI / QR Code',
    pay_cash: 'Pay by Cash at Counter',
    cash_pending_title: 'Cash Payment Pending',
    cash_pending_desc: 'Please visit the shop counter and pay the exact amount. The operator will confirm your payment to begin printing.',
    order_id: 'Order ID',
    status_draft: 'Draft',
    status_pending: 'Waiting for Payment',
    status_paid: 'Payment Confirmed',
    status_printing: 'Printing in Progress...',
    status_completed: 'Printing Completed!',
    status_failed: 'Printing Failed',
    status_offline: 'Printer is Offline',
    collect_prints: 'Please collect your printed documents from the shop counter!',
    admin_login: 'Admin / Operator Login',
    admin_portal: 'Cyber Café Counter Dashboard',
    confirm_cash: 'Confirm Cash Payment',
    operator_cam: 'Capture Receipt Photo',
    reprint: 'Reprint Job',
    reports: 'Daily Sales & Reports',
    pricing_config: 'Price Configuration',
    printers_config: 'Printer Management',
    qr_poster: 'Shop QR Poster & Standee',
    test_print: 'Test Print Page',
  },
  hi: {
    shop_title: 'साइबरप्रिंट डिजिटल फोटोकॉपी एवं प्रिंट हब',
    scan_to_print: 'दस्तावेज़ प्रिंट करने के लिए QR स्कैन करें',
    step1_upload: '1. दस्तावेज़ अपलोड करें',
    step2_options: '2. प्रिंट विकल्प चुनें',
    step3_summary: '3. मूल्य एवं भुगतान',
    step4_status: '4. प्रिंट स्थिति',
    drag_drop_text: 'फ़ोन से PDF या फ़ोटो अपलोड करने के लिए यहाँ दबाएँ',
    drag_drop_sub: 'PDF, JPG, PNG, WEBP समर्थित (एक या अधिक फाइलें)',
    camera_btn: 'कैमरा से फ़ोटो लें / स्कैन करें',
    auto_recommend: 'स्वचालित अनुशंसित सेटिंग्स',
    remove_file: 'हटाएं',
    pages_detected: 'पेज मिले',
    copies: 'प्रतियां (Copies)',
    color_mode: 'प्रिंट का रंग',
    black_white: 'ब्लैक एंड व्हाइट (B&W)',
    color: 'रंगीन (Color)',
    paper_size: 'कागज़ का आकार (Paper Size)',
    sides: 'प्रिंट के पक्ष (Sides)',
    single_side: 'एक तरफ़ा (Single Sided)',
    double_side: 'दोनों तरफ़ा (Double Sided)',
    page_selection: 'पेज चयन',
    all_pages: 'सभी पेज (All Pages)',
    custom_pages: 'चुनिंदा पेज (Custom Range)',
    range_placeholder: 'जैसे: 1-5, 8, 10-12',
    range_hint: 'केवल दस्तावेज़ के वैध पेज ही स्वीकार किए जाएंगे।',
    price_breakdown: 'मूल्य विवरण (Price Breakdown)',
    rate_per_page: 'प्रति पेज दर',
    total_sheets: 'कुल कागज़ की शीटें',
    service_charge: 'सेवा शुल्क',
    grand_total: 'कुल भुगतान राशि',
    pay_upi: 'UPI / QR कोड से ऑनलाइन भुगतान करें',
    pay_cash: 'काउंटर पर नकद (Cash) भुगतान करें',
    cash_pending_title: 'नकद भुगतान प्रतीक्षारत',
    cash_pending_desc: 'कृपया दुकान के काउंटर पर जाकर नकद भुगतान करें। दुकानदार द्वारा भुगतान की पुष्टि करने के बाद ही प्रिंट शुरू होगा।',
    order_id: 'ऑर्डर संख्या (Order ID)',
    status_draft: 'ड्राफ्ट',
    status_pending: 'भुगतान की प्रतीक्षा',
    status_paid: 'भुगतान सफल',
    status_printing: 'प्रिंटिंग जारी है...',
    status_completed: 'प्रिंटिंग पूरी हो गई!',
    status_failed: 'प्रिंटिंग विफल',
    status_offline: 'प्रिंटर ऑफ़लाइन है',
    collect_prints: 'कृपया अपने प्रिंट किए गए दस्तावेज़ काउंटर से प्राप्त करें!',
    admin_login: 'दुकानदार / ऑपरेटर लॉगिन',
    admin_portal: 'साइबर कैफ़े काउंटर डैशबोर्ड',
    confirm_cash: 'नकद भुगतान की पुष्टि करें',
    operator_cam: 'रसीद / नकद फ़ोटो लें',
    reprint: 'पुनः प्रिंट करें',
    reports: 'दैनिक बिक्री और रिपोर्ट',
    pricing_config: 'मूल्य निर्धारण सेटिंग्स',
    printers_config: 'प्रिंटर प्रबंधन',
    qr_poster: 'दुकान का QR पोस्टर एवं स्टैन्डी',
    test_print: 'टेस्ट प्रिंट निकालें',
  },
};

let currentLang: Language = (localStorage.getItem('cyberprint_lang') as Language) || 'en';
const listeners = new Set<(lang: Language) => void>();

export function setLanguage(lang: Language) {
  currentLang = lang;
  localStorage.setItem('cyberprint_lang', lang);
  listeners.forEach((cb) => cb(lang));
}

export function useTranslation() {
  const [lang, setLangState] = useState<Language>(currentLang);

  useEffect(() => {
    const handler = (newLang: Language) => setLangState(newLang);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return {
    lang,
    setLanguage,
    t: translations[lang],
  };
}
