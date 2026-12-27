import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { PaymentMethod, RestockLog, Supplier } from '../types';
import { formatNPR, genId, getRestockDue, todayISO } from '../utils/storage';

interface SupplierModalProps {
  open: boolean;
  editingSupplier: Supplier | null;
  prefillName?: string;
  onClose: () => void;
  onSave: (supplier: Supplier, isNew: boolean, oldName?: string) => void;
}

export const SupplierModal: React.FC<SupplierModalProps> = ({
  open,
  editingSupplier,
  prefillName,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingSupplier) {
      setName(editingSupplier.name);
      setPhone(editingSupplier.phone || '');
      setAddress(editingSupplier.address || '');
      setNotes(editingSupplier.notes || '');
    } else {
      setName(prefillName || '');
      setPhone('');
      setAddress('');
      setNotes('');
    }
  }, [open, editingSupplier, prefillName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    if (editingSupplier) {
      const isExistingPersisted = Boolean(editingSupplier.id && !editingSupplier.id.startsWith('tmp_'));
      onSave(
        {
          id: isExistingPersisted ? editingSupplier.id : genId('sup'),
          name: cleanName,
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
          createdAt: editingSupplier.createdAt || new Date().toISOString(),
        },
        !isExistingPersisted,
        editingSupplier.name
      );
    } else {
      onSave(
        {
          id: genId('sup'),
          name: cleanName,
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
          createdAt: new Date().toISOString(),
        },
        true
      );
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingSupplier && !editingSupplier.id.startsWith('tmp_')
                ? 'Edit Supplier'
                : 'Add Supplier'}
            </h2>
            <p className="text-xs text-slate-500">
              Save supplier contact details for quick restocking and due tracking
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supplier Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Kathmandu Parts Distributor"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number (optional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Location / Address (optional)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., New Road, KTM"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment terms, specialty items, contact person..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>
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
              {editingSupplier && !editingSupplier.id.startsWith('tmp_')
                ? 'Save Changes'
                : 'Add Supplier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteSupplierModalProps {
  target: Supplier | null;
  onCancel: () => void;
  onConfirm: (supplierId: string) => void;
}

export const DeleteSupplierModal: React.FC<DeleteSupplierModalProps> = ({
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
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-red-700">Remove Supplier</h2>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Remove <strong className="text-slate-900">{target.name}</strong> from your saved suppliers list? Existing restock logs and products will remain unchanged.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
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
              Remove
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface PaySupplierDueModalProps {
  log: RestockLog | null;
  onCancel: () => void;
  onConfirm: (logId: string, amount: number, method: PaymentMethod, date: string) => void;
}

export const PaySupplierDueModal: React.FC<PaySupplierDueModalProps> = ({
  log,
  onCancel,
  onConfirm,
}) => {
  const remaining = log ? getRestockDue(log) : 0;
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [date, setDate] = useState(todayISO());

  useEffect(() => {
    if (!log) return;
    setAmount(getRestockDue(log));
    setMethod('Cash');
    setDate(todayISO());
  }, [log]);

  if (!log || remaining <= 0) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmt = Math.min(remaining, Math.max(0, Number(amount || 0)));
    if (cleanAmt <= 0) return;
    onConfirm(log.id, cleanAmt, method, date || todayISO());
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Pay Supplier Due</h2>
            <p className="text-xs text-slate-500 truncate max-w-[260px]">
              {log.supplier} · {log.productName}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
            <span>Remaining Due Balance</span>
            <span className="font-mono font-semibold tabular-nums">{formatNPR(remaining)}</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Amount Paying Now (Rs.)
            </label>
            <input
              type="number"
              min={1}
              max={remaining}
              required
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="eSewa">eSewa</option>
                <option value="Khalti">Khalti</option>
                <option value="Bank/Card">Bank/Card</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            This payment will be logged automatically as a Cashbook expense ({method}).
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              Record Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
