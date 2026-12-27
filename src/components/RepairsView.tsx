import React, { useMemo, useState } from 'react';
import {
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  ReceiptPayload,
  RepairPartUsed,
  RepairStatus,
  RepairTicket,
} from '../types';
import { formatNPR, formatShortDate, genId, todayISO } from '../utils/storage';

const ALL_STATUSES: RepairStatus[] = [
  'Pending',
  'In Progress',
  'Waiting for Parts',
  'Ready for Pickup',
  'Delivered',
];

const STATUS_TEXT_COLOR: Record<RepairStatus, string> = {
  Pending: 'text-amber-700 bg-amber-50 border-amber-200',
  'In Progress': 'text-blue-700 bg-blue-50 border-blue-200',
  'Waiting for Parts': 'text-orange-700 bg-orange-50 border-orange-200',
  'Ready for Pickup': 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Delivered: 'text-slate-600 bg-slate-100 border-slate-200',
};

interface RepairsViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  onSaveTicket: (ticket: RepairTicket, isNew: boolean, prevParts: RepairPartUsed[]) => void;
  onUpdateStatus: (ticketId: string, status: RepairStatus) => void;
  onDeleteTicket: (ticketId: string) => void;
  onPrintReceipt: (receipt: ReceiptPayload) => void;
  onWhatsApp: (customerName: string, phone: string, message: string) => void;
  onSendToPos: (ticket: RepairTicket) => void;
  initialEditTicket?: RepairTicket | null;
  onClearInitialEdit?: () => void;
}

