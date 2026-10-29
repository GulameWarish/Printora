import QRCode from 'qrcode';

export interface UpiPaymentDetails {
  upiString: string;
  qrCodeDataUrl: string;
  upiId: string;
  payeeName: string;
  amount: number;
  orderId: string;
  intentUrl: string;
}

/**
 * Generates an NPCI-compliant UPI payment intent string and dynamic QR Code Data URL.
 */
export async function generateUpiPayment(
  upiId: string,
  payeeName: string,
  amount: number,
  orderId: string
): Promise<UpiPaymentDetails> {
  const cleanAmount = amount.toFixed(2);
  const note = `Print_Order_${orderId}`;

  // Standard NPCI UPI URI Specification:
  // upi://pay?pa=...&pn=...&am=...&cu=INR&tr=...&tn=...
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: cleanAmount,
    cu: 'INR',
    tr: orderId,
    tn: note,
  });

  const upiString = `upi://pay?${params.toString()}`;

  const qrCodeDataUrl = await QRCode.toDataURL(upiString, {
    errorCorrectionLevel: 'M',
    margin: 2,
    scale: 8,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  return {
    upiString,
    qrCodeDataUrl,
    upiId,
    payeeName,
    amount,
    orderId,
    intentUrl: upiString,
  };
}
