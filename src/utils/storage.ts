import { AppData, RestockLog } from '../types';

export const STORAGE_KEY = 'electrofix_pro_data_v1';

export function todayISO(): string {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffset).toISOString().slice(0, 10);
}

export function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}

export function nowTimestamp(): string {
  return new Date().toISOString();
}

export function genId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatNPR(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const isNeg = num < 0;
  const abs = Math.abs(num);
  // Standard grouping for NPR clarity
  const formatted = abs.toLocaleString('en-IN');
  return `${isNeg ? '-' : ''}Rs. ${formatted}`;
}

export function getRestockDue(log: RestockLog): number {
  if (typeof log.dueAmount === 'number') return Math.max(0, log.dueAmount);
  if (log.paymentMethod === 'Due') {
    const paid = typeof log.paidAmount === 'number' ? log.paidAmount : 0;
    return Math.max(0, log.totalCost - paid);
  }
  return 0;
}

export function getRestockPaid(log: RestockLog): number {
  if (typeof log.paidAmount === 'number') return Math.max(0, log.paidAmount);
  if (log.paymentMethod === 'Due') return 0;
  return log.totalCost;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = parseInt(parts[1], 10) - 1;
  return `${months[m] ?? parts[1]} ${parseInt(parts[2], 10)}, ${parts[0]}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function normalizeNepalPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('977')) return digits;
  if (digits.startsWith('0')) return `977${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('9')) return `977${digits}`;
  return digits;
}

