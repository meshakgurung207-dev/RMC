import React, { useMemo, useState } from 'react';
import {
  Ban,
  Banknote,
  Calculator,
  Download,
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  PaymentMethod,
  ReceiptPayload,
  RepairTicket,
  Sale,
  SaleItem,
} from '../types';
import { downloadCSV, formatNPR, formatShortDate, genId, todayISO } from '../utils/storage';
import {
  PaymentSplitMap,
  SplitPaymentInput,
  createEmptySplits,
  formatSplitSummary,
  getActiveSplits,
  getQuickCashOptions,
  resolvePaymentWithCashChange,
  sumSplits,
} from './SplitPaymentInput';
import { EditSaleModal } from './EditSaleModal';

interface PosViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  cart: SaleItem[];
  setCart: React.Dispatch<React.SetStateAction<SaleItem[]>>;
  onCompleteSale: (sale: Sale) => void;
  onCollectDue: (saleId: string, splits: { method: PaymentMethod; amount: number }[]) => void;
  onVoidSale: (saleId: string, reason: string) => void;
  onDeleteSale: (
    saleId: string,
    options: { restoreStock: boolean; removeCashbook: boolean }
  ) => void;
  onEditSale: (updated: Sale) => void;
  onPrintReceipt: (receipt: ReceiptPayload) => void;
  onRecordExport: (detail: string) => void;
  pendingRepairForPos?: RepairTicket | null;
  onClearPendingRepair?: () => void;
}

