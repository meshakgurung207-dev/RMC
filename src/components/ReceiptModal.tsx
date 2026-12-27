import React, { useState } from 'react';
import { FileDown, Printer, X } from 'lucide-react';
import { ReceiptPayload, ShopSettings } from '../types';
import { formatNPR, formatShortDate } from '../utils/storage';
import { ReceiptPaperSize, downloadReceiptPdf } from '../utils/receiptPdf';

type PaperSize = ReceiptPaperSize;

interface ReceiptModalProps {
  receipt: ReceiptPayload | null;
  settings: ShopSettings;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ receipt, settings, onClose }) => {
  const [paper, setPaper] = useState<PaperSize>('80mm');
  const [savingPdf, setSavingPdf] = useState(false);

  if (!receipt) return null;

  const sizeClass =
    paper === '58mm'
      ? 'receipt-58mm max-w-[240px] text-[11px]'
      : paper === '80mm'
      ? 'receipt-80mm max-w-[320px] text-xs'
      : 'receipt-a4 max-w-[680px] text-sm';

  const handlePrint = () => {
    window.print();
  };

  const handleSavePdf = () => {
    setSavingPdf(true);
    try {
      downloadReceiptPdf(receipt, settings, paper);
    } finally {
      window.setTimeout(() => setSavingPdf(false), 300);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Print Receipt & Invoice</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {receipt.refNo} · Print or save PDF as thermal roll or A4 invoice
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['58mm', '80mm', 'a4'] as PaperSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaper(sz)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    paper === sz
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sz === 'a4' ? 'A4 Invoice' : `${sz} Thermal`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleSavePdf}
              disabled={savingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              {savingPdf ? 'Saving...' : 'Save PDF'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100 p-6 flex justify-center">
          <div
            id="printable-receipt"
            className={`w-full bg-white text-slate-900 border border-slate-300 shadow-sm ${sizeClass} ${
              paper === 'a4' ? 'p-10 font-sans' : 'p-4 font-mono'
            }`}
          >
            {/* Header */}
            <div className={`${paper === 'a4' ? 'flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-6' : 'text-center border-b border-dashed border-slate-400 pb-3 mb-3'}`}>
              <div>
                <div className={`font-bold tracking-tight ${paper === 'a4' ? 'text-xl font-display' : 'text-sm'}`}>
                  {settings.shopName}
                </div>
                <div className="text-slate-600 mt-0.5">{settings.address}</div>
                <div className="text-slate-600">Tel: {settings.phone}</div>
              </div>
              <div className={paper === 'a4' ? 'text-right' : 'mt-2 pt-2 border-t border-dashed border-slate-300'}>
                <div className="font-bold uppercase tracking-wide">{receipt.title}</div>
                <div className="tabular-nums">Ref: {receipt.refNo}</div>
                <div>Date: {formatShortDate(receipt.date)}</div>
              </div>
            </div>

            {/* Customer Info */}
            <div className={`${paper === 'a4' ? 'grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded border border-slate-200 mb-6' : 'border-b border-dashed border-slate-400 pb-2.5 mb-3 space-y-0.5'}`}>
              <div>
                <span className="text-slate-500">Customer: </span>
                <span className="font-semibold">{receipt.customerName || 'Walk-in Customer'}</span>
              </div>
              {receipt.customerPhone && (
                <div>
                  <span className="text-slate-500">Phone: </span>
                  <span className="tabular-nums">{receipt.customerPhone}</span>
                </div>
              )}
              {receipt.deviceLine && (
                <div>
                  <span className="text-slate-500">Device: </span>
                  <span className="font-medium">{receipt.deviceLine}</span>
                </div>
              )}
              {receipt.imeiLine && (
                <div>
                  <span className="text-slate-500">IMEI / SN: </span>
                  <span className="tabular-nums">{receipt.imeiLine}</span>
                </div>
              )}
              {receipt.issueLine && (
                <div className={paper === 'a4' ? 'col-span-2' : ''}>
                  <span className="text-slate-500">Issue: </span>
                  <span>{receipt.issueLine}</span>
                </div>
              )}
              {receipt.description && (
                <div className={paper === 'a4' ? 'col-span-2' : ''}>
                  <span className="text-slate-500">Note: </span>
                  <span>{receipt.description}</span>
                </div>
              )}
            </div>

            {/* Line Items */}
            <table className={`w-full border-collapse ${paper === 'a4' ? 'mb-6' : 'mb-3'}`}>
              <thead>
                <tr className={paper === 'a4' ? 'border-b border-slate-300 text-left text-xs text-slate-600' : 'border-b border-dashed border-slate-400 text-left'}>
                  <th className="py-1.5 font-semibold">Item / Description</th>
                  <th className="py-1.5 text-right font-semibold w-10">Qty</th>
                  <th className="py-1.5 text-right font-semibold w-24">Amount</th>
                </tr>
              </thead>
              <tbody>
                {receipt.items.map((item, idx) => (
                  <tr
                    key={idx}
                    className={paper === 'a4' ? 'border-b border-slate-100' : 'border-b border-dotted border-slate-300'}
                  >
                    <td className="py-1.5 pr-2">{item.name}</td>
                    <td className="py-1.5 text-right tabular-nums">{item.qty}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatNPR(item.qty * item.price)}</td>
                  </tr>
                ))}
                {Boolean(receipt.laborCharge && receipt.laborCharge > 0) && (
                  <tr className={paper === 'a4' ? 'border-b border-slate-100' : 'border-b border-dotted border-slate-300'}>
                    <td className="py-1.5 pr-2">Labor & Service Charge</td>
                    <td className="py-1.5 text-right tabular-nums">1</td>
                    <td className="py-1.5 text-right tabular-nums">{formatNPR(receipt.laborCharge || 0)}</td>
                  </tr>
                )}
                {receipt.items.length === 0 && !(receipt.laborCharge && receipt.laborCharge > 0) && (
                  <tr className={paper === 'a4' ? 'border-b border-slate-100' : 'border-b border-dotted border-slate-300'}>
                    <td className="py-1.5 pr-2">{receipt.description || 'General Sale / Service'}</td>
                    <td className="py-1.5 text-right tabular-nums">1</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {formatNPR(receipt.total + (receipt.discount || 0))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Totals */}
            <div className={`${paper === 'a4' ? 'ml-auto w-72 space-y-1.5 border-t-2 border-slate-900 pt-3' : 'border-t border-dashed border-slate-400 pt-2 space-y-1'}`}>
              {Boolean(receipt.discount && receipt.discount > 0) && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Discount</span>
                  <span className="tabular-nums">-{formatNPR(receipt.discount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="tabular-nums">{formatNPR(receipt.total)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  Paid / Deposit{!receipt.payments?.length && receipt.paymentMethod ? ` (${receipt.paymentMethod})` : ''}
                </span>
                <span className="tabular-nums">{formatNPR(receipt.paid)}</span>
              </div>
              {receipt.payments && receipt.payments.length > 0 && (
                <div className="pl-3 space-y-0.5 text-[0.9em] text-slate-600">
                  {receipt.payments.map((p, i) => (
                    <div key={i} className="flex justify-between">
                      <span>{p.method}</span>
                      <span className="tabular-nums">{formatNPR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatNPR(receipt.due)}</span>
              </div>
              {receipt.cashTendered !== undefined && receipt.cashTendered > 0 && (
                <>
                  <div className="flex justify-between text-slate-600 pt-1 border-t border-dashed border-slate-300">
                    <span>Amount Given</span>
                    <span className="tabular-nums">{formatNPR(receipt.cashTendered)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>Change Returned</span>
                    <span className="tabular-nums">{formatNPR(receipt.changeReturned ?? 0)}</span>
                  </div>
                </>
              )}
            </div>

            <div className={`mt-5 text-center text-slate-500 ${paper === 'a4' ? 'text-xs pt-6 border-t border-slate-200 flex justify-between' : 'text-[10px]'}`}>
              <span>Thank you for choosing {settings.shopName}</span>
              {paper === 'a4' && <span>Authorized Signature: ______________________</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