export function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJSON(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function createSeedData(): AppData {
  const d0 = todayISO();
  const d1 = daysAgoISO(1);
  const d2 = daysAgoISO(2);
  const d3 = daysAgoISO(3);
  const d4 = daysAgoISO(4);
  const d5 = daysAgoISO(5);
  const d6 = daysAgoISO(6);

  return {
    settings: {
      shopName: 'ElectroFix Pro Mobile & Electronics',
      address: 'New Road, Gate No. 2, Kathmandu',
      phone: '98510-22440',
      warrantyDefault: '30-day warranty on replaced parts. Water damage and physical cracks void warranty.',
      ownerPin: '1234',
      googleAccountEmail: '',
      googleSheetsWebhookUrl: '',
    },
    roles: [
      { id: 'role_owner', name: 'Owner', isSystem: true },
      { id: 'role_sr_tech', name: 'Senior Technician' },
      { id: 'role_tech', name: 'Repair Technician' },
      { id: 'role_cashier', name: 'Front Desk & POS' },
    ],
    staff: [
      {
        id: 'st_1',
        name: 'Bikash Shrestha',
        phone: '9841234501',
        roleId: 'role_owner',
        payMode: 'monthly',
        baseSalary: 0,
        dailyWage: 0,
        weeklyOffDays: [6],
        advances: 0,
        paidAmount: 0,
        active: true,
        joinedDate: '2024-02-01',
      },
      {
        id: 'st_2',
        name: 'Suman Tamang',
        phone: '9860451120',
        roleId: 'role_sr_tech',
        payMode: 'monthly',
        baseSalary: 32000,
        dailyWage: 1250,
        weeklyOffDays: [6],
        advances: 5000,
        paidAmount: 0,
        active: true,
        joinedDate: '2024-06-15',
      },
      {
        id: 'st_3',
        name: 'Pratiksha Karki',
        phone: '9818339022',
        roleId: 'role_tech',
        payMode: 'daily',
        baseSalary: 24000,
        dailyWage: 950,
        weeklyOffDays: [6],
        advances: 2000,
        paidAmount: 0,
        active: true,
        joinedDate: '2025-01-10',
      },
      {
        id: 'st_4',
        name: 'Ramesh Adhikari',
        phone: '9849102288',
        roleId: 'role_cashier',
        payMode: 'monthly',
        baseSalary: 20000,
        dailyWage: 800,
        weeklyOffDays: [6],
        advances: 0,
        paidAmount: 0,
        active: true,
        joinedDate: '2025-03-04',
      },
    ],
    attendance: {
      st_2: {
        '2083-09-03': 'absent',
        '2083-09-08': 'half',
      },
      st_3: {
        '2083-09-02': 'leave',
        '2083-09-06': 'absent',
      },
    },
    categories: [
      { id: 'cat_disp', name: 'Displays & LCD', type: 'Repair Part' },
      { id: 'cat_batt', name: 'Batteries', type: 'Repair Part' },
      { id: 'cat_port', name: 'Charging & IC Parts', type: 'Repair Part' },
      { id: 'cat_chrg', name: 'Chargers & Cables', type: 'Retail Product' },
      { id: 'cat_acc', name: 'Cases & Tempered Glass', type: 'Retail Product' },
      { id: 'cat_audio', name: 'Audio & Earbuds', type: 'Retail Product' },
    ],
    products: [
      {
        id: 'p_1',
        sku: 'LCD-IP13',
        name: 'iPhone 13 OLED Display Assembly',
        categoryId: 'cat_disp',
        type: 'Repair Part',
        costPrice: 7800,
        sellPrice: 11500,
        stock: 4,
        lowStockThreshold: 3,
        supplier: 'Kathmandu Mobile Parts Hub',
        arrivalDate: d5,
      },
      {
        id: 'p_2',
        sku: 'LCD-RN12',
        name: 'Redmi Note 12 AMOLED Screen',
        categoryId: 'cat_disp',
        type: 'Repair Part',
        costPrice: 3600,
        sellPrice: 5400,
        stock: 2,
        lowStockThreshold: 4,
        supplier: 'Everest Spares Pvt. Ltd.',
        arrivalDate: d6,
      },
      {
        id: 'p_3',
        sku: 'BAT-IP12',
        name: 'iPhone 12 Original Cell Battery',
        categoryId: 'cat_batt',
        type: 'Repair Part',
        costPrice: 1450,
        sellPrice: 2800,
        stock: 2,
        lowStockThreshold: 5,
        supplier: 'Kathmandu Mobile Parts Hub',
        arrivalDate: d4,
      },
      {
        id: 'p_4',
        sku: 'BAT-A54',
        name: 'Samsung A54 Service Pack Battery',
        categoryId: 'cat_batt',
        type: 'Repair Part',
        costPrice: 1100,
        sellPrice: 2200,
        stock: 7,
        lowStockThreshold: 3,
        supplier: 'New Road Tech Supply',
        arrivalDate: d3,
      },
      {
        id: 'p_5',
        sku: 'PRT-USBC',
        name: 'Universal Type-C Sub-board Flex',
        categoryId: 'cat_port',
        type: 'Repair Part',
        costPrice: 280,
        sellPrice: 850,
        stock: 15,
        lowStockThreshold: 5,
        supplier: 'Everest Spares Pvt. Ltd.',
        arrivalDate: d2,
      },
      {
        id: 'p_6',
        sku: 'CHG-65W',
        name: '65W GaN Fast Charger (USB-C)',
        categoryId: 'cat_chrg',
        type: 'Retail Product',
        costPrice: 1350,
        sellPrice: 2450,
        stock: 9,
        lowStockThreshold: 4,
        supplier: 'Apex Gadget Distributors',
        arrivalDate: d1,
      },
      {
        id: 'p_7',
        sku: 'CBL-C2L',
        name: '20W Braided USB-C to Lightning Cable',
        categoryId: 'cat_chrg',
        type: 'Retail Product',
        costPrice: 280,
        sellPrice: 650,
        stock: 3,
        lowStockThreshold: 6,
        supplier: 'Apex Gadget Distributors',
        arrivalDate: d4,
      },
      {
        id: 'p_8',
        sku: 'ACC-TG15',
        name: '9D Privacy Tempered Glass (Assorted)',
        categoryId: 'cat_acc',
        type: 'Retail Product',
        costPrice: 85,
        sellPrice: 350,
        stock: 38,
        lowStockThreshold: 10,
        supplier: 'New Road Tech Supply',
        arrivalDate: d3,
      },
      {
        id: 'p_9',
        sku: 'AUD-TWS',
        name: 'Anker Soundcore R50i Earbuds',
        categoryId: 'cat_audio',
        type: 'Retail Product',
        costPrice: 2350,
        sellPrice: 3490,
        stock: 6,
        lowStockThreshold: 3,
        supplier: 'Apex Gadget Distributors',
        arrivalDate: d2,
      },
    ],
    suppliers: [
      {
        id: 'sup_1',
        name: 'Kathmandu Mobile Parts Hub',
        phone: '98412-11223',
        address: 'New Road, Kathmandu',
        createdAt: `${d6}T09:00:00.000Z`,
      },
      {
        id: 'sup_2',
        name: 'Everest Spares Pvt. Ltd.',
        phone: '98510-33445',
        address: 'Pako, Kathmandu',
        createdAt: `${d6}T09:15:00.000Z`,
      },
      {
        id: 'sup_3',
        name: 'New Road Tech Supply',
        phone: '98011-55667',
        address: 'Bishal Bazar Area, Kathmandu',
        createdAt: `${d6}T09:30:00.000Z`,
      },
      {
        id: 'sup_4',
        name: 'Apex Gadget Distributors',
        phone: '98511-77889',
        address: 'Putalisadak, Kathmandu',
        createdAt: `${d6}T09:45:00.000Z`,
      },
    ],
    restockLogs: [
      {
        id: 'rl_1',
        productId: 'p_6',
        productName: '65W GaN Fast Charger (USB-C)',
        quantityAdded: 10,
        unitCost: 1350,
        totalCost: 13500,
        supplier: 'Apex Gadget Distributors',
        arrivalDate: d1,
        loggedExpense: true,
        createdAt: `${d1}T10:15:00.000Z`,
      },
      {
        id: 'rl_2',
        productId: 'p_5',
        productName: 'Universal Type-C Sub-board Flex',
        quantityAdded: 20,
        unitCost: 280,
        totalCost: 5600,
        supplier: 'Everest Spares Pvt. Ltd.',
        arrivalDate: d2,
        loggedExpense: true,
        createdAt: `${d2}T14:20:00.000Z`,
      },
    ],
    repairs: [
      {
        id: 'rep_1',
        ticketNo: 'EF-1041',
        customerName: 'Aarav Gurung',
        customerPhone: '9841556677',
        deviceModel: 'iPhone 13 (Midnight)',
        imeiSerial: '356938035643809',
        issue: 'Cracked screen with green vertical lines after drop',
        technicianId: 'st_2',
        status: 'Ready for Pickup',
        partsUsed: [
          {
            productId: 'p_1',
            name: 'iPhone 13 OLED Display Assembly',
            qty: 1,
            unitPrice: 11500,
            unitCost: 7800,
          },
        ],
        laborCharge: 1500,
        deposit: 3000,
        warrantyNotes: '30 days touch & display warranty. No liquid damage.',
        createdAt: `${d1}T09:30:00.000Z`,
        updatedAt: `${d0}T08:15:00.000Z`,
      },
      {
        id: 'rep_2',
        ticketNo: 'EF-1042',
        customerName: 'Nisha Maharjan',
        customerPhone: '9808112299',
        deviceModel: 'Redmi Note 12 4G',
        imeiSerial: '864201054871234',
        issue: 'No display output; vibrates on power button',
        technicianId: 'st_3',
        status: 'Waiting for Parts',
        partsUsed: [],
        laborCharge: 900,
        deposit: 1000,
        warrantyNotes: '30-day parts warranty after fitting.',
        createdAt: `${d1}T13:10:00.000Z`,
        updatedAt: `${d1}T16:40:00.000Z`,
      },
      {
        id: 'rep_3',
        ticketNo: 'EF-1043',
        customerName: 'Dipesh Bhattarai',
        customerPhone: '9851188321',
        deviceModel: 'iPhone 12 (White)',
        imeiSerial: '353049110928374',
        issue: 'Battery health at 71%, drains quickly under mobile data',
        technicianId: 'st_2',
        status: 'In Progress',
        partsUsed: [
          {
            productId: 'p_3',
            name: 'iPhone 12 Original Cell Battery',
            qty: 1,
            unitPrice: 2800,
            unitCost: 1450,
          },
        ],
        laborCharge: 700,
        deposit: 0,
        warrantyNotes: '90-day battery replacement warranty.',
        createdAt: `${d0}T07:45:00.000Z`,
        updatedAt: `${d0}T08:50:00.000Z`,
      },
      {
        id: 'rep_4',
        ticketNo: 'EF-1044',
        customerName: 'Sunita Rai',
        customerPhone: '9861774320',
        deviceModel: 'Samsung Galaxy A54',
        imeiSerial: '358821049811220',
        issue: 'Charging port loose, only charges at an angle',
        technicianId: 'st_3',
        status: 'Pending',
        partsUsed: [
          {
            productId: 'p_5',
            name: 'Universal Type-C Sub-board Flex',
            qty: 1,
            unitPrice: 850,
            unitCost: 280,
          },
        ],
        laborCharge: 650,
        deposit: 500,
        warrantyNotes: '30-day charging port warranty.',
        createdAt: `${d0}T09:10:00.000Z`,
        updatedAt: `${d0}T09:10:00.000Z`,
      },
      {
        id: 'rep_5',
        ticketNo: 'EF-1039',
        customerName: 'Kiran Joshi',
        customerPhone: '9843990144',
        deviceModel: 'Samsung Galaxy A54',
        imeiSerial: '359901028374651',
        issue: 'Swollen back panel and weak battery backup',
        technicianId: 'st_2',
        status: 'Delivered',
        partsUsed: [
          {
            productId: 'p_4',
            name: 'Samsung A54 Service Pack Battery',
            qty: 1,
            unitPrice: 2200,
            unitCost: 1100,
          },
        ],
        laborCharge: 800,
        deposit: 0,
        warrantyNotes: '60-day battery warranty.',
        createdAt: `${d3}T10:00:00.000Z`,
        updatedAt: `${d2}T15:00:00.000Z`,
        deliveredAt: `${d2}T15:00:00.000Z`,
        posSaleId: 'sale_1',
      },
    ],
    sales: [
      {
        id: 'sale_1',
        invoiceNo: 'INV-2081',
        date: d2,
        createdAt: `${d2}T15:05:00.000Z`,
        customerName: 'Kiran Joshi',
        customerPhone: '9843990144',
        items: [
          {
            kind: 'repair',
            refId: 'rep_5',
            name: 'Repair EF-1039 · Samsung Galaxy A54',
            qty: 1,
            unitPrice: 3000,
            unitCost: 1100,
          },
        ],
        discount: 0,
        subtotal: 3000,
        total: 3000,
        paidAmount: 3000,
        dueAmount: 0,
        paymentMethod: 'eSewa',
        payments: [{ id: 'pay_1', amount: 3000, method: 'eSewa', date: d2 }],
        voided: false,
      },
      {
        id: 'sale_2',
        invoiceNo: 'INV-2082',
        date: d1,
        createdAt: `${d1}T16:20:00.000Z`,
        customerName: 'Roshan Shakya',
        customerPhone: '9803445512',
        items: [
          {
            kind: 'product',
            refId: 'p_9',
            name: 'Anker Soundcore R50i Earbuds',
            qty: 1,
            unitPrice: 3490,
            unitCost: 2350,
          },
          {
            kind: 'product',
            refId: 'p_8',
            name: '9D Privacy Tempered Glass (Assorted)',
            qty: 2,
            unitPrice: 350,
            unitCost: 85,
          },
        ],
        discount: 190,
        subtotal: 4190,
        total: 4000,
        paidAmount: 2500,
        dueAmount: 1500,
        paymentMethod: 'Khalti',
        payments: [{ id: 'pay_2', amount: 2500, method: 'Khalti', date: d1, note: 'Partial payment (Udhar due)' }],
        voided: false,
      },
      {
        id: 'sale_3',
        invoiceNo: 'INV-2083',
        date: d0,
        createdAt: `${d0}T08:40:00.000Z`,
        customerName: 'Walk-in Customer',
        customerPhone: '',
        items: [
          {
            kind: 'product',
            refId: 'p_6',
            name: '65W GaN Fast Charger (USB-C)',
            qty: 2,
            unitPrice: 2450,
            unitCost: 1350,
          },
          {
            kind: 'product',
            refId: 'p_7',
            name: '20W Braided USB-C to Lightning Cable',
            qty: 2,
            unitPrice: 650,
            unitCost: 280,
          },
        ],
        discount: 200,
        subtotal: 6200,
        total: 6000,
        paidAmount: 6000,
        dueAmount: 0,
        paymentMethod: 'Cash',
        payments: [{ id: 'pay_3', amount: 6000, method: 'Cash', date: d0 }],
        voided: false,
      },
    ],
    cashbook: [
      { id: 'cb_1', date: d6, createdAt: `${d6}T18:00:00.000Z`, type: 'Income', category: 'Repair & Sales', description: 'Daily counter sales & screen jobs', amount: 9400, method: 'Cash', refType: 'manual' },
      { id: 'cb_2', date: d6, createdAt: `${d6}T19:00:00.000Z`, type: 'Expense', category: 'Utilities', description: 'Electricity & Fiber internet bill', amount: 3200, method: 'eSewa', refType: 'manual' },
      { id: 'cb_3', date: d5, createdAt: `${d5}T17:30:00.000Z`, type: 'Income', category: 'Repair & Sales', description: 'Mobile display replacement & accessories', amount: 14200, method: 'Bank/Card', refType: 'manual' },
      { id: 'cb_4', date: d5, createdAt: `${d5}T14:00:00.000Z`, type: 'Expense', category: 'Rent & Shop', description: 'Shop maintenance & consumables', amount: 4500, method: 'Cash', refType: 'manual' },
      { id: 'cb_5', date: d4, createdAt: `${d4}T18:10:00.000Z`, type: 'Income', category: 'Repair & Sales', description: 'POS retail accessories', amount: 6800, method: 'Khalti', refType: 'manual' },
      { id: 'cb_6', date: d3, createdAt: `${d3}T16:40:00.000Z`, type: 'Income', category: 'Repair & Sales', description: 'Battery replacements & tempered glass', amount: 11500, method: 'Cash', refType: 'manual' },
      { id: 'cb_7', date: d3, createdAt: `${d3}T12:15:00.000Z`, type: 'Expense', category: 'Staff Advance', description: 'Peski advance to Suman Tamang', amount: 5000, method: 'Cash', refType: 'salary_advance' },
      { id: 'cb_8', date: d2, createdAt: `${d2}T15:05:00.000Z`, type: 'Income', category: 'POS Sale', description: 'INV-2081 — Kiran Joshi', amount: 3000, method: 'eSewa', refType: 'sale', refId: 'sale_1' },
      { id: 'cb_9', date: d2, createdAt: `${d2}T14:20:00.000Z`, type: 'Expense', category: 'Stock Restock', description: 'Restock Universal Type-C Sub-board Flex (20 pcs)', amount: 5600, method: 'Cash', refType: 'restock', refId: 'rl_2' },
      { id: 'cb_10', date: d1, createdAt: `${d1}T16:20:00.000Z`, type: 'Income', category: 'POS Sale', description: 'INV-2082 — Roshan Shakya (Partial)', amount: 2500, method: 'Khalti', refType: 'sale', refId: 'sale_2' },
      { id: 'cb_11', date: d1, createdAt: `${d1}T10:15:00.000Z`, type: 'Expense', category: 'Stock Restock', description: 'Restock 65W GaN Fast Charger (10 pcs)', amount: 13500, method: 'Bank/Card', refType: 'restock', refId: 'rl_1' },
      { id: 'cb_12', date: d0, createdAt: `${d0}T08:40:00.000Z`, type: 'Income', category: 'POS Sale', description: 'INV-2083 — Walk-in Customer', amount: 6000, method: 'Cash', refType: 'sale', refId: 'sale_3' },
      { id: 'cb_13', date: d0, createdAt: `${d0}T09:15:00.000Z`, type: 'Expense', category: 'Tea & Snacks', description: 'Morning tea & soldering flux tube', amount: 650, method: 'Cash', refType: 'manual' },
    ],
    customMenus: [
      {
        id: 'menu_policy',
        label: 'Warranty & Policy',
        iconName: 'FileText',
        type: 'custom_page',
        visibleTo: 'all',
        content: `ElectroFix Pro Shop Policy & Warranty Guidelines

1. 30-Day Replaced Parts Warranty:
• Covers manufacturing defects and touchscreen responsiveness on fitted displays.
• Physical cracks, liquid/water damage, internal LCD bleeding from pressure, and broken warranty seals void all warranty coverage.

2. Diagnostic & Repair Intake:
• Always record IMEI/Serial number and verify passcode before technician check-in.
• High-value board repairs require upfront parts deposit.
• Uncollected devices after 90 days of completion are subject to disposal under shop storage terms.

3. Customer Counter Conduct:
• Verify device testing (cameras, microphone, speaker, charging, touch) in front of the customer before handover.`,
        createdAt: `${d0}T08:00:00.000Z`,
      },
    ],
    backupLogs: [
      {
        id: 'bk_1',
        timestamp: `${d1}T18:30:00.000Z`,
        type: 'JSON Export',
        detail: 'Initial workspace snapshot saved locally',
        status: 'Success',
      },
    ],
    auditLogs: [
      {
        id: 'au_1',
        timestamp: `${d0}T08:00:00.000Z`,
        action: 'Workspace Initialized',
        detail: 'ElectroFix Pro loaded with sample shop data (NPR).',
      },
    ],
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const seed = createSeedData();
    return {
      settings: { ...seed.settings, ...(parsed.settings ?? {}) },
      categories: Array.isArray(parsed.categories) ? parsed.categories : seed.categories,
      products: (Array.isArray(parsed.products) ? parsed.products : seed.products).map((p, idx) => ({
        ...p,
        sku: p.sku && String(p.sku).trim() ? String(p.sku).trim() : `PRD-${1000 + idx}`,
      })),
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      restockLogs: Array.isArray(parsed.restockLogs) ? parsed.restockLogs : [],
      repairs: Array.isArray(parsed.repairs) ? parsed.repairs : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      cashbook: Array.isArray(parsed.cashbook) ? parsed.cashbook : [],
      roles: Array.isArray(parsed.roles) && parsed.roles.length > 0 ? parsed.roles : seed.roles,
      staff: (Array.isArray(parsed.staff) ? parsed.staff : seed.staff).map((s) => ({
        ...s,
        payMode: s.payMode === 'daily' ? 'daily' : 'monthly',
        dailyWage:
          typeof s.dailyWage === 'number' && Number.isFinite(s.dailyWage)
            ? s.dailyWage
            : Math.round((s.baseSalary || 0) / 26),
        weeklyOffDays:
          Array.isArray(s.weeklyOffDays) && s.weeklyOffDays.length >= 0
            ? s.weeklyOffDays
            : [6],
        commissionPerRepair: 0,
      })),
      attendance:
        parsed.attendance && typeof parsed.attendance === 'object'
          ? parsed.attendance
          : seed.attendance,
      customMenus: Array.isArray(parsed.customMenus) ? parsed.customMenus : seed.customMenus,
      backupLogs: Array.isArray(parsed.backupLogs) ? parsed.backupLogs : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createSeedData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed to save to localStorage:', err);
  }
}
