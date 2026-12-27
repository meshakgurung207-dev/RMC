import React, { useEffect, useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { AppData, PaymentMethod, Sale, SaleItem } from '../types';
import { formatNPR, genId } from '../utils/storage';
import {
  PaymentSplitMap,
  SplitPaymentInput,
  createEmptySplits,
  getActiveSplits,
  sumSplits,
} from './SplitPaymentInput';

interface EditSaleModalProps {
  sale: Sale | null;
  data: AppData;
  onClose: () => void;
  onSave: (updated: Sale) => void;
}

export const EditSaleModal: React.FC<EditSaleModalProps> = ({
  sale,
  data,
  onClose,
  onSave,
}) => {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [description, setDescription] = useState('');
  const [customAmount, setCustomAmount] = useState(0);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [addProductId, setAddProductId] = useState('');
  const [discount, setDiscount] = useState(0);
  const [selectedMethods, setSelectedMethods] = useState<PaymentMethod[]>(['Cash']);
  const [splitAmounts, setSplitAmounts] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sale) return;
    setInvoiceNo(sale.invoiceNo);
    setDate(sale.date);
    setCustomerName(sale.customerName);
    setCustomerPhone(sale.customerPhone);
    setDescription(sale.description || '');
    setCustomAmount(sale.items.length === 0 ? sale.subtotal : 0);
    setItems(sale.items.map((i) => ({ ...i })));
    setAddProductId(data.products[0]?.id ?? '');
    setDiscount(sale.discount);
    setError('');

    const sums: Record<PaymentMethod, number> = {
      Cash: 0,
      eSewa: 0,
      Khalti: 0,
      'Bank/Card': 0,
    };
    const usedMethods: PaymentMethod[] = [];
    for (const p of sale.payments) {
      if (p.amount > 0) {
        sums[p.method] += p.amount;
        if (!usedMethods.includes(p.method)) usedMethods.push(p.method);
      }
    }
    const byMethod = createEmptySplits();
    for (const m of usedMethods) {
      byMethod[m] = String(sums[m]);
    }
    if (usedMethods.length === 0) {
      usedMethods.push(sale.paymentMethod || 'Cash');
    }
    setSelectedMethods(usedMethods);
    setSplitAmounts(byMethod);
  }, [sale, data.products]);

  if (!sale) return null;

  const itemsSubtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const subtotal = items.length > 0 ? itemsSubtotal : Math.max(0, Number(customAmount || 0));
  const clampedDiscount = Math.min(subtotal, Math.max(0, Number(discount || 0)));
  const total = Math.max(0, subtotal - clampedDiscount);
  const activeSplits = getActiveSplits(selectedMethods, splitAmounts, total);
  const rawPaid = sumSplits(activeSplits);
  const paidAmount = Math.min(total, rawPaid);
  const dueAmount = Math.max(0, total - paidAmount);
  const overpaidAmount = Math.max(0, rawPaid - total);

  const handleUpdateItemQty = (idx: number, nextQty: number) => {
    if (nextQty <= 0) return;
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, qty: nextQty } : it))
    );
  };

  const handleUpdateItemPrice = (idx: number, nextPrice: number) => {
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx ? { ...it, unitPrice: Math.max(0, nextPrice) } : it
      )
    );
  };

  const handleRemoveItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddProduct = () => {
    const prod = data.products.find((p) => p.id === addProductId);
    if (!prod) return;
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.kind === 'product' && i.refId === prod.id
      );
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, qty: it.qty + 1 } : it
        );
      }
      return [
        ...prev,
        {
          kind: 'product',
          refId: prod.id,
          name: prod.name,
          qty: 1,
          unitPrice: prod.sellPrice,
          unitCost: prod.costPrice,
        },
      ];
    });
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInvoiceNo = invoiceNo.trim();
    if (!cleanInvoiceNo) {
      setError('Invoice number cannot be empty.');
      return;
    }
    if (overpaidAmount > 0) {
      setError(
        `Split payments exceed grand total by ${formatNPR(overpaidAmount)}.`
      );
      return;
    }
    const cleanName = customerName.trim() || 'Walk-in Customer';
    if (!sale.voided && dueAmount > 0 && cleanName.toLowerCase() === 'walk-in customer') {
      setError('Enter the customer name when saving an Udhar / Due balance.');
      return;
    }

    const payments = activeSplits.map((sp) => ({
      id: genId('pay'),
      amount: sp.amount,
      method: sp.method,
      date: date || sale.date,
    }));
    const primaryMethod: PaymentMethod =
      payments[0]?.method ?? selectedMethods[0] ?? sale.paymentMethod;

    onSave({
      ...sale,
      invoiceNo: cleanInvoiceNo,
      date: date || sale.date,
      customerName: cleanName,
      customerPhone: customerPhone.trim(),
      description: description.trim() || undefined,
      items: items.map((i) => ({ ...i })),
      discount: clampedDiscount,
      subtotal,
      total,
      paidAmount,
      dueAmount: sale.voided ? 0 : dueAmount,
      paymentMethod: primaryMethod,
      payments,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Edit Sale · <span className="font-mono">{sale.invoiceNo}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {sale.voided
                ? 'Editing a voided invoice updates invoice details without changing stock or Cashbook'
                : 'Updates invoice, adjusts stock difference & syncs Cashbook entries'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Invoice No, Date & Customer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Invoice No.
              </label>
              <input
                type="text"
                required
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sale Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Description / Note */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description / Note (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note or service description for this sale..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none"
            />
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Invoice Items ({items.length})
              </label>
              {data.products.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={addProductId}
                    onChange={(e) => setAddProductId(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white max-w-[200px]"
                  >
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatNPR(p.sellPrice)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddProduct}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
                  </button>
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
              {items.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  No line items on this invoice (optional). You can add items above or enter a custom amount below.
                </div>
              ) : (
                items.map((item, idx) => (
                  <div
                    key={`${item.kind}-${item.refId}-${idx}`}
                    className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 bg-white"
                  >
                    <div className="flex-1 min-w-[160px]">
                      <div className="text-sm font-medium text-slate-900">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.kind === 'repair' ? 'Repair Ticket' : 'Product'}
                      </div>
                    </div>

                    {item.kind === 'product' ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateItemQty(idx, item.qty - 1)}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={item.qty}
                          onChange={(e) =>
                            handleUpdateItemQty(
                              idx,
                              Math.max(1, Number(e.target.value))
                            )
                          }
                          className="w-12 text-center font-mono text-xs py-1 border border-slate-200 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateItemQty(idx, item.qty + 1)}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-mono text-slate-500 px-2">
                        ×1
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Rs.</span>
                      <input
                        type="number"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) =>
                          handleUpdateItemPrice(idx, Number(e.target.value))
                        }
                        className="w-24 text-right font-mono text-xs px-2 py-1 border border-slate-300 rounded"
                      />
                    </div>

                    <div className="w-20 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {formatNPR(item.qty * item.unitPrice)}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      title="Remove item"
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Custom Amount (when no items) & Discount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            {items.length === 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Amount (Rs.)
                </label>
                <input
                  type="number"
                  min={0}
                  value={customAmount || ''}
                  onChange={(e) => setCustomAmount(Math.max(0, Number(e.target.value)))}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Discount (Rs.)
              </label>
              <input
                type="number"
                min={0}
                max={subtotal}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Split Payments */}
          <SplitPaymentInput
            selectedMethods={selectedMethods}
            onChangeSelected={(m) => {
              setSelectedMethods(m);
              if (error) setError('');
            }}
            amounts={splitAmounts}
            onChangeAmounts={(a) => {
              setSplitAmounts(a);
              if (error) setError('');
            }}
            targetTotal={total}
            label="Payment Method & Amount (Multi-Method Supported)"
          />

          {/* Totals Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">
                {formatNPR(subtotal)}
              </span>
            </div>
            {clampedDiscount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono tabular-nums">
                  −{formatNPR(clampedDiscount)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums">{formatNPR(total)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-600">Paid</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                {formatNPR(paidAmount)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-600">Udhar / Credit Due</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  dueAmount > 0 ? 'text-amber-700' : 'text-slate-600'
                }`}
              >
                {formatNPR(dueAmount)}
              </span>
            </div>
            {overpaidAmount > 0 && (
              <div className="flex justify-between text-xs text-red-600 font-medium">
                <span>Overpaid</span>
                <span className="font-mono tabular-nums">
                  +{formatNPR(overpaidAmount)}
                </span>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