export const PosView: React.FC<PosViewProps> = ({
  data,
  ownerUnlocked,
  cart,
  setCart,
  onCompleteSale,
  onCollectDue,
  onVoidSale,
  onDeleteSale,
  onEditSale,
  onPrintReceipt,
  onRecordExport,
  pendingRepairForPos,
  onClearPendingRepair,
}) => {
  const [subTab, setSubTab] = useState<'checkout' | 'history'>('checkout');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'retail' | 'repairs'>('all');

  // Checkout customer & payment state (cart is lifted to App.tsx)
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [description, setDescription] = useState('');
  const [customAmount, setCustomAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [selectedMethods, setSelectedMethods] = useState<PaymentMethod[]>(['Cash']);
  const [splitAmounts, setSplitAmounts] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [checkoutError, setCheckoutError] = useState('');
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);

  // History state
  const [historySearch, setHistorySearch] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [showChangeCalc, setShowChangeCalc] = useState(false);
  const [calcBillInput, setCalcBillInput] = useState('');
  const [calcGivenInput, setCalcGivenInput] = useState('');

  // Collect due modal
  const [collectSale, setCollectSale] = useState<Sale | null>(null);
  const [collectMethods, setCollectMethods] = useState<PaymentMethod[]>(['Cash']);
  const [collectSplits, setCollectSplits] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [collectError, setCollectError] = useState('');

  // Owner Edit sale modal
  const [editSaleTarget, setEditSaleTarget] = useState<Sale | null>(null);

  // Owner Void & Delete modals
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null);
  const [deleteRestoreStock, setDeleteRestoreStock] = useState(true);
  const [deleteRemoveCashbook, setDeleteRemoveCashbook] = useState(true);

  const readyRepairs = useMemo(
    () =>
      data.repairs.filter(
        (r) => !r.posSaleId && (r.status === 'Ready for Pickup' || r.status === 'Delivered')
      ),
    [data.repairs]
  );

  const addRepairToCart = React.useCallback((r: RepairTicket) => {
    const partsTotal = r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
    const partsCost = r.partsUsed.reduce((s, p) => s + p.qty * p.unitCost, 0);
    const total = partsTotal + r.laborCharge;
    const netPrice = Math.max(0, total - r.deposit);

    setCart((prev) => {
      if (prev.some((i) => i.kind === 'repair' && i.refId === r.id)) return prev;
      return [
        ...prev,
        {
          kind: 'repair',
          refId: r.id,
          name: `Repair ${r.ticketNo} · ${r.deviceModel}${r.deposit > 0 ? ` (less ${formatNPR(r.deposit)} dep.)` : ''}`,
          qty: 1,
          unitPrice: netPrice,
          unitCost: partsCost,
        },
      ];
    });
    setCustomerName(r.customerName);
    setCustomerPhone(r.customerPhone);
    setSubTab('checkout');
  }, []);

  React.useEffect(() => {
    if (pendingRepairForPos) {
      addRepairToCart(pendingRepairForPos);
      onClearPendingRepair?.();
    }
  }, [pendingRepairForPos, addRepairToCart, onClearPendingRepair]);

  const addProductToCart = (productId: string) => {
    const prod = data.products.find((p) => p.id === productId);
    if (!prod || prod.stock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((i) => i.kind === 'product' && i.refId === prod.id);
      if (existing) {
        if (existing.qty >= prod.stock) return prev;
        return prev.map((i) =>
          i.kind === 'product' && i.refId === prod.id ? { ...i, qty: i.qty + 1 } : i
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
    setCheckoutError('');
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      if (item.kind === 'repair') {
        return delta < 0 ? prev.filter((_, i) => i !== idx) : prev;
      }
      const prod = data.products.find((p) => p.id === item.refId);
      const maxStock = prod?.stock ?? 999;
      const nextQty = item.qty + delta;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      if (nextQty > maxStock) return prev;
      return prev.map((it, i) => (i === idx ? { ...it, qty: nextQty } : it));
    });
  };

  const cartSubtotal = cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const subtotal = cart.length > 0 ? cartSubtotal : Math.max(0, Number(customAmount || 0));
  const total = Math.max(0, subtotal - Number(discount || 0));
  const paymentResolution = useMemo(
    () => resolvePaymentWithCashChange(selectedMethods, splitAmounts, total),
    [selectedMethods, splitAmounts, total]
  );
  const {
    splits: checkoutSplits,
    paidAmount,
    dueAmount,
    overpaidAmount,
    cashTendered,
    changeReturned: changeToReturn,
  } = paymentResolution;

  // Live Sales standalone quick change calculator
  const calcBill = calcBillInput.trim() === '' ? 0 : Math.max(0, Number(calcBillInput) || 0);
  const calcGiven = calcGivenInput.trim() === '' ? null : Math.max(0, Number(calcGivenInput) || 0);
  const calcReturn = calcGiven !== null && calcGiven >= calcBill ? calcGiven - calcBill : 0;
  const calcShort = calcGiven !== null && calcGiven < calcBill ? calcBill - calcGiven : 0;
  const calcQuickOptions = useMemo(() => getQuickCashOptions(calcBill), [calcBill]);

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (overpaidAmount > 0) {
      setCheckoutError(`Split payments exceed grand total by ${formatNPR(overpaidAmount)}.`);
      return;
    }
    if (dueAmount > 0 && (!customerName.trim() || customerName.trim().toLowerCase() === 'walk-in customer')) {
      setCheckoutError('Please enter the customer name for Udhar / Credit Due tracking.');
      return;
    }

    const nextInv =
      data.sales.reduce((max, s) => {
        const m = parseInt(s.invoiceNo.replace(/\D/g, ''), 10);
        return Number.isFinite(m) && m > max ? m : max;
      }, 2080) + 1;

    const today = todayISO();
    const payments = checkoutSplits.map((sp) => ({
      id: genId('pay'),
      amount: sp.amount,
      method: sp.method,
      date: today,
    }));
    const primaryMethod: PaymentMethod = payments[0]?.method ?? selectedMethods[0] ?? 'Cash';
    const trimmedDescription = description.trim();

    const sale: Sale = {
      id: genId('sale'),
      invoiceNo: `INV-${nextInv}`,
      date: today,
      createdAt: new Date().toISOString(),
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      description: trimmedDescription || undefined,
      items: [...cart],
      discount: Number(discount || 0),
      subtotal,
      total,
      paidAmount,
      dueAmount,
      paymentMethod: primaryMethod,
      payments,
      ...(cashTendered !== undefined ? { cashTendered, changeReturned: changeToReturn } : {}),
      voided: false,
    };

    onCompleteSale(sale);
    setLastCompletedSale(sale);
    setCart([]);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    setDescription('');
    setCustomAmount(0);
    setDiscount(0);
    setSelectedMethods(['Cash']);
    setSplitAmounts(createEmptySplits());
    setCheckoutError('');
  };

  const canPrintDraft = cart.length > 0 || description.trim().length > 0 || customAmount > 0;

  const handlePrintDraftReceipt = () => {
    const today = todayISO();
    const payments = checkoutSplits.map((sp) => ({
      method: sp.method,
      amount: sp.amount,
      date: today,
    }));
    const primaryMethod: PaymentMethod = payments[0]?.method ?? selectedMethods[0] ?? 'Cash';
    onPrintReceipt({
      title: 'SALES RECEIPT (PREVIEW)',
      refNo: 'DRAFT',
      date: today,
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      description: description.trim() || undefined,
      items: cart.map((i) => ({ name: i.name, qty: i.qty, price: i.unitPrice })),
      discount: Number(discount || 0),
      total,
      paid: paidAmount,
      due: dueAmount,
      paymentMethod: formatSplitSummary(
        payments.map((p, idx) => ({ id: `d_${idx}`, ...p })),
        primaryMethod
      ),
      payments,
      ...(cashTendered !== undefined ? { cashTendered, changeReturned: changeToReturn } : {}),
    });
  };

  const filteredCatalogProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return data.products
      .filter((p) => (catalogFilter === 'retail' ? p.type === 'Retail Product' : true))
      .filter((p) => {
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'Retail Product' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [data.products, catalogSearch, catalogFilter]);

  const filteredSales = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...data.sales]
      .filter((s) => (dueOnly ? !s.voided && s.dueAmount > 0 : true))
      .filter((s) => {
        if (!q) return true;
        return (
          s.invoiceNo.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.customerPhone.toLowerCase().includes(q) ||
          (s.description && s.description.toLowerCase().includes(q)) ||
          s.paymentMethod.toLowerCase().includes(q) ||
          s.payments.some((p) => p.method.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.sales, historySearch, dueOnly]);

  const totalOutstandingDue = useMemo(
    () => data.sales.filter((s) => !s.voided).reduce((s, x) => s + x.dueAmount, 0),
    [data.sales]
  );

  const handleExportCSV = () => {
    const headers = ['Invoice', 'Date', 'Customer', 'Phone', 'Description', 'Payment Method', 'Total (NPR)', 'Paid (NPR)', 'Due (NPR)', 'Cash Given (NPR)', 'Change Returned (NPR)', 'Status', 'Items'];
    const rows = filteredSales.map((s) => [
      s.invoiceNo,
      s.date,
      s.customerName,
      s.customerPhone,
      s.description || '',
      formatSplitSummary(s.payments, s.paymentMethod),
      s.total,
      s.paidAmount,
      s.dueAmount,
      s.cashTendered ?? '',
      s.changeReturned ?? '',
      s.voided ? 'Voided' : s.dueAmount > 0 ? 'Udhar / Partial' : 'Paid',
      s.items.map((i) => `${i.name} x${i.qty}`).join('; '),
    ]);
    downloadCSV(`electrofix_sales_${todayISO()}.csv`, headers, rows);
    onRecordExport(`Live Sales CSV exported (${filteredSales.length} records)`);
  };

  const openReceiptForSale = (s: Sale) => {
    onPrintReceipt({
      title: s.voided ? 'VOIDED INVOICE' : 'SALES INVOICE',
      refNo: s.invoiceNo,
      date: s.date,
      customerName: s.customerName,
      customerPhone: s.customerPhone,
      description: s.description,
      items: s.items.map((i) => ({ name: i.name, qty: i.qty, price: i.unitPrice })),
      discount: s.discount,
      total: s.total,
      paid: s.paidAmount,
      due: s.dueAmount,
      paymentMethod: formatSplitSummary(s.payments, s.paymentMethod),
      payments: s.payments.map((p) => ({ method: p.method, amount: p.amount, date: p.date })),
      cashTendered: s.cashTendered,
      changeReturned: s.changeReturned,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">POS & Live Sales</h1>
          <p className="text-sm text-slate-500 mt-1">
            Cash, eSewa, Khalti & Bank/Card · Udhar due balance:{' '}
            <span className="font-mono font-semibold text-amber-700 tabular-nums">
              {formatNPR(totalOutstandingDue)}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('checkout')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'checkout' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Checkout Terminal
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live Sales ({data.sales.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {subTab === 'checkout' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Product & Repair Pickup Catalog */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search retail items or SKU..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {([
                  ['all', 'All'],
                  ['retail', 'Retail'],
                  ['repairs', `Pickups (${readyRepairs.length})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCatalogFilter(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      catalogFilter === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Ready Repair Pickups */}
            {catalogFilter !== 'retail' && readyRepairs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 text-xs font-semibold text-emerald-900">
                  Repair Pickups Ready to Invoice
                </div>
                <div className="divide-y divide-slate-100">
                  {readyRepairs.map((r) => {
                    const totalJob =
                      r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0) + r.laborCharge;
                    const balance = Math.max(0, totalJob - r.deposit);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => addRepairToCart(r)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div>
                          <div className="text-sm font-medium text-slate-900">
                            {r.ticketNo} · {r.deviceModel}
                          </div>
                          <div className="text-xs text-slate-500">
                            {r.customerName} · {r.status}
                            {r.deposit > 0 && ` · Deposit paid ${formatNPR(r.deposit)}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                            {formatNPR(balance)}
                          </div>
                          <div className="text-[11px] text-slate-500">Add to bill</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Retail & Parts Grid */}
            {catalogFilter !== 'repairs' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredCatalogProducts.map((p) => {
                  const outOfStock = p.stock <= 0;
                  const inCart =
                    cart.find((i) => i.kind === 'product' && i.refId === p.id)?.qty ?? 0;
                  const remaining = Math.max(0, p.stock - inCart);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={outOfStock || remaining <= 0}
                      onClick={() => addProductToCart(p.id)}
                      className={`flex flex-col justify-between p-4 text-left bg-white border rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                        inCart > 0
                          ? 'border-emerald-400 hover:border-emerald-500'
                          : 'border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                          {p.image ? (
                            <img
                              src={p.image}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 leading-snug">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            <span className="font-mono">{p.sku}</span>
                            <span className="mx-1.5">·</span>
                            <span>{p.type}</span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 w-full">
                        <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatNPR(p.sellPrice)}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums text-right ${
                            outOfStock
                              ? 'text-red-600'
                              : inCart > 0
                                ? 'text-emerald-700 font-medium'
                                : 'text-slate-500'
                          }`}
                        >
                          {outOfStock
                            ? 'Out of stock'
                            : inCart > 0
                              ? `${inCart} in cart · ${remaining} left`
                              : `${p.stock} in stock`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Cart & Payment Terminal */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-6"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Current Bill</h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setSplitAmounts(createEmptySplits());
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Clear cart
                </button>
              )}
            </div>

            <div className="p-5 space-y-4">
              {/* Optional Print Receipt banner after sale completion */}
              {lastCompletedSale && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-emerald-900">
                      <div className="font-semibold">
                        Sale Completed · <span className="font-mono">{lastCompletedSale.invoiceNo}</span>
                      </div>
                      <div className="mt-0.5 text-emerald-800">
                        {lastCompletedSale.customerName} ·{' '}
                        <span className="font-mono font-semibold">{formatNPR(lastCompletedSale.total)}</span>
                        {lastCompletedSale.dueAmount > 0 && (
                          <span className="ml-1.5 font-mono text-amber-800 font-medium">
                            (Due {formatNPR(lastCompletedSale.dueAmount)})
                          </span>
                        )}
                      </div>
                      {lastCompletedSale.description && (
                        <div className="mt-0.5 text-emerald-800/90 truncate">
                          {lastCompletedSale.description}
                        </div>
                      )}
                      {lastCompletedSale.cashTendered !== undefined && (
                        <div className="mt-1.5 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1 bg-white/80 border border-emerald-200 rounded-md font-mono text-xs">
                          <span className="text-slate-600">
                            Given {formatNPR(lastCompletedSale.cashTendered)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-emerald-800">
                            Return {formatNPR(lastCompletedSale.changeReturned ?? 0)}
                          </span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLastCompletedSale(null)}
                      aria-label="Dismiss completed sale notice"
                      className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openReceiptForSale(lastCompletedSale)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-100/60 rounded-md"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Receipt (Optional)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastCompletedSale(null)}
                      className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* Customer inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Customer</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Cart Items */}
              <div className="border-y border-slate-200 py-3 min-h-[120px] max-h-[260px] overflow-y-auto space-y-2.5">
                {cart.length === 0 ? (
                  <div className="h-[96px] flex items-center justify-center text-center text-xs text-slate-400 px-3">
                    Optional: click any item or ready repair to add, or enter a description and amount below
                  </div>
                ) : (
                  cart.map((item, idx) => (
                    <div key={`${item.kind}-${item.refId}`} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900 truncate">{item.name}</div>
                        <div className="text-xs font-mono text-slate-500 tabular-nums">
                          {formatNPR(item.unitPrice)} each
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, -1)}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs tabular-nums font-medium">
                          {item.qty}
                        </span>
                        {item.kind === 'product' && (
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, 1)}
                            className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="w-20 text-right font-mono font-semibold tabular-nums shrink-0">
                        {formatNPR(item.qty * item.unitPrice)}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Description / Note & Optional Custom Amount when cart is empty */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Description / Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Quick screen cleaning, charging port check, custom sale note..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {cart.length === 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Amount (Rs.)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customAmount || ''}
                      onChange={(e) => setCustomAmount(Math.max(0, Number(e.target.value)))}
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
              </div>

              {/* Discount */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Discount (Rs.)</label>
                <input
                  type="number"
                  min={0}
                  max={subtotal}
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              {/* Unified Payment Method, Amount & Cash Given / Change Input */}
              <SplitPaymentInput
                selectedMethods={selectedMethods}
                onChangeSelected={setSelectedMethods}
                amounts={splitAmounts}
                onChangeAmounts={setSplitAmounts}
                targetTotal={total}
                label="Payment Method & Cash Given"
                enableCashChange
              />

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatNPR(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatNPR(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-900 text-base pt-1.5 border-t border-slate-200">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">{formatNPR(total)}</span>
                </div>
                <div className="flex justify-between text-xs pt-0.5">
                  <span className="text-slate-600">Paid Now</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatNPR(paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Udhar / Credit Due</span>
                  <span className={`font-mono font-semibold tabular-nums ${dueAmount > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                    {formatNPR(dueAmount)}
                  </span>
                </div>
                {cashTendered !== undefined && changeToReturn > 0 && (
                  <>
                    <div className="flex justify-between text-xs pt-1 border-t border-dashed border-slate-300">
                      <span className="text-slate-600">Total Given</span>
                      <span className="font-mono text-slate-800 tabular-nums">
                        {formatNPR(cashTendered)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-emerald-800">
                      <span>Return to Customer</span>
                      <span className="font-mono tabular-nums">{formatNPR(changeToReturn)}</span>
                    </div>
                  </>
                )}
                {overpaidAmount > 0 && (
                  <div className="flex justify-between text-xs text-red-600 font-medium">
                    <span>Overpaid</span>
                    <span className="font-mono tabular-nums">+{formatNPR(overpaidAmount)}</span>
                  </div>
                )}
              </div>

              {checkoutError && (
                <p className="text-xs text-red-600 font-medium">{checkoutError}</p>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {dueAmount > 0
                    ? `Complete Sale (Udhar ${formatNPR(dueAmount)})`
                    : 'Complete Sale'}
                </button>
                <button
                  type="button"
                  disabled={!canPrintDraft}
                  onClick={handlePrintDraftReceipt}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Receipt
                </button>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                Printing a receipt is optional — you can print now or anytime from Live Sales.
              </p>
            </div>
          </form>
        </div>
      ) : (
        /* Live Sales History Table */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDueOnly(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  !dueOnly ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All Sales
              </button>
              <button
                type="button"
                onClick={() => setDueOnly(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  dueOnly ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Udhar / Due Only ({data.sales.filter((s) => !s.voided && s.dueAmount > 0).length})
              </button>
              <button
                type="button"
                onClick={() => setShowChangeCalc((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  showChangeCalc
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                Change Calculator
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search invoice, customer, description..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {showChangeCalc && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-emerald-900 mb-1">
                    Bill Total (Rs.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={calcBillInput}
                    onChange={(e) => setCalcBillInput(e.target.value)}
                    placeholder="e.g. 670"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-emerald-900 mb-1">
                    Cash Given (Rs.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={calcGivenInput}
                    onChange={(e) => setCalcGivenInput(e.target.value)}
                    placeholder="e.g. 1000"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-6">
                  {calcBill > 0 && calcGiven !== null ? (
                    calcShort > 0 ? (
                      <div className="flex items-center justify-between px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg">
                        <span className="text-xs font-semibold text-amber-900">Short by</span>
                        <span className="font-mono text-base font-bold text-amber-800 tabular-nums">
                          {formatNPR(calcShort)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between px-4 py-2 bg-emerald-700 text-white rounded-lg">
                        <span className="text-xs font-semibold">
                          {calcReturn === 0 ? 'Exact Cash — No Change' : 'Return to Customer'}
                        </span>
                        <span className="font-mono text-lg font-bold tabular-nums">
                          {formatNPR(calcReturn)}
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="text-xs text-emerald-800/80 py-2.5">
                      Enter bill total and cash given to quickly calculate change to return.
                    </div>
                  )}
                </div>
              </div>
              {calcQuickOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  <span className="text-[11px] font-medium text-emerald-800 mr-1">Quick cash:</span>
                  <button
                    type="button"
                    onClick={() => setCalcGivenInput(String(calcBill))}
                    className="px-2.5 py-1 text-[11px] font-mono font-semibold bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-100 rounded"
                  >
                    Exact ({calcBill})
                  </button>
                  {calcQuickOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCalcGivenInput(String(amt))}
                      className="px-2.5 py-1 text-[11px] font-mono font-medium bg-white text-slate-700 border border-slate-200 hover:border-emerald-400 rounded"
                    >
                      Rs. {amt.toLocaleString('en-NP')}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCalcBillInput('');
                      setCalcGivenInput('');
                    }}
                    className="ml-auto text-[11px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredSales.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No sales records match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                      <th className="px-5 py-3 font-medium">Invoice / Date</th>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Description</th>
                      <th className="px-4 py-3 font-medium">Method</th>
                      <th className="px-4 py-3 font-medium text-right">Total</th>
                      <th className="px-4 py-3 font-medium text-right">Paid / Due</th>
                      <th className="px-5 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSales.map((s) => (
                      <tr key={s.id} className={s.voided ? 'bg-slate-50 opacity-65' : 'hover:bg-slate-50/70'}>
                        <td className="px-5 py-3">
                          <div className={`font-mono font-semibold ${s.voided ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                            {s.invoiceNo}
                          </div>
                          <div className="text-xs text-slate-500">
                            {formatShortDate(s.date)}
                            {s.voided && <span className="ml-1.5 text-red-600 font-semibold">· Voided</span>}
                            {s.editedAt && !s.voided && <span className="ml-1.5 text-slate-400">· Edited</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-800">{s.customerName}</div>
                          <div className="text-xs text-slate-500 font-mono">{s.customerPhone || '—'}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[240px]">
                          {s.description ? (
                            <div className="line-clamp-2" title={s.description}>
                              {s.description}
                            </div>
                          ) : s.items.length > 0 ? (
                            <div className="line-clamp-2 text-slate-400">
                              {s.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700 text-xs">
                          {s.payments.length > 1 ? (
                            <div className="space-y-0.5">
                              {(() => {
                                const byMethod = new Map<string, number>();
                                for (const p of s.payments) {
                                  byMethod.set(p.method, (byMethod.get(p.method) || 0) + p.amount);
                                }
                                return Array.from(byMethod.entries()).map(([m, amt]) => (
                                  <div key={m} className="whitespace-nowrap">
                                    <span className="font-medium text-slate-800">{m}</span>{' '}
                                    <span className="font-mono tabular-nums text-slate-500">{formatNPR(amt)}</span>
                                  </div>
                                ));
                              })()}
                            </div>
                          ) : (
                            <span className="font-medium whitespace-nowrap">
                              {s.payments[0]?.method || s.paymentMethod}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatNPR(s.total)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-mono text-xs text-emerald-700 tabular-nums">
                            Paid {formatNPR(s.paidAmount)}
                          </div>
                          {!s.voided && s.dueAmount > 0 && (
                            <div className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                              Due {formatNPR(s.dueAmount)}
                            </div>
                          )}
                          {s.cashTendered !== undefined && s.cashTendered > 0 && (
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                              Given {formatNPR(s.cashTendered)} ·{' '}
                              <span className={s.changeReturned && s.changeReturned > 0 ? 'text-emerald-700 font-medium' : ''}>
                                {s.changeReturned && s.changeReturned > 0
                                  ? `Return ${formatNPR(s.changeReturned)}`
                                  : 'Exact'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!s.voided && s.dueAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCollectSale(s);
                                  setCollectMethods(['Cash']);
                                  setCollectSplits(createEmptySplits());
                                  setCollectError('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                Collect Due
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openReceiptForSale(s)}
                              title="Print Receipt"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {ownerUnlocked && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditSaleTarget(s)}
                                  title="Edit Invoice (Owner)"
                                  aria-label={`Edit invoice ${s.invoiceNo}`}
                                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                {!s.voided && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVoidTarget(s);
                                      setVoidReason('');
                                    }}
                                    title="Void Invoice (Owner)"
                                    aria-label={`Void invoice ${s.invoiceNo}`}
                                    className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-md"
                                  >
                                    <Ban className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteTarget(s);
                                    setDeleteRestoreStock(!s.voided && s.items.some((i) => i.kind === 'product'));
                                    setDeleteRemoveCashbook(true);
                                  }}
                                  title="Delete Invoice Permanently (Owner)"
                                  aria-label={`Delete invoice ${s.invoiceNo}`}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collect Due Modal (supports multi-method split) */}
      {collectSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Collect Udhar Due</h2>
              <button type="button" onClick={() => setCollectSale(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const splits = getActiveSplits(collectMethods, collectSplits, collectSale.dueAmount);
                const sum = sumSplits(splits);
                if (sum <= 0) {
                  setCollectError('Enter at least Rs. 1 to collect.');
                  return;
                }
                if (sum > collectSale.dueAmount) {
                  setCollectError(`Entered amount exceeds remaining due (${formatNPR(collectSale.dueAmount)}).`);
                  return;
                }
                onCollectDue(collectSale.id, splits);
                setCollectSale(null);
                setCollectError('');
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                Invoice <strong className="font-mono text-slate-900">{collectSale.invoiceNo}</strong> · {collectSale.customerName}
                <div className="mt-1">
                  Remaining Due: <strong className="font-mono text-amber-700">{formatNPR(collectSale.dueAmount)}</strong>
                </div>
              </div>

              <SplitPaymentInput
                selectedMethods={collectMethods}
                onChangeSelected={(m) => {
                  setCollectMethods(m);
                  if (collectError) setCollectError('');
                }}
                amounts={collectSplits}
                onChangeAmounts={(a) => {
                  setCollectSplits(a);
                  if (collectError) setCollectError('');
                }}
                targetTotal={collectSale.dueAmount}
                label="Payment Method & Amount Collecting"
              />

              {collectError && <p className="text-xs text-red-600 font-medium">{collectError}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCollectSale(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Edit Sale Modal */}
      {ownerUnlocked && (
        <EditSaleModal
          sale={editSaleTarget}
          data={data}
          onClose={() => setEditSaleTarget(null)}
          onSave={onEditSale}
        />
      )}

      {/* Owner Void Sale Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-red-700">Void {voidTarget.invoiceNo}</h2>
              <button type="button" onClick={() => setVoidTarget(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onVoidSale(voidTarget.id, voidReason.trim() || 'Voided by Owner');
                setVoidTarget(null);
              }}
              className="p-6 space-y-4"
            >
              <p className="text-xs text-slate-600 leading-relaxed">
                Voiding marks this invoice cancelled, restores retail product quantities back to stock, and adds a reversal note in the Cashbook and Audit Trail.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Void</label>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="e.g., Customer returned item"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setVoidTarget(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  Confirm Void
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Permanent Delete Invoice Modal */}
      {ownerUnlocked && deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-red-700">
                Delete Invoice {deleteTarget.invoiceNo}
              </h2>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onDeleteSale(deleteTarget.id, {
                  restoreStock: deleteRestoreStock,
                  removeCashbook: deleteRemoveCashbook,
                });
                setDeleteTarget(null);
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div>
                  Customer: <strong className="text-slate-900">{deleteTarget.customerName}</strong>
                </div>
                <div>
                  Date: <span className="font-mono">{formatShortDate(deleteTarget.date)}</span> · Total:{' '}
                  <strong className="font-mono text-slate-900">{formatNPR(deleteTarget.total)}</strong>
                </div>
                {deleteTarget.description && (
                  <div className="text-slate-500">Note: {deleteTarget.description}</div>
                )}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                This permanently removes <strong className="font-mono">{deleteTarget.invoiceNo}</strong> from Live Sales. Linked repair tickets (if any) will return to <strong>Ready for Pickup</strong>.
              </p>

              <div className="space-y-2.5 text-xs text-slate-700">
                {!deleteTarget.voided && deleteTarget.items.some((i) => i.kind === 'product') && (
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteRestoreStock}
                      onChange={(e) => setDeleteRestoreStock(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>Restore sold product quantities back to inventory stock</span>
                  </label>
                )}
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteRemoveCashbook}
                    onChange={(e) => setDeleteRemoveCashbook(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Remove linked Cashbook entries for this invoice</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  Delete Permanently
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
