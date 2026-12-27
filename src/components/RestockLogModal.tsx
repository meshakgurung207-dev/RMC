import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  AppData,
  PaymentMethod,
  Product,
  RestockLog,
  Supplier,
  SupplierPaymentMethod,
} from '../types';
import { formatNPR, genId, getRestockPaid, todayISO } from '../utils/storage';

export interface RestockBatchItemInput {
  productId: string;
  productName: string;
  quantityAdded: number;
  unitCost: number;
  addToInventory: boolean;
}

interface RestockLogModalProps {
  open: boolean;
  data: AppData;
  editingLog: RestockLog | null;
  defaultProduct?: Product | null;
  defaultSupplier?: string;
  onClose: () => void;
  onAdd: (
    itemsOrLog: RestockBatchItemInput[] | RestockLog,
    batchOrMethod:
      | SupplierPaymentMethod
      | {
          supplier: string;
          arrivalDate: string;
          notes: string;
          logExpense: boolean;
          paymentMethod: SupplierPaymentMethod;
          paidNow: number;
          paidNowMethod: PaymentMethod;
        },
    addToInventory?: boolean
  ) => void;
  onEdit: (
    log: RestockLog,
    paymentMethod: SupplierPaymentMethod,
    addToInventory?: boolean
  ) => void;
  onAddSupplier?: (supplier: Supplier) => void;
}

