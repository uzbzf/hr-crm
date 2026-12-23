'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Map as MapIcon, ArrowRight, Radio, Clock, MapPin } from 'lucide-react';
import { useApp } from './AppProvider';
import { formatTimeInTashkent } from '@/lib/attendance';
import type { LivePositionItem, OfficePlanConfig, OfficeZoneItem } from '@/lib/db';

const DOT_PALETTE = [
  { bg: 'from-emerald-400 to-teal-500', ring: 'rgba(52,211,153,0.45)', dot: '#34d399' },
  { bg: 'from-cyan-400 to-sky-500', ring: 'rgba(56,189,248,0.45)', dot: '#38bdf8' },
  { bg: 'from-indigo-400 to-violet-500', ring: 'rgba(129,140,248,0.45)', dot: '#818cf8' },
  { bg: 'from-pink-400 to-rose-500', ring: 'rgba(244,114,182,0.45)', dot: '#f472b6' },
  { bg: 'from-amber-400 to-orange-500', ring: 'rgba(251,191,36,0.45)', dot: '#fbbf24' },
  { bg: 'from-lime-400 to-emerald-500', ring: 'rgba(163,230,53,0.45)', dot: '#a3e635' },
];

function getColorForEmployee(employeeId: number) {
  return DOT_PALETTE[Math.abs(employeeId) % DOT_PALETTE.length];
}

export function OfficeMiniMap() {
  const { t } = useApp();
  const [plan, setPlan] = useState<OfficePlanConfig | null>(null);
  const [zones, setZones] = useState<OfficeZoneItem[]>([]);
  const [positions, setPositions] = useState<LivePositionItem[]>([]);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const loadPlan = useCallback(async () => {
    const res = await fetch('/api/office-plan', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setPlan(data.plan);
      setZones(data.zones || []);
    }
  }, []);

  const loadPositions = useCallback(async () => {
    const res = await fetch('/api/telemetry/positions', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setPositions(data.positions || []);
    }
  }, []);

  useEffect(() => {
    loadPlan();
    loadPositions();

    // Auto-refresh live positions every 3 seconds without reloading the page
    const timer = setInterval(loadPositions, 3000);
    return () => clearInterval(timer);
  }, [loadPlan, loadPositions]);

  // Show ONLY employees currently in the office
  const inOffice = positions.filter(
    (p) => p.status === 'in_office' && p.officeX !== null && p.officeY !== null
  );

  const aspectRatio = plan ? `${plan.width} / ${plan.height}` : '1200 / 720';

  return (
    <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <MapIcon className="h-5 w-5 text-cyan-400 shrink-0" />
          <h2 className="text-lg font-semibold text-white">{t.dashboard.officeMiniMap}</h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-0.5 rounded-full">
            <Radio className="h-3 w-3 animate-pulse" />
            {t.dashboard.liveEvery3s}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400">
            <strong className="text-white">{inOffice.length}</strong> {t.dashboard.inOfficeOnMap}
          </span>
          <Link
            href="/office-map"
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            {t.dashboard.openAll}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Floor Plan Container */}
      <div className="flex justify-center">
        <div
          className={`relative rounded-2xl border border-white/15 bg-slate-950 shadow-2xl ${
            plan?.hasImage ? 'inline-block max-w-full' : 'w-full'
          }`}
          style={
            plan?.hasImage
              ? undefined
              : {
                  aspectRatio,
                  maxHeight: '340px',
                  backgroundImage:
                    'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(99,102,241,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.06) 1px, transparent 1px)',
                  backgroundSize: '20px 20px, 40px 40px, 40px 40px',
                }
          }
        >
          {plan?.hasImage && plan.imageUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={plan.imageUrl}
              alt={t.dashboard.officeMiniMap}
              draggable={false}
              className="block max-w-full w-auto h-auto max-h-[340px] rounded-2xl select-none pointer-events-none"
            />
          )}

          {/* Zones background layer (clipped cleanly to rounded corners) */}
          <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
            {zones.map((zone) => (
              <div
                key={zone.id}
                style={{
                  left: `${zone.xPct}%`,
                  top: `${zone.yPct}%`,
                  width: `${zone.widthPct}%`,
                  height: `${zone.heightPct}%`,
                  borderColor: `${zone.color}99`,
                  backgroundColor: `${zone.color}1c`,
                }}
                className="absolute rounded-lg border flex items-start p-1"
              >
                <span
                  style={{ backgroundColor: `${zone.color}cc` }}
                  className="text-[9px] font-semibold text-white px-1.5 py-0.5 rounded truncate max-w-full"
                >
                  {zone.name}
                </span>
              </div>
            ))}
          </div>

          {/* Live Employee Dots layer (NOT clipped so hover tooltips stay fully visible) */}
          <div className="absolute inset-0">
            {inOffice.map((p) => {
              const color = getColorForEmployee(p.employeeId);
              const isHovered = hoveredId === p.employeeId;
              const placeLabel = p.zoneName
                ? p.zoneName
                : p.computerCode
                  ? `${p.deskCode} / ${p.computerCode}`
                  : p.deskCode;
              // Flip tooltip below if employee dot is near top edge
              const showBelow = (p.officeY ?? 50) < 28;

              return (
                <motion.div
                  key={p.employeeId}
                  initial={false}
                  animate={{
                    left: `${p.officeX}%`,
                    top: `${p.officeY}%`,
                  }}
                  transition={{ duration: 2.2, ease: 'easeInOut' }}
                  style={{ transform: 'translate(-50%, -50%)' }}
                  onMouseEnter={() => setHoveredId(p.employeeId)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === p.employeeId ? null : prev))}
                  className="absolute z-10 hover:z-40 cursor-pointer"
                >
                  <div
                    className={`relative h-5 w-5 sm:h-6 sm:w-6 rounded-full bg-gradient-to-br ${color.bg} border-2 border-white transition-transform ${
                      isHovered ? 'scale-125' : ''
                    }`}
                    style={{ boxShadow: `0 0 0 5px ${color.ring}, 0 4px 12px rgba(0,0,0,0.45)` }}
                  />

                  {isHovered && (
                    <div
                      className={`absolute left-1/2 -translate-x-1/2 ${
                        showBelow ? 'top-full mt-2.5' : 'bottom-full mb-2.5'
                      } w-52 rounded-xl bg-slate-950/95 border border-white/20 px-3.5 py-2.5 text-left shadow-2xl z-50 pointer-events-none`}
                    >
                      <div className="text-xs font-bold text-white truncate">{p.fullName}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-cyan-300">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{placeLabel}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>
                          {t.dashboard.lastSeenLabel}:{' '}
                          <strong className="text-slate-200">
                            {formatTimeInTashkent(p.updatedAt)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>

          {inOffice.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400 pointer-events-none">
              {t.dashboard.noOneInOffice}
            </div>
          )}
        </div>
      </div>

      {/* Compact color legend of employees currently in office */}
      {inOffice.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          {inOffice.map((p) => {
            const color = getColorForEmployee(p.employeeId);
            return (
              <div
                key={`legend-${p.employeeId}`}
                onMouseEnter={() => setHoveredId(p.employeeId)}
                onMouseLeave={() => setHoveredId(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/70 border border-white/10 text-slate-200 hover:border-white/25 cursor-default transition-colors"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color.dot }}
                />
                <span className="font-medium">{p.fullName.split(' ')[0]}</span>
                <span className="text-slate-400 text-[11px]">
                  {p.zoneName || p.deskCode}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