export const RepairsView: React.FC<RepairsViewProps> = ({
  data,
  ownerUnlocked,
  onSaveTicket,
  onUpdateStatus,
  onDeleteTicket,
  onPrintReceipt,
  onWhatsApp,
  onSendToPos,
  initialEditTicket,
  onClearInitialEdit,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RepairStatus | 'All'>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RepairTicket | null>(null);

  // Form states
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [imeiSerial, setImeiSerial] = useState('');
  const [issue, setIssue] = useState('');
  const [technicianId, setTechnicianId] = useState('');
  const [status, setStatus] = useState<RepairStatus>('Pending');
  const [partsUsed, setPartsUsed] = useState<RepairPartUsed[]>([]);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [partQty, setPartQty] = useState(1);
  const [laborCharge, setLaborCharge] = useState(500);
  const [deposit, setDeposit] = useState(0);

  const openNewModal = () => {
    setEditing(null);
    setCustomerName('');
    setCustomerPhone('');
    setDeviceModel('');
    setImeiSerial('');
    setIssue('');
    setTechnicianId(data.staff.find((s) => s.roleId !== 'role_cashier')?.id || data.staff[0]?.id || '');
    setStatus('Pending');
    setPartsUsed([]);
    setSelectedPartId('');
    setPartQty(1);
    setLaborCharge(500);
    setDeposit(0);
    setModalOpen(true);
  };

  const openEditModal = (t: RepairTicket) => {
    setEditing(t);
    setCustomerName(t.customerName);
    setCustomerPhone(t.customerPhone);
    setDeviceModel(t.deviceModel);
    setImeiSerial(t.imeiSerial);
    setIssue(t.issue);
    setTechnicianId(t.technicianId);
    setStatus(t.status);
    setPartsUsed([...t.partsUsed]);
    setSelectedPartId('');
    setPartQty(1);
    setLaborCharge(t.laborCharge);
    setDeposit(t.deposit);
    setModalOpen(true);
  };

  React.useEffect(() => {
    if (initialEditTicket) {
      openEditModal(initialEditTicket);
      onClearInitialEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditTicket]);

  const staffMap = useMemo(
    () => Object.fromEntries(data.staff.map((s) => [s.id, s.name])),
    [data.staff]
  );

  // Repair parts first, then other items
  const availableParts = useMemo(
    () =>
      [...data.products].sort((a, b) => {
        if (a.type !== b.type) return a.type === 'Repair Part' ? -1 : 1;
        return a.name.localeCompare(b.name);
      }),
    [data.products]
  );

  const filteredRepairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.repairs]
      .filter((r) => (statusFilter === 'All' ? true : r.status === statusFilter))
      .filter((r) => {
        if (!q) return true;
        return (
          r.ticketNo.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.customerPhone.toLowerCase().includes(q) ||
          r.deviceModel.toLowerCase().includes(q) ||
          r.imeiSerial.toLowerCase().includes(q) ||
          r.issue.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [data.repairs, search, statusFilter]);

  const handleAddPart = () => {
    if (!selectedPartId || partQty <= 0) return;
    const prod = data.products.find((p) => p.id === selectedPartId);
    if (!prod) return;

    const existing = partsUsed.find((p) => p.productId === prod.id);
    const alreadyPrev = editing?.partsUsed.find((p) => p.productId === prod.id)?.qty ?? 0;
    const available = prod.stock + alreadyPrev;
    const targetQty = (existing?.qty ?? 0) + partQty;

    if (targetQty > available) {
      return;
    }

    if (existing) {
      setPartsUsed((prev) =>
        prev.map((p) => (p.productId === prod.id ? { ...p, qty: p.qty + partQty } : p))
      );
    } else {
      setPartsUsed((prev) => [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          qty: partQty,
          unitPrice: prod.sellPrice,
          unitCost: prod.costPrice,
        },
      ]);
    }
    setSelectedPartId('');
    setPartQty(1);
  };

  const removePart = (productId: string) => {
    setPartsUsed((prev) => prev.filter((p) => p.productId !== productId));
  };

  const formPartsTotal = partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
  const formTotal = formPartsTotal + Number(laborCharge || 0);
  const formDue = Math.max(0, formTotal - Number(deposit || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !deviceModel.trim()) return;

    const nextNum =
      data.repairs.reduce((max, r) => {
        const m = parseInt(r.ticketNo.replace(/\D/g, ''), 10);
        return Number.isFinite(m) && m > max ? m : max;
      }, 1040) + 1;

    const now = new Date().toISOString();
    const ticket: RepairTicket = editing
      ? {
          ...editing,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deviceModel: deviceModel.trim(),
          imeiSerial: imeiSerial.trim(),
          issue: issue.trim(),
          technicianId,
          status,
          partsUsed,
          laborCharge: Number(laborCharge || 0),
          deposit: Number(deposit || 0),
          warrantyNotes: editing.warrantyNotes,
          updatedAt: now,
          deliveredAt: status === 'Delivered' ? editing.deliveredAt || now : editing.deliveredAt,
        }
      : {
          id: genId('rep'),
          ticketNo: `EF-${nextNum}`,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deviceModel: deviceModel.trim(),
          imeiSerial: imeiSerial.trim(),
          issue: issue.trim(),
          technicianId,
          status,
          partsUsed,
          laborCharge: Number(laborCharge || 0),
          deposit: Number(deposit || 0),
          warrantyNotes: '',
          createdAt: now,
          updatedAt: now,
          deliveredAt: status === 'Delivered' ? now : undefined,
        };

    onSaveTicket(ticket, !editing, editing?.partsUsed ?? []);
    setModalOpen(false);
  };

  const triggerReceipt = (r: RepairTicket) => {
    const partsTotal = r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
    const total = partsTotal + r.laborCharge;
    onPrintReceipt({
      title: 'REPAIR TICKET RECEIPT',
      refNo: r.ticketNo,
      date: r.createdAt.slice(0, 10) || todayISO(),
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      deviceLine: r.deviceModel,
      imeiLine: r.imeiSerial || undefined,
      issueLine: r.issue || undefined,
      items: r.partsUsed.map((p) => ({ name: p.name, qty: p.qty, price: p.unitPrice })),
      laborCharge: r.laborCharge,
      total,
      paid: r.posSaleId ? total : r.deposit,
      due: r.posSaleId ? 0 : Math.max(0, total - r.deposit),
    });
  };

  const triggerWhatsApp = (r: RepairTicket) => {
    const partsTotal = r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
    const total = partsTotal + r.laborCharge;
    const due = r.posSaleId ? 0 : Math.max(0, total - r.deposit);
    const msg = [
      `Namaste ${r.customerName},`,
      `Update from ${data.settings.shopName}:`,
      `Ticket: ${r.ticketNo}`,
      `Device: ${r.deviceModel}`,
      `Status: ${r.status}`,
      due > 0 ? `Balance Due: ${formatNPR(due)}` : `Payment: Paid in full`,
      r.status === 'Ready for Pickup'
        ? `Your device is ready for pickup at ${data.settings.address}.`
        : `We will notify you on the next update.`,
      `Thank you! Tel: ${data.settings.phone}`,
    ].join('\n');
    onWhatsApp(r.customerName, r.customerPhone, msg);
  };

  const selectedProductObj = data.products.find((p) => p.id === selectedPartId);
  const maxSelectableQty = (() => {
    if (!selectedProductObj) return 0;
    const alreadyInForm = partsUsed.find((p) => p.productId === selectedProductObj.id)?.qty ?? 0;
    const prevSaved = editing?.partsUsed.find((p) => p.productId === selectedProductObj.id)?.qty ?? 0;
    return Math.max(0, selectedProductObj.stock + prevSaved - alreadyInForm);
  })();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Repair Tickets</h1>
          <p className="text-sm text-slate-500 mt-1">
            {data.repairs.length} total tickets · Spare parts auto-deduct from inventory
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New Ticket
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {(['All', ...ALL_STATUSES] as const).map((st) => {
            const count =
              st === 'All'
                ? data.repairs.length
                : data.repairs.filter((r) => r.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket, IMEI, customer..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredRepairs.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500">No repair tickets match your current filter.</p>
            <button
              type="button"
              onClick={openNewModal}
              className="mt-3 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
            >
              Create Repair Ticket
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Ticket / Device</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Technician</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Total / Due</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRepairs.map((r) => {
                  const partsTotal = r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
                  const total = partsTotal + r.laborCharge;
                  const due = r.posSaleId ? 0 : Math.max(0, total - r.deposit);

                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">{r.deviceModel}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono text-slate-700">{r.ticketNo}</span>
                          {r.imeiSerial && (
                            <>
                              <span className="mx-1.5">·</span>
                              <span className="font-mono">IMEI {r.imeiSerial}</span>
                            </>
                          )}
                          <span className="mx-1.5">·</span>
                          <span>{formatShortDate(r.createdAt)}</span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1 line-clamp-1">
                          {r.issue || 'No issue note'}
                          {r.partsUsed.length > 0 && (
                            <span className="text-slate-400">
                              {' '}· {r.partsUsed.reduce((s, p) => s + p.qty, 0)} part(s)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <div className="font-medium text-slate-800">{r.customerName}</div>
                        <div className="text-xs font-mono text-slate-500">{r.customerPhone || '—'}</div>
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap text-slate-700">
                        {staffMap[r.technicianId] || 'Unassigned'}
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <select
                          value={r.status}
                          onChange={(e) => onUpdateStatus(r.id, e.target.value as RepairStatus)}
                          className={`text-xs font-medium px-2.5 py-1.5 rounded-md border focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer ${STATUS_TEXT_COLOR[r.status]}`}
                          aria-label={`Status for ${r.ticketNo}`}
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-white text-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNPR(total)}
                        </div>
                        <div className={`text-xs font-mono tabular-nums ${due > 0 ? 'text-amber-700 font-medium' : 'text-emerald-700'}`}>
                          {r.posSaleId ? 'Invoiced' : due > 0 ? `Due ${formatNPR(due)}` : 'Deposit Paid'}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!r.posSaleId && (r.status === 'Ready for Pickup' || r.status === 'Delivered') && (
                            <button
                              type="button"
                              onClick={() => onSendToPos(r)}
                              title="Checkout in POS"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              POS
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerWhatsApp(r)}
                            title="WhatsApp Notify"
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerReceipt(r)}
                            title="Print Thermal Receipt"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            title="Edit Ticket"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {ownerUnlocked && (
                            <button
                              type="button"
                              onClick={() => onDeleteTicket(r.id)}
                              title="Delete Ticket (Owner)"
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Ticket Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editing ? `Edit Ticket ${editing.ticketNo}` : 'New Repair Ticket'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Selected spare parts are automatically deducted from inventory
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    required
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g., Aarav Gurung"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Device Model *</label>
                  <input
                    required
                    type="text"
                    value={deviceModel}
                    onChange={(e) => setDeviceModel(e.target.value)}
                    placeholder="e.g., iPhone 13, Redmi Note 12"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">IMEI / Serial Number</label>
                  <input
                    type="text"
                    value={imeiSerial}
                    onChange={(e) => setImeiSerial(e.target.value)}
                    placeholder="15-digit IMEI or SN"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Technician</label>
                  <select
                    value={technicianId}
                    onChange={(e) => setTechnicianId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                  >
                    <option value="">Unassigned</option>
                    {data.staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RepairStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reported Issue</label>
                <textarea
                  rows={2}
                  value={issue}
                  onChange={(e) => setIssue(e.target.value)}
                  placeholder="Describe symptoms, damage, or customer request..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Multi-part Spare Part Picker */}
              <div className="border-t border-slate-200 pt-4">
                <div className="text-xs font-semibold text-slate-800 mb-2">
                  Spare Parts Used (Auto-Deduct Inventory)
                </div>
                <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <select
                      value={selectedPartId}
                      onChange={(e) => setSelectedPartId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                    >
                      <option value="">Select spare part or item...</option>
                      {availableParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatNPR(p.sellPrice)} ({p.stock} in stock)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-20">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, maxSelectableQty)}
                      value={partQty}
                      onChange={(e) => setPartQty(Math.max(1, Number(e.target.value)))}
                      className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg text-center"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPart}
                    disabled={!selectedPartId || maxSelectableQty <= 0}
                    className="px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Add Part
                  </button>
                </div>
                {selectedProductObj && maxSelectableQty <= 0 && (
                  <p className="text-xs text-red-600 mt-1">Out of stock. Restock in Inventory first.</p>
                )}

                {partsUsed.length > 0 && (
                  <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {partsUsed.map((p) => (
                      <div key={p.productId} className="flex items-center justify-between px-3 py-2 text-sm bg-slate-50/50">
                        <div>
                          <span className="font-medium text-slate-900">{p.name}</span>
                          <span className="text-xs text-slate-500 ml-2 font-mono">
                            {p.qty} × {formatNPR(p.unitPrice)}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-medium tabular-nums">
                            {formatNPR(p.qty * p.unitPrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removePart(p.productId)}
                            className="text-slate-400 hover:text-red-600"
                            aria-label="Remove part"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pricing Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 pt-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Labor Charge (Rs.)</label>
                  <input
                    type="number"
                    min={0}
                    value={laborCharge}
                    onChange={(e) => setLaborCharge(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Advance Deposit (Rs.)</label>
                  <input
                    type="number"
                    min={0}
                    value={deposit}
                    onChange={(e) => setDeposit(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="bg-slate-50 rounded-lg px-3.5 py-2 border border-slate-200 flex flex-col justify-center">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Total</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatNPR(formTotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs mt-1">
                    <span className="text-slate-500">Balance Due</span>
                    <span className="font-mono font-semibold text-amber-700 tabular-nums">{formatNPR(formDue)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {editing ? 'Save Changes' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