export const RestockLogModal: React.FC<RestockLogModalProps> = ({
  open,
  data,
  editingLog,
  defaultProduct,
  defaultSupplier,
  onClose,
  onAdd,
  onEdit,
  onAddSupplier,
}) => {
  const [rows, setRows] = useState<
    {
      id: string;
      productText: string;
      linkedProductId: string;
      addToInventory: boolean;
      qty: number;
      unitCost: number;
    }[]
  >([]);

  const [supplier, setSupplier] = useState('');
  const [arrivalDate, setArrivalDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [logExpense, setLogExpense] = useState(true);
  const [method, setMethod] = useState<SupplierPaymentMethod>('Cash');
  const [paidNow, setPaidNow] = useState(0);
  const [paidNowMethod, setPaidNowMethod] = useState<PaymentMethod>('Cash');

  // Inline quick add supplier fields
  const [showQuickSupplier, setShowQuickSupplier] = useState(false);
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [newSupAddress, setNewSupAddress] = useState('');

  useEffect(() => {
    if (!open) return;
    setShowQuickSupplier(false);
    setNewSupName('');
    setNewSupPhone('');
    setNewSupAddress('');

    if (editingLog) {
      const linkedEntry = data.cashbook.find(
        (c) => c.refType === 'restock' && c.refId === editingLog.id
      );
      const resolvedMethod: SupplierPaymentMethod =
        editingLog.paymentMethod ?? linkedEntry?.method ?? 'Cash';

      setRows([
        {
          id: 'edit_row',
          productText: editingLog.productName,
          linkedProductId: editingLog.productId || '',
          addToInventory: false,
          qty: editingLog.quantityAdded,
          unitCost: editingLog.unitCost,
        },
      ]);
      setSupplier(editingLog.supplier);
      setArrivalDate(editingLog.arrivalDate || todayISO());
      setNotes(editingLog.notes || '');
      setMethod(resolvedMethod);

      if (resolvedMethod === 'Due') {
        const existingPaid = getRestockPaid(editingLog);
        setPaidNow(existingPaid);
        setPaidNowMethod(editingLog.paidNowMethod ?? linkedEntry?.method ?? 'Cash');
        setLogExpense(existingPaid > 0 ? editingLog.loggedExpense : true);
      } else {
        setPaidNow(editingLog.totalCost);
        setPaidNowMethod(
          resolvedMethod === 'Cash' ||
            resolvedMethod === 'eSewa' ||
            resolvedMethod === 'Khalti' ||
            resolvedMethod === 'Bank/Card'
            ? resolvedMethod
            : 'Cash'
        );
        setLogExpense(editingLog.loggedExpense);
      }
    } else if (defaultProduct) {
      setRows([
        {
          id: genId('row'),
          productText: defaultProduct.name,
          linkedProductId: defaultProduct.id,
          addToInventory: false,
          qty: 5,
          unitCost: defaultProduct.costPrice,
        },
      ]);
      setSupplier(defaultSupplier || defaultProduct.supplier);
      setArrivalDate(todayISO());
      setNotes('');
      setLogExpense(true);
      setMethod('Cash');
      setPaidNow(0);
      setPaidNowMethod('Cash');
    } else {
      setRows([
        {
          id: genId('row'),
          productText: '',
          linkedProductId: '',
          addToInventory: false,
          qty: 1,
          unitCost: 0,
        },
      ]);
      setSupplier(defaultSupplier || '');
      setArrivalDate(todayISO());
      setNotes('');
      setLogExpense(true);
      setMethod('Cash');
      setPaidNow(0);
      setPaidNowMethod('Cash');
    }
  }, [open, editingLog, defaultProduct, defaultSupplier, data.cashbook]);

  const existingSuppliers = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...(data.suppliers || []).map((s) => s.name.trim()),
            ...data.restockLogs.map((l) => l.supplier.trim()),
            ...data.products.map((p) => p.supplier.trim()),
          ].filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [data.suppliers, data.restockLogs, data.products]
  );

  if (!open) return null;

  const batchTotalCost = rows.reduce(
    (sum, r) => sum + Math.max(0, Number(r.qty || 0)) * Math.max(0, Number(r.unitCost || 0)),
    0
  );
  const isDue = method === 'Due';
  const effectivePaidNow = isDue ? Math.min(batchTotalCost, Math.max(0, Number(paidNow || 0))) : batchTotalCost;
  const effectiveDue = isDue ? Math.max(0, batchTotalCost - effectivePaidNow) : 0;

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: genId('row'),
        productText: '',
        linkedProductId: '',
        addToInventory: false,
        qty: 1,
        unitCost: 0,
      },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRowChange = (
    id: string,
    field: 'productText' | 'qty' | 'unitCost' | 'addToInventory',
    value: string | number | boolean
  ) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (field === 'productText') {
          const val = String(value);
          const exact = data.products.find(
            (p) => p.name.trim().toLowerCase() === val.trim().toLowerCase()
          );
          return {
            ...r,
            productText: val,
            linkedProductId: exact ? exact.id : '',
            unitCost: exact && r.unitCost === 0 && exact.costPrice > 0 ? exact.costPrice : r.unitCost,
          };
        }
        return { ...r, [field]: value };
      })
    );
  };

  const handleQuickSaveSupplier = () => {
    const clean = newSupName.trim();
    if (!clean) return;
    if (onAddSupplier) {
      onAddSupplier({
        id: genId('sup'),
        name: clean,
        phone: newSupPhone.trim() || undefined,
        address: newSupAddress.trim() || undefined,
        createdAt: new Date().toISOString(),
      });
    }
    setSupplier(clean);
    setShowQuickSupplier(false);
    setNewSupName('');
    setNewSupPhone('');
    setNewSupAddress('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rows.length === 0) return;

    for (const r of rows) {
      if (!r.productText.trim() || r.qty <= 0) return;
    }

    const cleanSupplier = supplier.trim() || 'Supplier';
    const cleanDate = arrivalDate || todayISO();
    const cleanNotes = notes.trim();

    if (editingLog) {
      const r = rows[0];
      const cleanCost = Math.max(0, Number(r.unitCost || 0));
      const cleanQty = Math.max(1, Number(r.qty));
      const finalTotal = cleanCost * cleanQty;
      const matched = data.products.find(
        (p) => p.name.trim().toLowerCase() === r.productText.trim().toLowerCase()
      );
      const targetProductId = matched?.id ?? (editingLog && r.linkedProductId ? r.linkedProductId : '');
      const shouldAddNewInventoryItem = !targetProductId && r.addToInventory;

      const finalPaid = isDue
        ? Math.min(finalTotal, Math.max(0, Number(paidNow || 0)))
        : finalTotal;
      const finalDue = isDue ? Math.max(0, finalTotal - finalPaid) : 0;
      const shouldLogExpense = isDue
        ? logExpense && finalPaid > 0
        : logExpense && finalTotal > 0;

      onEdit(
        {
          ...editingLog,
          productId: targetProductId,
          productName: r.productText.trim(),
          quantityAdded: cleanQty,
          unitCost: cleanCost,
          totalCost: finalTotal,
          supplier: cleanSupplier,
          arrivalDate: cleanDate,
          notes: cleanNotes || undefined,
          paymentMethod: method,
          paidAmount: finalPaid,
          dueAmount: finalDue,
          paidNowMethod: isDue && finalPaid > 0 ? paidNowMethod : undefined,
          settledAt: finalDue === 0 && isDue ? new Date().toISOString() : editingLog.settledAt,
          loggedExpense: shouldLogExpense,
        },
        method,
        shouldAddNewInventoryItem
      );
    } else {
      const batchItems = rows.map((r) => {
        const matched = data.products.find(
          (p) => p.name.trim().toLowerCase() === r.productText.trim().toLowerCase()
        );
        return {
          productId: matched?.id ?? r.linkedProductId ?? '',
          productName: r.productText.trim(),
          quantityAdded: Math.max(1, Number(r.qty)),
          unitCost: Math.max(0, Number(r.unitCost || 0)),
          addToInventory: !matched && r.addToInventory,
        };
      });

      onAdd(batchItems, {
        supplier: cleanSupplier,
        arrivalDate: cleanDate,
        notes: cleanNotes,
        logExpense,
        paymentMethod: method,
        paidNow: effectivePaidNow,
        paidNowMethod,
      });
    }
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
              {editingLog ? 'Edit Product Arrived Log' : 'Add Multiple Products Arrived'}
            </h2>
            <p className="text-xs text-slate-500">
              Add multiple items arrived from supplier in a single batch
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
          {/* Multiple Product Rows */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-800 uppercase tracking-wider">
                Products / Parts Arrived ({rows.length})
              </label>
              {!editingLog && (
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Product
                </button>
              )}
            </div>

            <div className="space-y-3">
              {rows.map((r, index) => {
                const matched = data.products.find(
                  (p) => p.name.trim().toLowerCase() === r.productText.trim().toLowerCase()
                );
                return (
                  <div
                    key={r.id}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 relative"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Product Name / Part #{index + 1} *
                        </label>
                        <input
                          type="text"
                          required
                          list="electrofix-products-list"
                          value={r.productText}
                          onChange={(e) =>
                            handleRowChange(r.id, 'productText', e.target.value)
                          }
                          placeholder="Product name, model, or description..."
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <datalist id="electrofix-products-list">
                          {data.products.map((p) => (
                            <option key={p.id} value={p.name}>
                              {p.stock} in stock
                            </option>
                          ))}
                        </datalist>

                        {r.productText.trim() && (
                          <div className="mt-1 text-[11px]">
                            {matched ? (
                              <span className="text-emerald-700 font-medium">
                                Matches inventory ({matched.stock} in stock) — stock updates automatically.
                              </span>
                            ) : (
                              <label className="flex items-center gap-2 text-slate-600 cursor-pointer pt-0.5">
                                <input
                                  type="checkbox"
                                  checked={r.addToInventory}
                                  onChange={(e) =>
                                    handleRowChange(r.id, 'addToInventory', e.target.checked)
                                  }
                                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                                />
                                <span>
                                  Add <strong>&ldquo;{r.productText.trim()}&rdquo;</strong> as new inventory item
                                </span>
                              </label>
                            )}
                          </div>
                        )}
                      </div>

                      {rows.length > 1 && !editingLog && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(r.id)}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-lg transition-colors mt-6"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-3 pt-1 items-end">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Quantity Arrived
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={r.qty}
                          onChange={(e) =>
                            handleRowChange(r.id, 'qty', Math.max(1, Number(e.target.value)))
                          }
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Unit Cost (Rs.)
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={r.unitCost}
                          onChange={(e) =>
                            handleRowChange(r.id, 'unitCost', Math.max(0, Number(e.target.value)))
                          }
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="text-right pb-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          Line Total
                        </div>
                        <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNPR(Math.max(0, Number(r.qty || 0)) * Math.max(0, Number(r.unitCost || 0)))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {!editingLog && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Product
                </button>
                <div className="text-xs text-slate-600">
                  Batch Total ({rows.length} {rows.length === 1 ? 'item' : 'items'}):{' '}
                  <strong className="font-mono text-sm text-slate-900 tabular-nums">
                    {formatNPR(batchTotalCost)}
                  </strong>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date Arrived
              </label>
              <input
                type="date"
                value={arrivalDate}
                onChange={(e) => setArrivalDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={method}
                onChange={(e) => {
                  const next = e.target.value as SupplierPaymentMethod;
                  setMethod(next);
                  if (next === 'Due' && !editingLog) {
                    setPaidNow(0);
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="eSewa">eSewa</option>
                <option value="Khalti">Khalti</option>
                <option value="Bank/Card">Bank/Card</option>
                <option value="Due">Due (Pay Later)</option>
              </select>
            </div>
          </div>

          {/* Supplier Due breakdown when Due is selected */}
          {isDue && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Paid Now (Rs., optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={batchTotalCost}
                    value={paidNow}
                    onChange={(e) => setPaidNow(Math.max(0, Number(e.target.value)))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-amber-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Paid Now Via
                  </label>
                  <select
                    disabled={effectivePaidNow <= 0}
                    value={paidNowMethod}
                    onChange={(e) => setPaidNowMethod(e.target.value as PaymentMethod)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-amber-300 rounded-lg disabled:opacity-50"
                  >
                    <option value="Cash">Cash</option>
                    <option value="eSewa">eSewa</option>
                    <option value="Khalti">Khalti</option>
                    <option value="Bank/Card">Bank/Card</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 pt-1 border-t border-amber-200/80">
                <span>
                  Batch Total: <strong className="font-mono">{formatNPR(batchTotalCost)}</strong> · Paid:{' '}
                  <strong className="font-mono">{formatNPR(effectivePaidNow)}</strong>
                </span>
                <span className="font-mono font-semibold text-red-700">
                  Due: {formatNPR(effectiveDue)}
                </span>
              </div>
            </div>
          )}

          {/* Supplier input with quick add */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">
                Supplier Name
              </label>
              {onAddSupplier && (
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickSupplier((v) => !v);
                    setNewSupName(supplier);
                  }}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-700 hover:underline"
                >
                  <Plus className="w-3 h-3" />
                  {showQuickSupplier ? 'Hide' : 'Save new supplier'}
                </button>
              )}
            </div>
            <input
              type="text"
              list="electrofix-suppliers-list"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Write or pick any supplier name"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <datalist id="electrofix-suppliers-list">
              {existingSuppliers.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>

            {showQuickSupplier && onAddSupplier && (
              <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="text-[11px] font-medium text-slate-700">
                  Save Supplier Details
                </div>
                <input
                  type="text"
                  value={newSupName}
                  onChange={(e) => setNewSupName(e.target.value)}
                  placeholder="Supplier name *"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSupPhone}
                    onChange={(e) => setNewSupPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={newSupAddress}
                    onChange={(e) => setNewSupAddress(e.target.value)}
                    placeholder="Address (optional)"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickSupplier(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickSaveSupplier}
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    Save &amp; Select
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Arrival Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Invoice no., box count, delivery reference, or general arrival notes..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {isDue && effectivePaidNow <= 0 ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              Recorded as <strong className="font-mono text-red-700">{formatNPR(batchTotalCost)}</strong> Due to supplier. No Cashbook expense will be deducted until you click <strong>Pay Due</strong>.
            </div>
          ) : (
            <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={logExpense}
                onChange={(e) => setLogExpense(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700">
                Log <strong className="font-mono">{formatNPR(effectivePaidNow)}</strong>{' '}
                automatically as a Cashbook expense ({isDue ? paidNowMethod : method})
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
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
              {editingLog ? 'Save Changes' : `Save Batch Arrival (${rows.length} items)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteRestockModalProps {
  target: RestockLog | null;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}

export const DeleteRestockModal: React.FC<DeleteRestockModalProps> = ({
  target,
  onCancel,
  onConfirm,
}) => {
  if (!target) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Delete Restock Log</h3>
        <p className="text-sm text-slate-600">
          Are you sure you want to delete the restock arrival log for{' '}
          <strong>{target.productName}</strong> (+{target.quantityAdded} pcs)? This will deduct the units back from stock and remove any linked Cashbook expense.
        </p>
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(target.id);
              onCancel();
            }}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
          >
            Delete Log
          </button>
        </div>
      </div>
    </div>
  );
};
