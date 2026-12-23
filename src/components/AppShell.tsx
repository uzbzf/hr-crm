'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  MapPin,
  Radio,
  Map,
  Navigation,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  ShieldCheck,
  UserCheck,
  Sparkles,
  Monitor,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Power,
} from 'lucide-react';
import { useApp } from './AppProvider';
import type { AttendanceRecord } from '@/lib/db';
import { formatTimeInTashkent } from '@/lib/attendance';

export function LanguageSwitcher() {
  const { locale, setLocale } = useApp();
  return (
    <div className="inline-flex items-center rounded-xl bg-slate-900/80 p-1 border border-white/10">
      {(['ru', 'uz'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => setLocale(lang)}
          className={`relative px-3 py-1 text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer ${
            locale === lang ? 'text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {locale === lang && (
            <motion.span
              layoutId="lang-pill"
              className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25"
              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
            />
          )}
          <span className="relative z-10">{lang}</span>
        </button>
      ))}
    </div>
  );
}

interface AttendanceState {
  loaded: boolean;
  today: AttendanceRecord | null;
  assignedDesk: { deskCode: string; computerCode: string | null };
  serverTime: string;
  isPastGrace: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loadingUser, setUser, refreshUser, t } = useApp();
  const pathname = usePathname();
  const router = useRouter();

  const [attendance, setAttendance] = useState<AttendanceState>({
    loaded: false,
    today: null,
    assignedDesk: { deskCode: '', computerCode: null },
    serverTime: '',
    isPastGrace: false,
  });
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);

  const loadAttendance = useCallback(async () => {
    try {
      const res = await fetch('/api/attendance/today', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAttendance({
          loaded: true,
          today: data.today || null,
          assignedDesk: data.assignedDesk || { deskCode: '', computerCode: null },
          serverTime: data.serverTime || '',
          isPastGrace: Boolean(data.isPastGrace),
        });
      } else {
        setAttendance((prev) => ({ ...prev, loaded: true }));
      }
    } catch {
      setAttendance((prev) => ({ ...prev, loaded: true }));
    }
  }, []);

  useEffect(() => {
    if (!loadingUser && !user) {
      router.replace('/login');
    }
  }, [loadingUser, user, router]);

  useEffect(() => {
    if (user) {
      loadAttendance();
    }
  }, [user, loadAttendance]);

  // Real-time smartphone GPS tracking for dedicated employee (`gps_tracker`)
  // strictly between check-in and check-out (AGENTS.md rule), sent every 10 seconds.
  useEffect(() => {
    if (!user || user.login !== 'gps_tracker') return;
    const activeShift = Boolean(
      attendance.today?.checkInAt && !attendance.today?.checkOutAt && user.status !== 'off_work'
    );
    if (!activeShift || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let latestCoords: { lat: number; lng: number } | null = null;
    let lastSentAt = 0;

    const sendCoords = (lat: number, lng: number) => {
      lastSentAt = Date.now();
      fetch('/api/telemetry/position', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'gps',
          lat,
          lng,
        }),
      }).catch(() => {});
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        latestCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // Send immediately on first fix, then throttle to once every 10 seconds
        if (Date.now() - lastSentAt >= 10000) {
          sendCoords(latestCoords.lat, latestCoords.lng);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );

    const intervalId = setInterval(() => {
      if (latestCoords && Date.now() - lastSentAt >= 10000) {
        sendCoords(latestCoords.lat, latestCoords.lng);
      }
    }, 10000);

    return () => {
      clearInterval(intervalId);
      navigator.geolocation.clearWatch(watchId);
    };
  }, [user, attendance.today?.checkInAt, attendance.today?.checkOutAt]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.replace('/login');
  };

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      const res = await fetch('/api/attendance/check-in', { method: 'POST' });
      if (res.ok) {
        await Promise.all([loadAttendance(), refreshUser()]);
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async () => {
    setCheckingOut(true);
    try {
      const res = await fetch('/api/attendance/check-out', { method: 'POST' });
      if (res.ok) {
        await Promise.all([loadAttendance(), refreshUser()]);
      }
    } finally {
      setCheckingOut(false);
    }
  };

  if (loadingUser || !user || !attendance.loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#070b14]">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
          className="h-10 w-10 rounded-full border-2 border-indigo-500/30 border-t-cyan-400"
        />
      </div>
    );
  }

  // Mandatory Check-In Gate for employees who haven't checked in today
  const mustCheckIn = user.role === 'employee' && !attendance.today?.checkInAt;

  if (mustCheckIn) {
    const deskLabel = attendance.assignedDesk.deskCode || user.deskCode;
    const pcLabel = attendance.assignedDesk.computerCode;

    return (
      <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-[#070b14]">
        <motion.div
          animate={{ scale: [1, 1.1, 1], x: [0, 25, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full bg-indigo-600/25 blur-[120px]"
        />
        <motion.div
          animate={{ scale: [1, 1.1, 1], y: [0, -25, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-24 -right-24 h-[420px] w-[420px] rounded-full bg-cyan-500/20 blur-[130px]"
        />

        <div className="absolute top-5 right-5 z-20 flex items-center gap-3">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.nav.logout}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="relative z-10 w-full max-w-lg glass-panel rounded-3xl p-7 sm:p-9 text-center space-y-6"
        >
          <div className="flex flex-col items-center">
            <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 flex items-center justify-center shadow-xl shadow-indigo-500/30 mb-4">
              <Clock className="h-7 w-7 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-white">{t.attendance.gateTitle}</h1>
            <p className="text-sm text-slate-400 mt-1.5">
              {user.fullName} • {user.position}
            </p>
            <p className="text-xs text-slate-400 mt-2">{t.attendance.gateSubtitle}</p>
          </div>

          {/* Assigned Workspace Highlight */}
          <div className="glass-card rounded-2xl p-5 border border-cyan-400/25">
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              {t.attendance.yourWorkspace}
            </div>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-2 text-2xl font-bold text-white">
                <Monitor className="h-6 w-6 text-cyan-400" />
                {deskLabel}
              </span>
              {pcLabel && (
                <span className="px-3 py-1 rounded-xl text-sm font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                  {pcLabel}
                </span>
              )}
            </div>
          </div>

          {/* Current Time & Grace Notice */}
          <div
            className={`rounded-2xl px-4 py-3 text-xs border flex items-center justify-center gap-2 ${
              attendance.isPastGrace
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
            }`}
          >
            {attendance.isPastGrace ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>
              <strong>
                {t.attendance.currentTime}: {attendance.serverTime}
              </strong>{' '}
              — {attendance.isPastGrace ? t.attendance.lateWarningNow : t.attendance.onTimeNow}
            </span>
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            disabled={checkingIn}
            onClick={handleCheckIn}
            className="w-full py-4 rounded-2xl text-base font-bold text-white bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 shadow-xl shadow-emerald-500/25 transition-all disabled:opacity-60 cursor-pointer"
          >
            {checkingIn ? t.attendance.checkingIn : t.attendance.checkInButton}
          </motion.button>

          <p className="text-[11px] text-slate-500">{t.attendance.scheduleNote}</p>
        </motion.div>
      </div>
    );
  }

  const navItems = [
    { href: '/', label: t.nav.dashboard, icon: LayoutDashboard },
    { href: '/employees', label: t.nav.employees, icon: Users },
    { href: '/where-are-employees', label: t.nav.whereEmployees, icon: MapPin },
    { href: '/gps-track', label: t.nav.gpsTrack, icon: Radio },
    { href: '/office-map', label: t.nav.officeMap, icon: Map },
    { href: '/city-map', label: t.nav.cityMap, icon: Navigation },
    { href: '/clients', label: t.nav.clients, icon: Building2 },
    { href: '/requests', label: t.nav.requests, icon: ClipboardList },
    { href: '/reports', label: t.nav.reports, icon: FileSpreadsheet },
  ];

  const todayRecord = attendance.today;
  const isWorkingNow = Boolean(todayRecord?.checkInAt && !todayRecord?.checkOutAt);
  const isFinishedToday = Boolean(todayRecord?.checkInAt && todayRecord?.checkOutAt);

  return (
    <div className="min-h-screen relative flex flex-col lg:flex-row bg-[#070b14] text-slate-100">
      {/* Ambient animated background orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <motion.div
          animate={{ x: [0, 30, 0], y: [0, -20, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-32 -left-24 h-96 w-96 rounded-full bg-indigo-600/20 blur-[120px]"
        />
        <motion.div
          animate={{ x: [0, -25, 0], y: [0, 25, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute bottom-0 right-0 h-[420px] w-[420px] rounded-full bg-cyan-500/15 blur-[130px]"
        />
      </div>

      {/* Sidebar */}
      <aside className="relative z-20 lg:w-72 lg:min-h-screen glass-panel border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col justify-between p-4 lg:p-6">
        <div>
          <div className="flex items-center justify-between lg:justify-start gap-3 mb-6 lg:mb-8">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/30">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="font-bold text-lg tracking-tight text-white leading-tight">
                  {t.brand}
                </div>
                <div className="text-xs text-slate-400">{t.brandSub}</div>
              </div>
            </div>
            <div className="lg:hidden">
              <LanguageSwitcher />
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500/25 to-cyan-500/15 border border-indigo-400/30"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-4 pt-6 border-t border-white/10">
          {/* Today's attendance compact panel */}
          {todayRecord?.checkInAt && (
            <div className="glass-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{t.attendance.checkedInAt}:</span>
                <span className="font-semibold text-white">
                  {formatTimeInTashkent(todayRecord.checkInAt)}
                </span>
              </div>

              {todayRecord.isLate ? (
                <div className="text-[11px] font-medium text-amber-300 bg-amber-500/15 border border-amber-400/25 rounded-lg px-2.5 py-1 text-center">
                  {t.attendance.lateBadge}: +{todayRecord.lateMinutes} {t.attendance.minutesShort}
                </div>
              ) : (
                <div className="text-[11px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-400/25 rounded-lg px-2.5 py-1 text-center">
                  {t.attendance.onTime}
                </div>
              )}

              {isFinishedToday && (
                <div className="flex items-center justify-between text-xs pt-1 border-t border-white/10">
                  <span className="text-slate-400">{t.attendance.checkedOutAt}:</span>
                  <span className="font-semibold text-cyan-300">
                    {formatTimeInTashkent(todayRecord.checkOutAt)}
                  </span>
                </div>
              )}

              {isWorkingNow && (
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={handleCheckOut}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Power className="h-3.5 w-3.5" />
                  {checkingOut ? t.attendance.checkingOut : t.attendance.checkOutButton}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider">Язык / Til</span>
            <LanguageSwitcher />
          </div>

          <div className="glass-card rounded-2xl p-3.5">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 border border-white/10 flex items-center justify-center font-bold text-cyan-300">
                {user.fullName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">
                  {user.fullName}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  {user.role === 'admin' ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  )}
                  <span className="truncate">{t.roles[user.role]}</span>
                  <span>•</span>
                  <span className="text-slate-300">{user.deskCode}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t.nav.logout}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {/* Mobile user & attendance strip */}
        <div className="flex lg:hidden flex-col gap-2 mb-4 glass-card rounded-2xl px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="text-xs">
              <span className="font-semibold text-white">{user.fullName}</span>
              <span className="text-slate-400 ml-2">({t.roles[user.role]})</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-rose-200 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t.nav.logout}
            </button>
          </div>

          {todayRecord?.checkInAt && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-300">
                  {t.attendance.checkedInAt}:{' '}
                  <strong>{formatTimeInTashkent(todayRecord.checkInAt)}</strong>
                </span>
                {todayRecord.isLate ? (
                  <span className="text-amber-300">
                    (+{todayRecord.lateMinutes} {t.attendance.minutesShort})
                  </span>
                ) : (
                  <span className="text-emerald-300">{t.attendance.onTime}</span>
                )}
              </div>

              {isWorkingNow ? (
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={handleCheckOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/30 font-medium cursor-pointer"
                >
                  <Power className="h-3 w-3" />
                  {t.attendance.checkOutButton}
                </button>
              ) : (
                <span className="text-cyan-300">
                  {t.attendance.checkedOutAt}: {formatTimeInTashkent(todayRecord.checkOutAt)}
                </span>
              )}
            </div>
          )}
        </div>

        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
