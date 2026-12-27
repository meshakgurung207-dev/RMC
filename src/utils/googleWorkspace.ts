import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppData } from '../types';
import { getRestockDue, getRestockPaid } from './storage';
import { buildCategoryMap, getProductCategoryDisplay } from './categories';

/** Exact Workspace OAuth scopes enabled for Google Drive & Google Sheets */
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Keep access token strictly in JS memory — never store in localStorage or sessionStorage.
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Google session expired. Please sign in with Google again.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

export interface SheetPreviewData {
  sheetTitle: string;
  rows: string[][];
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google access token from sign-in.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleCurrentUser(): User | null {
  return auth.currentUser;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

async function googleFetchJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new GoogleAuthExpiredError();
  }

  if (!res.ok) {
    let errText = `Google API request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) errText = String(errBody.error.message);
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(errText);
  }

  return (await res.json()) as T;
}

export async function listSpreadsheets(token: string): Promise<DriveSpreadsheetFile[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });
  const data = await googleFetchJson<{ files?: DriveSpreadsheetFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  return Array.isArray(data.files) ? data.files : [];
}

export async function getSpreadsheetMeta(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const params = new URLSearchParams({
    fields: 'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title',
  });
  const data = await googleFetchJson<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`, token);

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitles: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function createShopSpreadsheet(
  token: string,
  title: string
): Promise<SpreadsheetMeta> {
  const body = {
    properties: { title: title.trim() || 'ElectroFix Pro Backup' },
    sheets: [
      { properties: { title: 'Repairs' } },
      { properties: { title: 'Inventory' } },
      { properties: { title: 'Sales' } },
      { properties: { title: 'Cashbook' } },
      { properties: { title: 'Staff' } },
    ],
  };

  const data = await googleFetchJson<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets || []).map((s) => s.properties?.title || '').filter(Boolean),
  };
}

export async function readSheetPreview(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  maxRows = 15
): Promise<SheetPreviewData> {
  const safeRange = `'${sheetTitle.replace(/'/g, "''")}'!A1:Z${maxRows}`;
  const data = await googleFetchJson<{ values?: (string | number | boolean)[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(safeRange)}`,
    token
  );
  const rows = Array.isArray(data.values)
    ? data.values.map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : String(cell))))
    : [];
  return { sheetTitle, rows };
}

function buildSyncTabs(
  data: AppData,
  ownerUnlocked: boolean
): { title: string; values: (string | number)[][] }[] {
  const catObjMap = buildCategoryMap(data.categories);

  const repairsRows: (string | number)[][] = [
    ['Ticket No', 'Date', 'Customer', 'Phone', 'Device', 'IMEI', 'Issue', 'Status', 'Labor (NPR)', 'Deposit (NPR)'],
    ...data.repairs.map((r) => [
      r.ticketNo,
      r.createdAt.slice(0, 10),
      r.customerName,
      r.customerPhone,
      r.deviceModel,
      r.imeiSerial,
      r.issue,
      r.status,
      r.laborCharge,
      r.deposit,
    ]),
  ];

  const inventoryRows: (string | number)[][] = [
    ownerUnlocked
      ? ['SKU', 'Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Cost Price (NPR)', 'Sell Price (NPR)', 'Supplier', 'Date Arrived']
      : ['SKU', 'Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Sell Price (NPR)', 'Date Arrived'],
    ...data.products.map((p) => {
      const { rootName: catName, subPath: subName } = getProductCategoryDisplay(p, catObjMap);
      return ownerUnlocked
        ? [p.sku, p.name, catName, subName, p.type, p.stock, p.lowStockThreshold, p.costPrice, p.sellPrice, p.supplier, p.arrivalDate]
        : [p.sku, p.name, catName, subName, p.type, p.stock, p.lowStockThreshold, p.sellPrice, p.arrivalDate];
    }),
  ];

  const salesRows: (string | number)[][] = [
    ['Invoice No', 'Date', 'Customer', 'Phone', 'Description', 'Method', 'Total (NPR)', 'Paid (NPR)', 'Due (NPR)', 'Voided'],
    ...data.sales.map((s) => [
      s.invoiceNo,
      s.date,
      s.customerName,
      s.customerPhone,
      s.description || '',
      s.paymentMethod,
      s.total,
      s.paidAmount,
      s.dueAmount,
      s.voided ? 'Yes' : 'No',
    ]),
  ];

  const visibleCash = ownerUnlocked
    ? data.cashbook
    : data.cashbook.filter((c) => c.type === 'Income');
  const cashbookRows: (string | number)[][] = [
    ['Date', 'Type', 'Category', 'Description', 'Method', 'Amount (NPR)'],
    ...visibleCash.map((c) => [c.date, c.type, c.category, c.description, c.method, c.amount]),
  ];

  const tabs: { title: string; values: (string | number)[][] }[] = [
    { title: 'Repairs', values: repairsRows },
    { title: 'Inventory', values: inventoryRows },
    { title: 'Sales', values: salesRows },
    { title: 'Cashbook', values: cashbookRows },
  ];

  if (ownerUnlocked) {
    const restockRows: (string | number)[][] = [
      ['Date Arrived', 'Item', 'Supplier', 'Qty Added', 'Unit Cost (NPR)', 'Total Cost (NPR)', 'Paid (NPR)', 'Due (NPR)', 'Notes'],
      ...data.restockLogs.map((l) => [
        l.arrivalDate,
        l.productName,
        l.supplier,
        l.quantityAdded,
        l.unitCost,
        l.totalCost,
        getRestockPaid(l),
        getRestockDue(l),
        l.notes || '',
      ]),
    ];

    const roleMap = Object.fromEntries(data.roles.map((r) => [r.id, r.name]));
    const staffRows: (string | number)[][] = [
      ['Name', 'Phone', 'Role', 'Pay Mode', 'Monthly Base (NPR)', 'Daily Wage (NPR)', 'Advances (NPR)', 'Paid (NPR)'],
      ...data.staff.map((s) => [
        s.name,
        s.phone,
        roleMap[s.roleId] || 'Staff',
        s.payMode,
        s.baseSalary,
        s.dailyWage,
        s.advances,
        s.paidAmount,
      ]),
    ];

    tabs.push({ title: 'Restocks', values: restockRows });
    tabs.push({ title: 'Staff', values: staffRows });
  }

  return tabs;
}

export async function syncAppDataToSpreadsheet(
  token: string,
  spreadsheetId: string,
  data: AppData,
  ownerUnlocked: boolean
): Promise<SpreadsheetMeta> {
  const meta = await getSpreadsheetMeta(token, spreadsheetId);
  const tabs = buildSyncTabs(data, ownerUnlocked);
  const existingSet = new Set(meta.sheetTitles);

  const missingTabs = tabs.filter((t) => !existingSet.has(t.title));
  if (missingTabs.length > 0) {
    await googleFetchJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: { properties: { title: t.title } },
          })),
        }),
      }
    );
  }

  // Clear existing ranges in target tabs before writing fresh rows
  await googleFetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ranges: tabs.map((t) => `'${t.title}'!A:Z`),
      }),
    }
  );

  // Batch write all tabs cleanly
  await googleFetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabs.map((t) => ({
          range: `'${t.title}'!A1`,
          values: t.values,
        })),
      }),
    }
  );

  return getSpreadsheetMeta(token, spreadsheetId);
}
