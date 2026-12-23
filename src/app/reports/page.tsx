'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FileSpreadsheet,
  Download,
  Calendar,
  Lock,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import type { DailyReportRow, SummaryReportRow } from '@/lib/reports';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfMonthIso(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export default function ReportsPage() {
  const { user, t, locale } = useApp();
  const isAdmin = user?.role === 'admin';

  const [fromDate, setFromDate] = useState(startOfMonthIso);
  const [toDate, setToDate] = useState(todayIsoDate);
  const [tab, setTab] = useState<'summary' | 'daily'>('summary');
  const [summary, setSummary] = useState<SummaryReportRow[]>([]);
  const [daily, setDaily] = useState<DailyReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const loadReport = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/reports/data?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}&lang=${locale}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        setSummary(data.summary || []);
        setDaily(data.daily || []);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin, fromDate, toDate, locale]);

  useEffect(() => {
    if (user && isAdmin) {
      loadReport();
    }
  }, [user, isAdmin, loadReport]);

  const handleDownload = async () => {
    if (!isAdmin) return;
    setDownloading(true);
    try {
      const url = `/api/reports/export?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}&lang=${locale}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `office-crm-report-${fromDate}_${toDate}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <FileSpreadsheet className="h-7 w-7 text-emerald-400" />
              {t.reports.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.reports.subtitle}</p>
          </div>

          {isAdmin && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 shadow-lg shadow-emerald-500/25 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {downloading ? t.reports.downloading : t.reports.downloadExcel}
            </motion.button>
          )}
        </div>

        {!isAdmin ? (
          <div className="flex items-center gap-2.5 text-sm text-slate-300 glass-panel rounded-2xl p-5 border-amber-400/25">
            <Lock className="h-5 w-5 text-amber-400 shrink-0" />
            <span>{t.reports.adminOnlyNote}</span>
          </div>
        ) : (
          <>
            {/* Date Picker Bar */}
            <div className="glass-panel rounded-3xl p-5 flex flex-col xl:flex-row xl:items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    {t.reports.dateFrom}
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="pl-9 pr-3 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    {t.reports.dateTo}
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="pl-9 pr-3 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const td = todayIsoDate();
                    setFromDate(td);
                    setToDate(td);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900/70 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
                >
                  {t.reports.presetToday}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFromDate(shiftDaysIso(-6));
                    setToDate(todayIsoDate());
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900/70 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
                >
                  {t.reports.preset7Days}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFromDate(startOfMonthIso());
                    setToDate(todayIsoDate());
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900/70 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
                >
                  {t.reports.presetMonth}
                </button>
              </div>
            </div>

            {/* Sheet tabs */}
            <div className="flex items-center gap-2">
              {(['summary', 'daily'] as const).map((key) => {
                const active = tab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`relative px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-slate-400 bg-slate-900/60 border border-white/10 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="report-tab-pill"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-md shadow-indigo-500/25"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10">
                      {key === 'summary' ? t.reports.tabSummary : t.reports.tabDaily}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Preview Table */}
            <div className="glass-panel rounded-3xl overflow-hidden">
              {loading ? (
                <div className="p-10 text-center text-sm text-slate-400">...</div>
              ) : tab === 'summary' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                        <th className="py-3.5 px-6">{t.reports.colEmployee}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colDaysWorked}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colLateCount}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colInOffice}</th>
                        <th className="py-3.5 px-6 text-center">{t.reports.colOutOfOffice}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {summary.map((row) => (
                        <tr key={row.employeeId} className="hover:bg-white/[0.03]">
                          <td className="py-3.5 px-6 font-medium text-white">
                            {row.employeeName}
                          </td>
                          <td className="py-3.5 px-4 text-center text-slate-200">
                            {row.daysWorked}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                row.lateCount > 0
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {row.lateCount}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center text-emerald-300 font-medium">
                            {row.inOfficeText}
                          </td>
                          <td className="py-3.5 px-6 text-center text-amber-300 font-medium">
                            {row.outOfOfficeText}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : daily.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  {t.reports.emptyDaily}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                        <th className="py-3.5 px-5">{t.reports.colDate}</th>
                        <th className="py-3.5 px-4">{t.reports.colEmployee}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colCheckIn}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colCheckOut}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colLateMinutes}</th>
                        <th className="py-3.5 px-4 text-center">{t.reports.colInOffice}</th>
                        <th className="py-3.5 px-5 text-center">{t.reports.colOutOfOffice}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {daily.map((row) => (
                        <tr
                          key={`${row.employeeId}-${row.workDate}`}
                          className="hover:bg-white/[0.03]"
                        >
                          <td className="py-3.5 px-5 font-mono text-xs text-slate-300">
                            {row.workDate}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-white">
                            {row.employeeName}
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono text-xs text-white">
                            {row.checkInTime}
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono text-xs text-cyan-300">
                            {row.checkOutTime}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                row.lateMinutes > 0
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {row.lateMinutes}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center text-emerald-300 font-medium">
                            {row.inOfficeText}
                          </td>
                          <td className="py-3.5 px-5 text-center text-amber-300 font-medium">
                            {row.outOfOfficeText}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
