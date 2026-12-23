'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Users,
  Building2,
  ClipboardList,
  MapPin,
  ArrowRight,
  Calendar,
  UserCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Monitor,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import { TashkentMap } from '@/components/TashkentMap';
import { OfficeMiniMap } from '@/components/OfficeMiniMap';
import type {
  ClientItem,
  EmployeeAttendanceSummary,
  RequestItem,
  SafeEmployee,
} from '@/lib/db';
import { formatTimeInTashkent } from '@/lib/attendance';

const STATUS_BADGE: Record<string, string> = {
  new: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  assigned: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
  in_progress: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  done: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
};

export default function DashboardPage() {
  const { user, t } = useApp();
  const [employees, setEmployees] = useState<SafeEmployee[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [isPastGrace, setIsPastGrace] = useState(false);
  const [serverTime, setServerTime] = useState('');
  const [missingCheckIn, setMissingCheckIn] = useState<EmployeeAttendanceSummary[]>([]);
  const [employeesAttendance, setEmployeesAttendance] = useState<EmployeeAttendanceSummary[]>([]);

  useEffect(() => {
    async function load() {
      const [empRes, cliRes, reqRes, attRes] = await Promise.all([
        fetch('/api/employees', { cache: 'no-store' }),
        fetch('/api/clients', { cache: 'no-store' }),
        fetch('/api/requests', { cache: 'no-store' }),
        fetch('/api/attendance/today', { cache: 'no-store' }),
      ]);
      if (empRes.ok) setEmployees((await empRes.json()).employees || []);
      if (cliRes.ok) setClients((await cliRes.json()).clients || []);
      if (reqRes.ok) setRequests((await reqRes.json()).requests || []);
      if (attRes.ok) {
        const att = await attRes.json();
        setIsPastGrace(Boolean(att.isPastGrace));
        setServerTime(att.serverTime || '');
        setMissingCheckIn(att.missingCheckIn || []);
        setEmployeesAttendance(att.employeesAttendance || []);
      }
    }
    if (user) load();
  }, [user]);

  const inOfficeCount = employees.filter((e) => e.status === 'in_office').length;
  const activeRequestsCount = requests.filter((r) => r.status !== 'done').length;

  const stats = [
    {
      label: t.dashboard.totalEmployees,
      value: employees.length,
      icon: Users,
      gradient: 'from-indigo-500 to-violet-500',
      href: '/employees',
    },
    {
      label: t.dashboard.inOffice,
      value: inOfficeCount,
      icon: UserCheck,
      gradient: 'from-emerald-500 to-teal-400',
      href: '/employees',
    },
    {
      label: t.dashboard.totalClients,
      value: clients.length,
      icon: Building2,
      gradient: 'from-cyan-500 to-sky-500',
      href: '/clients',
    },
    {
      label: t.dashboard.activeRequests,
      value: activeRequestsCount,
      icon: ClipboardList,
      gradient: 'from-amber-500 to-orange-500',
      href: '/requests',
    },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {t.dashboard.welcome} <span className="text-cyan-300">{user?.fullName}</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.dashboard.subtitle}</p>
        </div>

        {/* Admin Alert: Employees who have not checked in after 09:05 */}
        {user?.role === 'admin' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-3xl p-5 border ${
              missingCheckIn.length === 0
                ? 'glass-panel border-emerald-400/25'
                : isPastGrace
                  ? 'bg-rose-500/10 border-rose-400/35 backdrop-blur-xl shadow-xl shadow-rose-950/20'
                  : 'glass-panel border-amber-400/25'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                {missingCheckIn.length === 0 ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle
                    className={`h-5 w-5 shrink-0 ${
                      isPastGrace ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  />
                )}
                <h2 className="text-base font-semibold text-white">
                  {missingCheckIn.length === 0
                    ? t.attendance.allCheckedIn
                    : isPastGrace
                      ? t.attendance.missingTitle
                      : t.attendance.waitingTitle}
                </h2>
              </div>
              {serverTime && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-300 bg-slate-900/60 px-3 py-1 rounded-full border border-white/10">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  {t.attendance.currentTime}: {serverTime}
                </span>
              )}
            </div>

            {missingCheckIn.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {missingCheckIn.map((emp) => (
                  <div
                    key={emp.id}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs"
                  >
                    <span className="font-semibold text-white">{emp.fullName}</span>
                    <span className="text-slate-400">({emp.position})</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.06] text-cyan-300">
                      <Monitor className="h-3 w-3" />
                      {emp.deskCode}
                      {emp.computerCode ? ` / ${emp.computerCode}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {stats.map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
                whileHover={{ y: -3 }}
              >
                <Link
                  href={stat.href}
                  className="block glass-card rounded-2xl p-5 hover:border-white/25 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400">
                      {stat.label}
                    </span>
                    <div
                      className={`h-9 w-9 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center shadow-lg`}
                    >
                      <Icon className="h-4 w-4 text-white" />
                    </div>
                  </div>
                  <div className="mt-4 text-3xl font-bold text-white">{stat.value}</div>
                </Link>
              </motion.div>
            );
          })}
        </div>

        {/* Admin Mini-Map of the Office (updates every 3s, in_office employees only) */}
        {user?.role === 'admin' && <OfficeMiniMap />}

        {/* Admin Today's Attendance Table */}
        {user?.role === 'admin' && employeesAttendance.length > 0 && (
          <div className="glass-panel rounded-3xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-cyan-400" />
                {t.attendance.todayTableTitle}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-6">{t.attendance.colEmployee}</th>
                    <th className="py-3 px-4">{t.attendance.colDesk}</th>
                    <th className="py-3 px-4">{t.attendance.colCheckIn}</th>
                    <th className="py-3 px-4">{t.attendance.colCheckOut}</th>
                    <th className="py-3 px-6">{t.attendance.colResult}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {employeesAttendance.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">{row.fullName}</div>
                        <div className="text-xs text-slate-400">{row.position}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        {row.deskCode}
                        {row.computerCode ? ` / ${row.computerCode}` : ''}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        {formatTimeInTashkent(row.checkInAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-cyan-300">
                        {formatTimeInTashkent(row.checkOutAt)}
                      </td>
                      <td className="py-3 px-6">
                        {!row.checkInAt ? (
                          <span className="inline-flex text-xs font-medium px-2.5 py-1 rounded-full border bg-rose-500/15 text-rose-300 border-rose-400/30">
                            {t.attendance.notCheckedIn}
                          </span>
                        ) : row.isLate ? (
                          <span className="inline-flex text-xs font-medium px-2.5 py-1 rounded-full border bg-amber-500/15 text-amber-300 border-amber-400/30">
                            {t.attendance.lateBadge}: +{row.lateMinutes} {t.attendance.minutesShort}
                          </span>
                        ) : (
                          <span className="inline-flex text-xs font-medium px-2.5 py-1 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-400/30">
                            {t.attendance.onTime}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Recent requests */}
          <div className="xl:col-span-3 glass-panel rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white">
                {t.dashboard.recentRequests}
              </h2>
              <Link
                href="/requests"
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
              >
                {t.dashboard.openAll}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {requests.slice(0, 5).map((req) => (
                <div
                  key={req.id}
                  className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-white">
                        {req.clientName}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                          STATUS_BADGE[req.status]
                        }`}
                      >
                        {t.requestStatus[req.status]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                      {req.description}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 text-xs text-slate-400 shrink-0">
                    <span className="text-slate-200 font-medium">
                      {req.assigneeName || t.dashboard.unassigned}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {req.dueDate}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tashkent clients map */}
          <div className="xl:col-span-2 glass-panel rounded-3xl p-5 sm:p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 text-cyan-400" />
                {t.dashboard.tashkentMap}
              </h2>
              <Link
                href="/clients"
                className="text-xs text-cyan-300 hover:text-cyan-200"
              >
                {t.dashboard.openAll}
              </Link>
            </div>
            <div className="flex-1 min-h-[300px]">
              <TashkentMap
                heightClass="h-full min-h-[300px]"
                markers={clients.map((c) => ({
                  id: c.id,
                  title: c.name,
                  subtitle: c.address,
                  detail: c.phone,
                  lat: c.lat,
                  lng: c.lng,
                }))}
              />
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
