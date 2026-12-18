"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatKES } from "@/lib/format";

const PIE_COLORS = ["#0f2942", "#1b5e8a", "#059669", "#d97706", "#64748b", "#7c3aed"];

function compactKES(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}k`;
  return String(val);
}

export function MonthlyCashflowChart({
  data,
}: {
  data: { month: string; label: string; sales: number; profit: number; collections: number }[];
}) {
  return (
    <div className="h-[290px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
          <YAxis
            tickFormatter={compactKES}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            formatter={(value: unknown, name: unknown) => [formatKES(Number(value ?? 0)), String(name ?? "")]}
            contentStyle={{
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              boxShadow: "0 4px 12px rgba(15,41,66,0.08)",
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar dataKey="sales" name="Sales (excl. VAT)" fill="#0f2942" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="collections" name="Payments Received" fill="#1b5e8a" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="profit" name="Gross Profit" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AgingChart({
  data,
}: {
  data: { bucket: string; amount: number; count: number }[];
}) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={compactKES}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="bucket"
            tick={{ fontSize: 11, fill: "#475569" }}
            axisLine={false}
            tickLine={false}
            width={78}
          />
          <Tooltip
            formatter={(value: unknown) => [formatKES(Number(value ?? 0)), "Outstanding"]}
            contentStyle={{
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              fontSize: 12,
            }}
          />
          <Bar dataKey="amount" radius={[0, 5, 5, 0]} barSize={20}>
            {data.map((entry, idx) => (
              <Cell
                key={entry.bucket}
                fill={idx >= 3 ? "#e11d48" : idx === 2 ? "#d97706" : idx === 1 ? "#1b5e8a" : "#0f2942"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StockCategoryChart({
  data,
}: {
  data: { category: string; value: number; qty: number }[];
}) {
  return (
    <div className="h-[240px] w-full flex flex-col sm:flex-row items-center gap-4">
      <div className="h-[210px] w-full sm:w-1/2">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="category"
              cx="50%"
              cy="50%"
              innerRadius={52}
              outerRadius={82}
              paddingAngle={2}
            >
              {data.map((entry, index) => (
                <Cell key={entry.category} fill={PIE_COLORS[index % PIE_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: unknown) => [formatKES(Number(value ?? 0)), "Stock Value"]}
              contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="w-full sm:w-1/2 space-y-2 text-xs">
        {data.map((item, idx) => (
          <div key={item.category} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
              />
              <span className="truncate font-medium text-slate-700">{item.category}</span>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="font-semibold text-slate-900">{formatKES(item.value)}</div>
              <div className="text-[10px] text-slate-400">{item.qty.toLocaleString()} pcs</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
