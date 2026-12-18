export function formatKES(amount: number, showDecimals = false): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: showDecimals ? 2 : Math.abs(num % 1) > 0.001 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(num));
  return `${num < 0 ? "-" : ""}KES ${formatted}`;
}

export function formatNumber(value: number, decimals = 0): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatPercent(value: number, decimals = 1): string {
  const num = Number.isFinite(value) ? value : 0;
  return `${num.toFixed(decimals)}%`;
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const clean = dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const clean = dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr;
  const d = new Date(clean);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysBetween(startDateStr: string, endDateStr = todayISO()): number {
  const s = new Date(startDateStr.length === 10 ? `${startDateStr}T00:00:00` : startDateStr);
  const e = new Date(endDateStr.length === 10 ? `${endDateStr}T00:00:00` : endDateStr);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return Math.max(0, Math.floor((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)));
}

export function isOverdueDate(dueDate: string | null | undefined, balance: number): boolean {
  if (!dueDate || balance <= 0.01) return false;
  return dueDate < todayISO();
}

export function getAgingBucket(daysOutstanding: number): string {
  if (daysOutstanding <= 30) return "0–30 days";
  if (daysOutstanding <= 60) return "31–60 days";
  if (daysOutstanding <= 90) return "61–90 days";
  if (daysOutstanding <= 120) return "91–120 days";
  return "120+ days";
}
