import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Pencil,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  AttendanceStatus,
  PaymentMethod,
  Role,
  StaffMember,
} from '../types';
import { formatNPR, genId, todayISO } from '../utils/storage';
import {
  BS_MONTHS,
  SUPPORTED_BS_YEARS,
  WEEKDAYS,
  formatBSDate,
  getBSMonthGrid,
  todayBS,
} from '../utils/bsCalendar';

const STATUS_CYCLE: AttendanceStatus[] = ['present', 'absent', 'half', 'leave', 'off', 'unmarked'];

const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; cellClass: string; badgeClass: string }
> = {
  present: {
    label: 'Present',
    short: 'P',
    cellClass: 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold hover:border-emerald-500 shadow-xs',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  absent: {
    label: 'Absent',
    short: 'A',
    cellClass: 'bg-red-50 border-red-300 text-red-800 hover:border-red-400',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
  },
  half: {
    label: 'Half Leave',
    short: 'H',
    cellClass: 'bg-amber-50 border-amber-300 text-amber-800 hover:border-amber-400',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  leave: {
    label: 'Leave',
    short: 'L',
    cellClass: 'bg-blue-50 border-blue-300 text-blue-800 hover:border-blue-400',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  off: {
    label: 'Paid Off',
    short: 'Off',
    cellClass: 'bg-purple-50 border-purple-300 text-purple-800 hover:border-purple-400',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
  },
  unmarked: {
    label: 'Not Marked',
    short: '—',
    cellClass: 'bg-white border-dashed border-slate-300 text-slate-400 hover:border-slate-400',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

function computeMonthStats(
  member: StaffMember,
  gridDays: { key: string; weekday: number }[],
  attendanceMap: Record<string, AttendanceStatus>
) {
  let weeklyOffDays = 0;
  let workingDays = 0;
  let extraOffDays = 0;
  let present = 0;
  let absent = 0;
  let half = 0;
  let leave = 0;
  let off = 0;
  let unmarked = 0;

  for (const d of gridDays) {
    const isWeeklyOff = member.weeklyOffDays.includes(d.weekday);
    if (isWeeklyOff) weeklyOffDays++;
    else workingDays++;

    // Unmarked days default to 'unmarked' (or 'off' if weekly off day) so admin can choose not to mark at all
    const status: AttendanceStatus = attendanceMap[d.key] ?? (isWeeklyOff ? 'off' : 'unmarked');
    if (status === 'present') present++;
    else if (status === 'absent') absent++;
    else if (status === 'half') half++;
    else if (status === 'leave') leave++;
    else if (status === 'off') {
      off++;
      if (!isWeeklyOff) extraOffDays++;
    } else unmarked++;
  }

  // Strictly count actual days present (Half Leave = 0.5). Excludes off days, leave, absent, and unmarked.
  const effectivePresentDays = present + half * 0.5;

  // Total payable working days of the month excluding Saturday/weekly off days and granted extra off days
  const payableWorkingDays = Math.max(0, workingDays - extraOffDays);

  // Monthly mode: per-day rate = baseSalary / payableWorkingDays (excl. Sat & granted offs), earned = days present × per-day rate
  const perDayMonthly = payableWorkingDays > 0 ? member.baseSalary / payableWorkingDays : 0;
  const monthlyGross = Math.round(effectivePresentDays * perDayMonthly);
  const unpaidDays = Math.max(0, payableWorkingDays - effectivePresentDays);
  const absentDeduction = Math.max(0, Math.round(member.baseSalary - monthlyGross));

  // Daily mode: strictly days present × daily wage rate (off days excluded)
  const dailyGross = Math.round(effectivePresentDays * member.dailyWage);

  return {
    totalDays: gridDays.length,
    weeklyOffDays,
    extraOffDays,
    workingDays,
    payableWorkingDays,
    present,
    absent,
    half,
    leave,
    off,
    unmarked,
    effectivePresentDays,
    unpaidDays,
    perDayMonthly: Math.round(perDayMonthly),
    absentDeduction,
    monthlyGross,
    dailyGross,
  };
}

interface StaffViewProps {
  data: AppData;
  onSaveStaff: (member: StaffMember, isNew: boolean) => void;
  onDeleteStaff: (staffId: string) => void;
  onUpdateStaffRole: (staffId: string, roleId: string) => void;
  onSetAttendance: (staffId: string, bsDateKey: string, status: AttendanceStatus) => void;
  onUpdateWeeklyOff: (staffId: string, days: number[]) => void;
  onUpdatePayMode: (staffId: string, mode: 'monthly' | 'daily') => void;
  onLogAdvance: (staffId: string, amount: number, method: PaymentMethod, syncCashbook: boolean) => void;
  onSettleSalary: (staffId: string, amount: number, method: PaymentMethod, syncCashbook: boolean) => void;
  onAddRole: (role: Role) => void;
  onRenameRole: (roleId: string, newName: string) => void;
  onDeleteRole: (roleId: string, reassignRoleId: string) => void;
  onSaveRoleCredentials?: (
    roleId: string,
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const StaffView: React.FC<StaffViewProps> = ({
  data,
  onSaveStaff,
  onDeleteStaff,
  onUpdateStaffRole,
  onSetAttendance,
  onUpdateWeeklyOff,
  onUpdatePayMode,
  onLogAdvance,
  onSettleSalary,
  onAddRole,
  onRenameRole,
  onDeleteRole,
  onSaveRoleCredentials,
}) => {
  const currentBS = todayBS();
  const [bsYear, setBsYear] = useState(currentBS.year);
  const [bsMonth, setBsMonth] = useState(currentBS.month);

  // Pick first non-owner salaried staff member by default for calendar & wage comparison
  const defaultStaffId =
    data.staff.find((s) => s.baseSalary > 0 || s.dailyWage > 0)?.id ||
    data.staff[0]?.id ||
    '';
  const [selectedStaffId, setSelectedStaffId] = useState<string>(defaultStaffId);
  const [paintStatus, setPaintStatus] = useState<'cycle' | AttendanceStatus>('cycle');

  // Staff Add/Edit modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sRoleId, setSRoleId] = useState('');
  const [sPayMode, setSPayMode] = useState<'monthly' | 'daily'>('monthly');
  const [sBase, setSBase] = useState(20000);
  const [sDaily, setSDaily] = useState(800);
  const [sWeeklyOff, setSWeeklyOff] = useState<number[]>([6]);
  // Advance / Settle modal
  const [payTarget, setPayTarget] = useState<{ staff: StaffMember; mode: 'advance' | 'settle' } | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [paySyncCashbook, setPaySyncCashbook] = useState(true);

  // Role Management modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleName, setEditRoleName] = useState('');
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);
  const [reassignRoleId, setReassignRoleId] = useState('');
  const [credRoleId, setCredRoleId] = useState<string | null>(null);
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credError, setCredError] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  const grid = useMemo(() => getBSMonthGrid(bsYear, bsMonth), [bsYear, bsMonth]);

  const roleMap = useMemo(
    () => Object.fromEntries(data.roles.map((r) => [r.id, r])),
    [data.roles]
  );

  const selectedStaff =
    data.staff.find((s) => s.id === selectedStaffId) ?? data.staff[0] ?? null;

  const selectedAttendance = useMemo(
    () => (selectedStaff ? data.attendance?.[selectedStaff.id] ?? {} : {}),
    [data.attendance, selectedStaff]
  );

  const selectedStats = useMemo(() => {
    if (!selectedStaff) return null;
    return computeMonthStats(selectedStaff, grid.days, selectedAttendance);
  }, [selectedStaff, grid.days, selectedAttendance]);

  const totals = useMemo(() => {
    let earnedGross = 0;
    let advances = 0;
    let settled = 0;
    let payable = 0;
    for (const s of data.staff) {
      const att = data.attendance?.[s.id] ?? {};
      const st = computeMonthStats(s, grid.days, att);
      const gross = s.payMode === 'daily' ? st.dailyGross : st.monthlyGross;
      const bal = Math.max(0, gross - s.advances - s.paidAmount);
      earnedGross += gross;
      advances += s.advances;
      settled += s.paidAmount;
      payable += bal;
    }
    return { earnedGross, advances, settled, payable };
  }, [data.staff, data.attendance, grid.days]);

  const shiftMonth = (delta: number) => {
    let nextM = bsMonth + delta;
    let nextY = bsYear;
    if (nextM < 1) {
      nextM = 12;
      nextY = Math.max(SUPPORTED_BS_YEARS[0], nextY - 1);
    } else if (nextM > 12) {
      nextM = 1;
      nextY = Math.min(SUPPORTED_BS_YEARS[SUPPORTED_BS_YEARS.length - 1], nextY + 1);
    }
    setBsYear(nextY);
    setBsMonth(nextM);
  };

  const toggleStaffWeeklyOff = (dayIndex: number) => {
    if (!selectedStaff) return;
    const exists = selectedStaff.weeklyOffDays.includes(dayIndex);
    const next = exists
      ? selectedStaff.weeklyOffDays.filter((d) => d !== dayIndex)
      : [...selectedStaff.weeklyOffDays, dayIndex].sort();
    onUpdateWeeklyOff(selectedStaff.id, next);
  };

  const handleDayClick = (dateKey: string, weekday: number) => {
    if (!selectedStaff) return;
    const isWeeklyOff = selectedStaff.weeklyOffDays.includes(weekday);
    const current: AttendanceStatus =
      selectedAttendance[dateKey] ?? (isWeeklyOff ? 'off' : 'unmarked');

    if (paintStatus === 'cycle') {
      const idx = STATUS_CYCLE.indexOf(current);
      const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
      onSetAttendance(selectedStaff.id, dateKey, next);
    } else {
      onSetAttendance(selectedStaff.id, dateKey, paintStatus);
    }
  };

  const handleMarkAllWorkingPresent = () => {
    if (!selectedStaff) return;
    for (const d of grid.days) {
      const isWeeklyOff = selectedStaff.weeklyOffDays.includes(d.weekday);
      const existing = selectedAttendance[d.key];
      if (!isWeeklyOff && (!existing || existing === 'unmarked')) {
        onSetAttendance(selectedStaff.id, d.key, 'present');
      }
    }
  };

  const handleClearMonthMarks = () => {
    if (!selectedStaff) return;
    for (const d of grid.days) {
      const isWeeklyOff = selectedStaff.weeklyOffDays.includes(d.weekday);
      onSetAttendance(selectedStaff.id, d.key, isWeeklyOff ? 'off' : 'unmarked');
    }
  };

  const openNewStaff = () => {
    setEditingStaff(null);
    setSName('');
    setSPhone('');
    setSRoleId(data.roles.find((r) => !r.isSystem)?.id || data.roles[0]?.id || '');
    setSPayMode('monthly');
    setSBase(20000);
    setSDaily(800);
    setSWeeklyOff([6]);
    setStaffModalOpen(true);
  };

  const openEditStaff = (s: StaffMember) => {
    setEditingStaff(s);
    setSName(s.name);
    setSPhone(s.phone);
    setSRoleId(s.roleId);
    setSPayMode(s.payMode || 'monthly');
    setSBase(s.baseSalary);
    setSDaily(s.dailyWage ?? Math.round((s.baseSalary || 0) / 26));
    setSWeeklyOff(s.weeklyOffDays ?? [6]);
    setStaffModalOpen(true);
  };

  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;
    const member: StaffMember = editingStaff
      ? {
          ...editingStaff,
          name: sName.trim(),
          phone: sPhone.trim(),
          roleId: sRoleId,
          payMode: sPayMode,
          baseSalary: Number(sBase || 0),
          dailyWage: Number(sDaily || 0),
          weeklyOffDays: [...sWeeklyOff].sort(),
        }
      : {
          id: genId('st'),
          name: sName.trim(),
          phone: sPhone.trim(),
          roleId: sRoleId,
          payMode: sPayMode,
          baseSalary: Number(sBase || 0),
          dailyWage: Number(sDaily || 0),
          weeklyOffDays: [...sWeeklyOff].sort(),
          advances: 0,
          paidAmount: 0,
          active: true,
          joinedDate: todayISO(),
        };
    onSaveStaff(member, !editingStaff);
    setSelectedStaffId(member.id);
    setStaffModalOpen(false);
  };

  const handleAddRoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    onAddRole({ id: genId('role'), name: newRoleName.trim() });
    setNewRoleName('');
  };

  const monthlyNet = selectedStaff && selectedStats
    ? Math.max(0, selectedStats.monthlyGross - selectedStaff.advances - selectedStaff.paidAmount)
    : 0;
  const dailyNet = selectedStaff && selectedStats
    ? Math.max(0, selectedStats.dailyGross - selectedStaff.advances - selectedStaff.paidAmount)
    : 0;
  const wageDiff = selectedStats ? selectedStats.monthlyGross - selectedStats.dailyGross : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Staff, Salary & BS Calendar
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Today: <span className="font-medium text-slate-700">{formatBSDate(currentBS)}</span> · Nepali Bikram Sambat payroll, attendance &amp; monthly vs. daily wage comparison
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoleModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5" />
            Manage Roles
          </button>
          <button
            type="button"
            onClick={openNewStaff}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
        </div>
      </div>

      {/* Payroll Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Active Earned ({BS_MONTHS[bsMonth - 1]?.en} {bsYear})
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatNPR(totals.earnedGross)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Advances (Peski)</div>
          <div className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">
            {formatNPR(totals.advances)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Settled / Paid</div>
          <div className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {formatNPR(totals.settled)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Net Payable Balance</div>
          <div className="mt-1 font-mono text-xl font-semibold text-blue-700 tabular-nums">
            {formatNPR(totals.payable)}
          </div>
        </div>
      </div>

      {/* Nepali BS Salary Calendar + Weekly Off + Monthly vs Daily Comparison */}
      {selectedStaff && selectedStats && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Bikram Sambat Calendar */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Calendar Controls */}
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Nepali BS Attendance Calendar
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedStaff.name} · {grid.totalDays} days ({selectedStats.workingDays} working, {selectedStats.weeklyOffDays} weekly off)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
                  aria-label="Previous Nepali month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={bsMonth}
                  onChange={(e) => setBsMonth(Number(e.target.value))}
                  aria-label="Select Nepali BS month"
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                >
                  {BS_MONTHS.map((m) => (
                    <option key={m.index} value={m.index}>
                      {m.en} ({m.np})
                    </option>
                  ))}
                </select>
                <select
                  value={bsYear}
                  onChange={(e) => setBsYear(Number(e.target.value))}
                  aria-label="Select Nepali BS year"
                  className="px-2.5 py-1.5 text-xs font-mono font-medium border border-slate-300 rounded-md bg-white"
                >
                  {SUPPORTED_BS_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y} BS
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
                  aria-label="Next Nepali month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBsYear(currentBS.year);
                    setBsMonth(currentBS.month);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md ml-1"
                >
                  Today
                </button>
              </div>
            </div>

            {/* Staff selector + Weekly Off selector */}
            <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="bs-staff-select" className="text-xs font-medium text-slate-600">
                  Staff:
                </label>
                <select
                  id="bs-staff-select"
                  value={selectedStaff.id}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                >
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.payMode === 'daily' ? 'Daily' : 'Monthly'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-600 mr-0.5">Weekly Off:</span>
                {WEEKDAYS.map((wd) => {
                  const active = selectedStaff.weeklyOffDays.includes(wd.index);
                  return (
                    <button
                      key={wd.index}
                      type="button"
                      onClick={() => toggleStaffWeeklyOff(wd.index)}
                      title={`${wd.full} (${wd.np})`}
                      className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Click Mode / Status Brush */}
            <div className="px-5 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 mr-1">Click day sets:</span>
              <button
                type="button"
                onClick={() => setPaintStatus('cycle')}
                className={`px-2.5 py-1 rounded-md font-medium border ${
                  paintStatus === 'cycle'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Cycle All
              </button>
              {STATUS_CYCLE.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaintStatus(st)}
                  className={`px-2.5 py-1 rounded-md font-medium border transition-colors ${
                    paintStatus === st
                      ? st === 'present'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : st === 'absent'
                        ? 'bg-red-600 text-white border-red-600 shadow-xs'
                        : st === 'half'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : st === 'leave'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : st === 'off'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                        : 'bg-slate-700 text-white border-slate-700 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {STATUS_META[st].label}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMarkAllWorkingPresent}
                  className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                  title="Mark all unmarked working days as Present"
                >
                  Fill Working Present
                </button>
                <button
                  type="button"
                  onClick={handleClearMonthMarks}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
                  title="Reset this month's marks"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Weekday Header + Grid */}
            <div className="p-4">
              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {WEEKDAYS.map((wd) => {
                  const isOff = selectedStaff.weeklyOffDays.includes(wd.index);
                  return (
                    <div
                      key={wd.index}
                      className={`text-center text-[11px] font-semibold py-1 rounded ${
                        isOff ? 'text-red-700 bg-red-50/70' : 'text-slate-600'
                      }`}
                    >
                      {wd.short} <span className="font-normal opacity-75">{wd.np}</span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: grid.startWeekday }).map((_, i) => (
                  <div key={`blank-${i}`} className="h-14" />
                ))}
                {grid.days.map((d) => {
                  const isWeeklyOff = selectedStaff.weeklyOffDays.includes(d.weekday);
                  const st: AttendanceStatus =
                    selectedAttendance[d.key] ?? (isWeeklyOff ? 'off' : 'unmarked');
                  const meta = STATUS_META[st];

                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => handleDayClick(d.key, d.weekday)}
                      className={`h-14 rounded-lg border px-1.5 py-1 flex flex-col justify-between text-left transition-colors ${meta.cellClass} ${
                        d.isToday ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                      }`}
                      title={`${BS_MONTHS[bsMonth - 1]?.en} ${d.day}, ${bsYear} BS (${d.adShort}) — ${meta.label}`}
                    >
                      <div className="flex items-start justify-between w-full">
                        <span className="font-mono text-xs font-semibold tabular-nums leading-none">
                          {d.day}
                        </span>
                        <span className="text-[10px] font-bold leading-none opacity-80">
                          {meta.short}
                        </span>
                      </div>
                      <span className="text-[10px] opacity-65 font-mono leading-none">
                        {d.adShort}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Counts Legend */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  Present: <strong className="font-mono text-emerald-800">{selectedStats.present}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                  Half Leave: <strong className="font-mono text-amber-700">{selectedStats.half}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                  Leave: <strong className="font-mono text-blue-700">{selectedStats.leave}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                  Absent: <strong className="font-mono text-red-700">{selectedStats.absent}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-purple-500 inline-block" />
                  Paid Off: <strong className="font-mono text-purple-700">{selectedStats.off}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />
                  Not Marked: <strong className="font-mono text-slate-500">{selectedStats.unmarked}</strong>
                </span>
                <span className="ml-auto font-medium text-slate-800">
                  Days Present: <strong className="font-mono tabular-nums text-emerald-700">{selectedStats.effectivePresentDays}</strong>
                  <span className="text-slate-500"> / {selectedStats.payableWorkingDays} working</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right: Monthly vs. Daily Wage Comparison */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Monthly vs. Daily Wage Comparison
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedStaff.name} · {BS_MONTHS[bsMonth - 1]?.en} {bsYear} BS
              </p>
            </div>

            {/* Option A: Monthly Salary */}
            <div
              className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                selectedStaff.payMode === 'monthly'
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Monthly Salary Mode</div>
                  <div className="text-xs text-slate-500 font-mono">
                    Base {formatNPR(selectedStaff.baseSalary)} ÷ {selectedStats.payableWorkingDays} days (excl. Sat/Off) = {formatNPR(selectedStats.perDayMonthly)}/day
                  </div>
                </div>
                {selectedStaff.payMode === 'monthly' ? (
                  <span className="text-[11px] font-semibold text-blue-700 whitespace-nowrap">
                    Active Mode
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdatePayMode(selectedStaff.id, 'monthly')}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                  >
                    Use Monthly
                  </button>
                )}
              </div>
              <div className="text-xs space-y-1 pt-2 border-t border-slate-200/80">
                <div className="flex justify-between text-slate-600">
                  <span>
                    Days Present ({selectedStats.present}P{selectedStats.half > 0 ? ` + ${selectedStats.half}×0.5H` : ''}) · Off excluded
                  </span>
                  <span className="font-mono text-emerald-700 font-semibold tabular-nums">
                    {selectedStats.effectivePresentDays} / {selectedStats.payableWorkingDays} d
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    Earned Salary ({selectedStats.effectivePresentDays} d × {formatNPR(selectedStats.perDayMonthly)})
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNPR(selectedStats.monthlyGross)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500 text-[11px]">
                  <span>
                    Granted Off excluded: {selectedStats.weeklyOffDays} weekly{selectedStats.extraOffDays > 0 ? ` + ${selectedStats.extraOffDays} extra` : ''}
                  </span>
                  <span className="font-mono tabular-nums">
                    Unworked: {selectedStats.unpaidDays} d
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Advances (Peski) &amp; Paid</span>
                  <span className="font-mono tabular-nums text-amber-800">
                    −{formatNPR(selectedStaff.advances + selectedStaff.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200/80">
                  <span>Net Payable (Monthly)</span>
                  <span className="font-mono tabular-nums">{formatNPR(monthlyNet)}</span>
                </div>
              </div>
            </div>

            {/* Option B: Daily Wage */}
            <div
              className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                selectedStaff.payMode === 'daily'
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Daily Wage Mode</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {selectedStats.effectivePresentDays} days present × {formatNPR(selectedStaff.dailyWage)}/day
                  </div>
                </div>
                {selectedStaff.payMode === 'daily' ? (
                  <span className="text-[11px] font-semibold text-blue-700 whitespace-nowrap">
                    Active Mode
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdatePayMode(selectedStaff.id, 'daily')}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                  >
                    Use Daily
                  </button>
                )}
              </div>
              <div className="text-xs space-y-1 pt-2 border-t border-slate-200/80">
                <div className="flex justify-between text-slate-600">
                  <span>
                    Present ({selectedStats.present}) + Half ({selectedStats.half}×0.5) · Off days excluded
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {selectedStats.effectivePresentDays} days
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Earned Daily Wages</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNPR(selectedStats.dailyGross)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Advances (Peski) &amp; Paid</span>
                  <span className="font-mono tabular-nums text-amber-800">
                    −{formatNPR(selectedStaff.advances + selectedStaff.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200/80">
                  <span>Net Payable (Daily)</span>
                  <span className="font-mono tabular-nums">{formatNPR(dailyNet)}</span>
                </div>
              </div>
            </div>

            {/* Direct Comparison Insight */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700 flex items-center justify-between gap-2">
              <span>Difference (Monthly − Daily)</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {wageDiff === 0
                  ? 'Equal (Rs. 0)'
                  : wageDiff > 0
                  ? `Monthly +${formatNPR(wageDiff)}`
                  : `Daily +${formatNPR(Math.abs(wageDiff))}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Staff Payroll Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Staff Payroll — {BS_MONTHS[bsMonth - 1]?.en} {bsYear} BS
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                <th className="px-5 py-3 font-medium">Staff Member</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Pay Mode & Off</th>
                <th className="px-4 py-3 font-medium text-right">Days Present</th>
                <th className="px-4 py-3 font-medium text-right">Calculated Salary</th>
                <th className="px-4 py-3 font-medium text-right">Peski / Paid</th>
                <th className="px-4 py-3 font-medium text-right">Payable</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.staff.map((s) => {
                const att = data.attendance?.[s.id] ?? {};
                const st = computeMonthStats(s, grid.days, att);
                const gross = s.payMode === 'daily' ? st.dailyGross : st.monthlyGross;
                const payable = Math.max(0, gross - s.advances - s.paidAmount);
                const role = roleMap[s.roleId];
                const offLabel =
                  s.weeklyOffDays.length === 0
                    ? 'None'
                    : s.weeklyOffDays.map((i) => WEEKDAYS[i]?.short).join(', ');
                const isSelected = selectedStaff?.id === s.id;

                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedStaffId(s.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{s.name}</div>
                      <div className="text-xs font-mono text-slate-500">{s.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={s.roleId}
                        onChange={(e) => onUpdateStaffRole(s.id, e.target.value)}
                        className="text-xs font-medium px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                        aria-label={`Role for ${s.name}`}
                      >
                        {data.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                      <div className="font-semibold text-slate-800">
                        {s.payMode === 'daily'
                          ? `Daily (${formatNPR(s.dailyWage)}/d)`
                          : `Monthly (${formatNPR(s.baseSalary)})`}
                      </div>
                      <div className="text-slate-500">Off: {offLabel}</div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap font-mono text-xs tabular-nums">
                      <div className="font-semibold text-emerald-700">
                        {st.effectivePresentDays} / {st.payableWorkingDays} d
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {st.present}P
                        {st.half > 0 ? ` · ${st.half}H` : ''}
                        {st.leave > 0 ? ` · ${st.leave}L` : ''}
                        {st.absent > 0 ? ` · ${st.absent}A` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatNPR(gross)}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {s.payMode === 'daily'
                          ? `${st.effectivePresentDays}d × ${formatNPR(s.dailyWage)}`
                          : `${st.effectivePresentDays}d × ${formatNPR(st.perDayMonthly)}`}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="font-mono text-xs text-amber-700 tabular-nums">
                        Adv {formatNPR(s.advances)}
                      </div>
                      {s.paidAmount > 0 && (
                        <div className="font-mono text-[11px] text-emerald-700 tabular-nums">
                          Paid {formatNPR(s.paidAmount)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                      {formatNPR(payable)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget({ staff: s, mode: 'advance' });
                            setPayAmount(1000);
                            setPayMethod('Cash');
                            setPaySyncCashbook(true);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md"
                        >
                          + Peski
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget({ staff: s, mode: 'settle' });
                            setPayAmount(payable);
                            setPayMethod('Bank/Card');
                            setPaySyncCashbook(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          Pay
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditStaff(s)}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                          aria-label="Edit staff"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {!role?.isSystem && (
                          <button
                            type="button"
                            onClick={() => onDeleteStaff(s.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                            aria-label="Remove staff"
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
      </div>

      {/* Add/Edit Staff Modal */}
      {staffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingStaff ? 'Edit Staff Member' : 'Add Staff Member'}
              </h2>
              <button type="button" onClick={() => setStaffModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  type="text"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={sRoleId}
                    onChange={(e) => setSRoleId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {data.roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Active Pay Mode</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  {(['monthly', 'daily'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSPayMode(m)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        sPayMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {m === 'monthly' ? 'Monthly Salary' : 'Daily Wage'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Base (Rs.)</label>
                  <input
                    type="number"
                    min={0}
                    value={sBase}
                    onChange={(e) => setSBase(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Daily Wage (Rs./day)</label>
                  <input
                    type="number"
                    min={0}
                    value={sDaily}
                    onChange={(e) => setSDaily(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Weekly Off Days (default Saturday)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((wd) => {
                    const active = sWeeklyOff.includes(wd.index);
                    return (
                      <button
                        key={wd.index}
                        type="button"
                        onClick={() =>
                          setSWeeklyOff((prev) =>
                            prev.includes(wd.index)
                              ? prev.filter((x) => x !== wd.index)
                              : [...prev, wd.index].sort()
                          )
                        }
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {wd.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setStaffModalOpen(false)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">
                  Save Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Advance (Peski) or Salary Settlement Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {payTarget.mode === 'advance' ? 'Record Advance (Peski)' : 'Settle Salary Payment'}
              </h2>
              <button type="button" onClick={() => setPayTarget(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (payAmount > 0) {
                  if (payTarget.mode === 'advance') {
                    onLogAdvance(payTarget.staff.id, payAmount, payMethod, paySyncCashbook);
                  } else {
                    onSettleSalary(payTarget.staff.id, payAmount, payMethod, paySyncCashbook);
                  }
                }
                setPayTarget(null);
              }}
              className="p-6 space-y-4"
            >
              <div className="text-sm text-slate-700">
                Staff: <strong>{payTarget.staff.name}</strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Amount (Rs.)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="eSewa">eSewa</option>
                  <option value="Khalti">Khalti</option>
                  <option value="Bank/Card">Bank/Card</option>
                </select>
              </div>
              <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={paySyncCashbook}
                  onChange={(e) => setPaySyncCashbook(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700"
                />
                <span className="text-xs text-slate-700">Log automatically as a Cashbook expense</span>
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner-Only Manage Roles Modal */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md max-h-[88vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Manage Roles</h2>
                <p className="text-xs text-slate-500">Add, rename, or remove non-Owner roles with staff reassignment</p>
              </div>
              <button type="button" onClick={() => setRoleModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <form onSubmit={handleAddRoleSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g., Micro-soldering Specialist"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">
                  Add
                </button>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {data.roles.map((r) => {
                  const assignedCount = data.staff.filter((s) => s.roleId === r.id).length;
                  const isEditing = editingRoleId === r.id;
                  const isDeleting = deletingRoleId === r.id;

                  return (
                    <div key={r.id} className="px-4 py-3 bg-white">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editRoleName}
                            onChange={(e) => setEditRoleName(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editRoleName.trim()) onRenameRole(r.id, editRoleName.trim());
                              setEditingRoleId(null);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRoleId(null)}
                            className="px-2 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : isDeleting ? (
                        <div className="space-y-2">
                          <div className="text-xs text-red-700 font-medium">
                            Remove "{r.name}"? {assignedCount > 0 ? `Reassign ${assignedCount} staff member(s) to:` : 'No staff currently assigned.'}
                          </div>
                          {assignedCount > 0 && (
                            <select
                              value={reassignRoleId}
                              onChange={(e) => setReassignRoleId(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              {data.roles
                                .filter((opt) => opt.id !== r.id)
                                .map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                  </option>
                                ))}
                            </select>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRole(r.id, reassignRoleId);
                                setDeletingRoleId(null);
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRoleId(null)}
                              className="px-3 py-1.5 text-xs text-slate-700 bg-slate-100 rounded-md"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : credRoleId === r.id && onSaveRoleCredentials ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setCredError('');
                            setSavingCred(true);
                            try {
                              const res = await onSaveRoleCredentials(
                                r.id,
                                credUsername,
                                credPassword
                              );
                              if (res.ok) {
                                setCredRoleId(null);
                                setCredUsername('');
                                setCredPassword('');
                              } else {
                                setCredError(res.error || 'Could not save role login.');
                              }
                            } finally {
                              setSavingCred(false);
                            }
                          }}
                          className="space-y-2.5"
                        >
                          <div className="text-xs font-semibold text-slate-900">
                            Assign Role ID &amp; Password · {r.name}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Role ID / Username</label>
                              <input
                                type="text"
                                value={credUsername}
                                onChange={(e) => setCredUsername(e.target.value)}
                                placeholder={r.isSystem ? 'e.g. boss (or default admin/owner)' : 'e.g. technician_1'}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Password</label>
                              <input
                                type="password"
                                value={credPassword}
                                onChange={(e) => setCredPassword(e.target.value)}
                                placeholder={r.passwordHash || r.isSystem ? 'New password (optional)' : 'Password (min 4 chars)'}
                                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                              />
                            </div>
                          </div>
                          {credError && <p className="text-xs text-red-600">{credError}</p>}
                          <div className="flex justify-end gap-2">
                            {!r.isSystem && r.username && (
                              <button
                                type="button"
                                disabled={savingCred}
                                onClick={async () => {
                                  setSavingCred(true);
                                  try {
                                    const res = await onSaveRoleCredentials(r.id, '', '');
                                    if (res.ok) setCredRoleId(null);
                                    else setCredError(res.error || 'Could not clear login.');
                                  } finally {
                                    setSavingCred(false);
                                  }
                                }}
                                className="mr-auto text-xs text-red-600 hover:underline"
                              >
                                Remove Login
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCredRoleId(null);
                                setCredError('');
                              }}
                              className="px-2.5 py-1 text-xs text-slate-600 bg-slate-100 rounded-md"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingCred}
                              className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 rounded-md disabled:opacity-50"
                            >
                              {savingCred ? 'Saving...' : 'Save Role ID & Password'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium text-slate-900">
                              {r.name}
                              {r.isSystem && (
                                <span className="ml-2 text-[11px] text-slate-500 font-normal">Protected</span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {assignedCount} staff assigned
                              {r.username ? (
                                <span className="ml-1.5 text-slate-700 font-mono">
                                  · Role ID: @{r.username}
                                </span>
                              ) : !r.isSystem ? (
                                <span className="ml-1.5 text-amber-700 font-medium">
                                  · No Login ID
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {onSaveRoleCredentials && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCredRoleId(r.id);
                                  setCredUsername(r.username || '');
                                  setCredPassword('');
                                  setCredError('');
                                }}
                                title="Assign Role ID & Password"
                                aria-label="Assign Role ID & Password"
                                className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!r.isSystem && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRoleId(r.id);
                                    setEditRoleName(r.name);
                                  }}
                                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
                                  aria-label="Rename role"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const fallback = data.roles.find((x) => x.id !== r.id && !x.isSystem)?.id || 'role_owner';
                                    setDeletingRoleId(r.id);
                                    setReassignRoleId(fallback);
                                  }}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                                  aria-label="Remove role"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
