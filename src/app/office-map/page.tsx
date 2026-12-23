'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  Trash2,
  Shuffle,
  MousePointer2,
  Monitor,
  SquareDashed,
  X,
  CheckCircle2,
  Lock,
  Info,
  Coffee,
  Users,
  DoorOpen,
  Code2,
  Palette,
  Sofa,
  Server,
  Layers,
  Bath,
  Activity,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import type {
  LivePositionItem,
  OfficeDeskItem,
  OfficePlanConfig,
  OfficeZoneItem,
  OfficeZoneType,
  SafeEmployee,
} from '@/lib/db';

type EditorMode = 'select' | 'desk' | 'zone';

const ZONE_TYPES: Array<{
  type: OfficeZoneType;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'reception', color: '#06b6d4', icon: DoorOpen },
  { type: 'kitchen', color: '#f59e0b', icon: Coffee },
  { type: 'meeting', color: '#8b5cf6', icon: Users },
  { type: 'restroom', color: '#64748b', icon: Bath },
  { type: 'dev_zone', color: '#6366f1', icon: Code2 },
  { type: 'design_zone', color: '#ec4899', icon: Palette },
  { type: 'lounge', color: '#10b981', icon: Sofa },
  { type: 'server_room', color: '#ef4444', icon: Server },
  { type: 'custom', color: '#38bdf8', icon: Layers },
];

const STATUS_RING: Record<string, string> = {
  in_office: 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-emerald-500/30',
  out_of_office: 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-amber-500/30',
  off_work: 'border-slate-400 bg-slate-700/70 text-slate-200 shadow-slate-900/40',
  free: 'border-cyan-400/70 border-dashed bg-slate-900/80 text-cyan-200 shadow-cyan-500/15',
};

function getZoneIcon(type: OfficeZoneType) {
  return ZONE_TYPES.find((z) => z.type === type)?.icon || Layers;
}

function getZoneDefaultColor(type: OfficeZoneType) {
  return ZONE_TYPES.find((z) => z.type === type)?.color || '#6366f1';
}

export default function OfficeMapPage() {
  const { user, t } = useApp();
  const isAdmin = user?.role === 'admin';

  const [plan, setPlan] = useState<OfficePlanConfig>({
    hasImage: false,
    imageUrl: null,
    width: 1200,
    height: 720,
    updatedAt: '',
  });
  const [zones, setZones] = useState<OfficeZoneItem[]>([]);
  const [desks, setDesks] = useState<OfficeDeskItem[]>([]);
  const [employees, setEmployees] = useState<SafeEmployee[]>([]);
  const [livePositions, setLivePositions] = useState<LivePositionItem[]>([]);
  const [simulatorEnabled, setSimulatorEnabled] = useState(false);
  const [mode, setMode] = useState<EditorMode>('select');
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Drawing zone rectangle state (in percentages 0..100)
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  // Desk modal state
  const [deskModalOpen, setDeskModalOpen] = useState(false);
  const [editingDesk, setEditingDesk] = useState<OfficeDeskItem | null>(null);
  const [deskForm, setDeskForm] = useState({
    deskCode: '',
    computerCode: '',
    employeeId: '',
    xPct: 50,
    yPct: 50,
  });

  // Zone modal state
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<OfficeZoneItem | null>(null);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    zoneType: 'meeting' as OfficeZoneType,
    color: '#8b5cf6',
    xPct: 10,
    yPct: 10,
    widthPct: 20,
    heightPct: 20,
  });

  const [saving, setSaving] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadData = useCallback(async () => {
    const [planRes, empRes] = await Promise.all([
      fetch('/api/office-plan', { cache: 'no-store' }),
      fetch('/api/employees', { cache: 'no-store' }),
    ]);
    if (planRes.ok) {
      const data = await planRes.json();
      setPlan(data.plan);
      setZones(data.zones || []);
      setDesks(data.desks || []);
    }
    if (empRes.ok) {
      const data = await empRes.json();
      setEmployees(data.employees || []);
    }
  }, []);

  const loadPositions = useCallback(async () => {
    const res = await fetch('/api/telemetry/positions', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setLivePositions(data.positions || []);
      setSimulatorEnabled(Boolean(data.simulatorEnabled));
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadData();
      loadPositions();
      const timer = setInterval(loadPositions, 3000);
      return () => clearInterval(timer);
    }
  }, [user, loadData, loadPositions]);

  const handleToggleSimulator = async () => {
    if (!isAdmin) return;
    const res = await fetch('/api/simulator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !simulatorEnabled }),
    });
    if (res.ok) {
      const data = await res.json();
      setSimulatorEnabled(Boolean(data.enabled));
      await loadPositions();
    }
  };

  const getRelativePercent = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    return {
      x: Math.min(99, Math.max(1, Number(x.toFixed(2)))),
      y: Math.min(99, Math.max(1, Number(y.toFixed(2)))),
    };
  };

  const handlePlanClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isAdmin || mode !== 'desk') return;
    const pos = getRelativePercent(e.clientX, e.clientY);
    if (!pos) return;

    const nextIdx = desks.length + 1;
    setEditingDesk(null);
    setDeskForm({
      deskCode: `D-${String(nextIdx).padStart(2, '0')}`,
      computerCode: `ПК-${String(nextIdx).padStart(2, '0')}`,
      employeeId: '',
      xPct: pos.x,
      yPct: pos.y,
    });
    setDeskModalOpen(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isAdmin || mode !== 'zone') return;
    const pos = getRelativePercent(e.clientX, e.clientY);
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pos);
    setDragCurrent(pos);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pos = getRelativePercent(e.clientX, e.clientY);
    if (!pos) return;
    setDragCurrent(pos);
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    const xPct = Number(Math.min(dragStart.x, dragCurrent.x).toFixed(2));
    const yPct = Number(Math.min(dragStart.y, dragCurrent.y).toFixed(2));
    const widthPct = Number(Math.abs(dragCurrent.x - dragStart.x).toFixed(2));
    const heightPct = Number(Math.abs(dragCurrent.y - dragStart.y).toFixed(2));

    setDragStart(null);
    setDragCurrent(null);

    if (widthPct < 4 || heightPct < 4) return;

    setEditingZone(null);
    setZoneForm({
      name: t.officeMap.zoneTypes.meeting,
      zoneType: 'meeting',
      color: getZoneDefaultColor('meeting'),
      xPct,
      yPct,
      widthPct,
      heightPct,
    });
    setZoneModalOpen(true);
  };

  const openDeskModal = (desk: OfficeDeskItem) => {
    setEditingDesk(desk);
    setDeskForm({
      deskCode: desk.deskCode,
      computerCode: desk.computerCode,
      employeeId: desk.employeeId ? String(desk.employeeId) : '',
      xPct: desk.xPct,
      yPct: desk.yPct,
    });
    setDeskModalOpen(true);
  };

  const openZoneModal = (zone: OfficeZoneItem) => {
    setEditingZone(zone);
    setZoneForm({
      name: zone.name,
      zoneType: zone.zoneType,
      color: zone.color,
      xPct: zone.xPct,
      yPct: zone.yPct,
      widthPct: zone.widthPct,
      heightPct: zone.heightPct,
    });
    setZoneModalOpen(true);
  };

  const handleSaveDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      const url = editingDesk
        ? `/api/office-plan/desks/${editingDesk.id}`
        : '/api/office-plan/desks';
      const method = editingDesk ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deskCode: deskForm.deskCode,
          computerCode: deskForm.computerCode,
          employeeId: deskForm.employeeId ? Number(deskForm.employeeId) : null,
          xPct: deskForm.xPct,
          yPct: deskForm.yPct,
        }),
      });
      if (res.ok) {
        setDeskModalOpen(false);
        await loadData();
        showToast(t.officeMap.savedToast);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDesk = async () => {
    if (!isAdmin || !editingDesk) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/office-plan/desks/${editingDesk.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDeskModalOpen(false);
        await loadData();
        showToast(t.officeMap.savedToast);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      const url = editingZone
        ? `/api/office-plan/zones/${editingZone.id}`
        : '/api/office-plan/zones';
      const method = editingZone ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(zoneForm),
      });
      if (res.ok) {
        setZoneModalOpen(false);
        await loadData();
        showToast(t.officeMap.savedToast);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteZone = async () => {
    if (!isAdmin || !editingZone) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/office-plan/zones/${editingZone.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setZoneModalOpen(false);
        await loadData();
        showToast(t.officeMap.savedToast);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isAdmin) return;
    setErrorMsg(null);
    setUploading(true);

    try {
      // Measure natural image dimensions so the aspect ratio stays exact
      const dims = await new Promise<{ width: number; height: number }>((resolve) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: img.naturalWidth || 1200, height: img.naturalHeight || 720 });
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: 1200, height: 720 });
        };
        img.src = objectUrl;
      });

      const formData = new FormData();
      formData.append('file', file);
      formData.append('width', String(dims.width));
      formData.append('height', String(dims.height));

      const res = await fetch('/api/office-plan/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        setErrorMsg(t.officeMap.uploadError);
        return;
      }

      await loadData();
      showToast(t.officeMap.uploadedToast);
    } catch {
      setErrorMsg(t.officeMap.uploadError);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveImage = async () => {
    if (!isAdmin) return;
    const res = await fetch('/api/office-plan/upload', { method: 'DELETE' });
    if (res.ok) {
      await loadData();
      showToast(t.officeMap.savedToast);
    }
  };

  const handleGenerateRandom = async () => {
    if (!isAdmin) return;
    if (!window.confirm(t.officeMap.confirmGenerate)) return;
    const res = await fetch('/api/office-plan/generate', { method: 'POST' });
    if (res.ok) {
      await loadData();
      showToast(t.officeMap.savedToast);
    }
  };

  const previewRect =
    dragStart && dragCurrent
      ? {
          left: Math.min(dragStart.x, dragCurrent.x),
          top: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

  const assignedCount = desks.filter((d) => d.employeeId !== null).length;
  const freeCount = desks.length - assignedCount;

  const activeHint =
    mode === 'desk'
      ? t.officeMap.hintDesk
      : mode === 'zone'
        ? t.officeMap.hintZone
        : t.officeMap.hintSelect;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t.officeMap.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.officeMap.subtitle}</p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                onChange={handleFileChange}
                className="hidden"
              />
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                {t.officeMap.uploadImage}
              </motion.button>

              {plan.hasImage && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  {t.officeMap.removeImage}
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleSimulator}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                  simulatorEnabled
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40 shadow-lg shadow-emerald-500/15'
                    : 'bg-slate-900/75 text-slate-300 border-white/15 hover:bg-slate-800'
                }`}
              >
                <Activity
                  className={`h-4 w-4 ${simulatorEnabled ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`}
                />
                {simulatorEnabled ? t.telemetry.simOn : t.telemetry.simOff}
              </button>

              <button
                type="button"
                onClick={handleGenerateRandom}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-cyan-200 bg-slate-900/75 hover:bg-slate-800 border border-cyan-400/25 cursor-pointer"
              >
                <Shuffle className="h-4 w-4 text-cyan-400" />
                {t.officeMap.generateRandom}
              </button>
            </div>
          )}
        </div>

        {!isAdmin && (
          <div className="flex items-center gap-2.5 text-xs text-slate-300 glass-card rounded-2xl px-4 py-3 border-amber-400/20">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <span>{t.officeMap.adminOnlyNote}</span>
          </div>
        )}

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-4 py-3"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast}</span>
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-4 py-3"
            >
              <X className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stats strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="glass-card rounded-2xl px-4 py-3.5">
            <div className="text-xs text-slate-400">{t.officeMap.desksCount}</div>
            <div className="text-2xl font-bold text-white mt-1">{desks.length}</div>
          </div>
          <div className="glass-card rounded-2xl px-4 py-3.5">
            <div className="text-xs text-slate-400">{t.officeMap.zonesCount}</div>
            <div className="text-2xl font-bold text-indigo-300 mt-1">{zones.length}</div>
          </div>
          <div className="glass-card rounded-2xl px-4 py-3.5">
            <div className="text-xs text-slate-400">{t.officeMap.assignedCount}</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">{assignedCount}</div>
          </div>
          <div className="glass-card rounded-2xl px-4 py-3.5">
            <div className="text-xs text-slate-400">{t.officeMap.freeCount}</div>
            <div className="text-2xl font-bold text-cyan-300 mt-1">{freeCount}</div>
          </div>
        </div>

        {/* Mode Toolbar */}
        {isAdmin && (
          <div className="glass-panel rounded-2xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'select', label: t.officeMap.modeSelect, icon: MousePointer2 },
                  { id: 'desk', label: t.officeMap.modeDesk, icon: Monitor },
                  { id: 'zone', label: t.officeMap.modeZone, icon: SquareDashed },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-slate-400 hover:text-white bg-slate-900/60 border border-white/10'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="office-mode-pill"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-md shadow-indigo-500/25"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Info className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span>{activeHint}</span>
            </div>
          </div>
        )}

        {/* Interactive Floor Plan Canvas */}
        <div className="glass-panel rounded-3xl p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3 text-xs text-slate-400">
            <span>
              {plan.hasImage ? `${plan.width} × ${plan.height} px` : t.officeMap.builtInPlanLabel}
            </span>
            <span className="hidden sm:inline">{t.officeMap.percentNote}</span>
          </div>

          <div className="flex justify-center">
            {/* Wrapper strictly hugs image dimensions so % positions never drift */}
            <div
              className={`relative overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-2xl ${
                plan.hasImage ? 'inline-block max-w-full' : 'w-full'
              }`}
              style={
                plan.hasImage
                  ? undefined
                  : {
                      aspectRatio: `${plan.width} / ${plan.height}`,
                      backgroundImage:
                        'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(99,102,241,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.06) 1px, transparent 1px)',
                      backgroundSize: '24px 24px, 48px 48px, 48px 48px',
                    }
              }
            >
              {plan.hasImage && plan.imageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={plan.imageUrl}
                  alt={t.officeMap.title}
                  draggable={false}
                  className="block max-w-full w-auto h-auto max-h-[72vh] select-none pointer-events-none"
                />
              )}

              {/* Absolute overlay bound to EXACT image/plan rectangle */}
              <div
                ref={overlayRef}
                onClick={handlePlanClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`absolute inset-0 select-none ${
                  isAdmin && mode === 'desk'
                    ? 'cursor-crosshair'
                    : isAdmin && mode === 'zone'
                      ? 'cursor-crosshair touch-none'
                      : 'cursor-default'
                }`}
              >
                {/* Rectangular Zones */}
                {zones.map((zone) => {
                  const Icon = getZoneIcon(zone.zoneType);
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={(e) => {
                        if (mode !== 'select') return;
                        e.stopPropagation();
                        openZoneModal(zone);
                      }}
                      style={{
                        left: `${zone.xPct}%`,
                        top: `${zone.yPct}%`,
                        width: `${zone.widthPct}%`,
                        height: `${zone.heightPct}%`,
                        borderColor: `${zone.color}cc`,
                        backgroundColor: `${zone.color}22`,
                      }}
                      className={`absolute rounded-xl border-2 text-left transition-all flex items-start p-1.5 sm:p-2 ${
                        mode === 'select'
                          ? 'hover:brightness-125 cursor-pointer'
                          : 'pointer-events-none'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: `${zone.color}e6` }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] sm:text-xs font-semibold text-white shadow-md max-w-full truncate"
                      >
                        <Icon className="h-3 w-3 shrink-0" />
                        <span className="truncate">{zone.name}</span>
                      </span>
                    </button>
                  );
                })}

                {/* Active Zone Drag Preview */}
                {previewRect && (
                  <div
                    style={{
                      left: `${previewRect.left}%`,
                      top: `${previewRect.top}%`,
                      width: `${previewRect.width}%`,
                      height: `${previewRect.height}%`,
                    }}
                    className="absolute rounded-xl border-2 border-dashed border-cyan-300 bg-cyan-400/20 pointer-events-none z-20"
                  />
                )}

                {/* Desk Markers */}
                {desks.map((desk) => {
                  const ringStyle = desk.employeeStatus
                    ? STATUS_RING[desk.employeeStatus]
                    : STATUS_RING.free;

                  return (
                    <button
                      key={desk.id}
                      type="button"
                      onClick={(e) => {
                        if (mode !== 'select') return;
                        e.stopPropagation();
                        openDeskModal(desk);
                      }}
                      style={{
                        left: `${desk.xPct}%`,
                        top: `${desk.yPct}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`group absolute z-10 flex flex-col items-center justify-center rounded-xl border-2 px-1.5 py-1 sm:px-2 sm:py-1.5 backdrop-blur-md shadow-lg transition-transform hover:scale-110 hover:z-30 ${ringStyle} ${
                        mode === 'select' ? 'cursor-pointer' : 'pointer-events-none'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[10px] sm:text-xs font-bold leading-none whitespace-nowrap">
                        <Monitor className="h-3 w-3 shrink-0" />
                        <span>{desk.deskCode}</span>
                      </div>
                      <div className="text-[9px] opacity-85 leading-tight mt-0.5 whitespace-nowrap">
                        {desk.computerCode}
                      </div>

                      {/* Hover tooltip */}
                      <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-44 rounded-xl bg-slate-950/95 border border-white/15 px-3 py-2 text-left shadow-xl z-40">
                        <div className="text-xs font-bold text-white">
                          {desk.deskCode} • {desk.computerCode}
                        </div>
                        <div className="text-[11px] text-cyan-300 mt-0.5 truncate">
                          {desk.employeeName || t.officeMap.unassigned}
                        </div>
                        {desk.employeePosition && (
                          <div className="text-[10px] text-slate-400 truncate">
                            {desk.employeePosition}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}

                {/* Live Moving Employees (in_office) */}
                {livePositions
                  .filter(
                    (p) =>
                      p.status === 'in_office' &&
                      p.officeX !== null &&
                      p.officeY !== null
                  )
                  .map((p) => {
                    const initials = p.fullName
                      .split(' ')
                      .slice(0, 2)
                      .map((part) => part[0] || '')
                      .join('')
                      .toUpperCase();
                    return (
                      <motion.div
                        key={`live-${p.employeeId}`}
                        initial={false}
                        animate={{
                          left: `${p.officeX}%`,
                          top: `${p.officeY}%`,
                        }}
                        transition={{ duration: 2.5, ease: 'easeInOut' }}
                        style={{ transform: 'translate(-50%, -50%)' }}
                        className="group/live absolute z-20 pointer-events-auto"
                      >
                        <div className="relative flex items-center justify-center h-7 w-7 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 border-2 border-white text-[10px] font-bold text-slate-950 shadow-lg shadow-emerald-500/40">
                          {simulatorEnabled && (
                            <span className="absolute inset-0 rounded-full bg-emerald-400/50 animate-ping" />
                          )}
                          <span className="relative z-10">{initials}</span>
                        </div>
                        <div className="pointer-events-none opacity-0 group-hover/live:opacity-100 transition-opacity absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-44 rounded-xl bg-slate-950/95 border border-emerald-400/30 px-3 py-2 text-left shadow-xl z-40">
                          <div className="text-xs font-bold text-white truncate">
                            {p.fullName}
                          </div>
                          <div className="text-[10px] text-emerald-300 mt-0.5 truncate">
                            {p.zoneName || p.deskCode}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t.telemetry.sourceLabel}: {p.source}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="text-slate-400 font-medium">{t.officeMap.legendTitle}:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-emerald-400" />
              {t.employeeStatus.in_office}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-amber-400" />
              {t.employeeStatus.out_of_office}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-slate-400" />
              {t.employeeStatus.off_work}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border border-dashed border-cyan-400 bg-slate-900" />
              {t.officeMap.legendEmpty}
            </span>
          </div>
        </div>
      </div>

      {/* Desk Add/Edit Modal */}
      <AnimatePresence>
        {deskModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-md glass-panel rounded-3xl p-6"
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-white">
                  {editingDesk ? t.officeMap.modalDeskEditTitle : t.officeMap.modalDeskAddTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setDeskModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveDesk} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.officeMap.fieldDeskCode}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={deskForm.deskCode}
                      onChange={(e) => setDeskForm({ ...deskForm, deskCode: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.officeMap.fieldComputerCode}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={deskForm.computerCode}
                      onChange={(e) =>
                        setDeskForm({ ...deskForm, computerCode: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.officeMap.fieldEmployee}
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={deskForm.employeeId}
                    onChange={(e) => setDeskForm({ ...deskForm, employeeId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400/60"
                  >
                    <option value="">{t.officeMap.unassigned}</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} — {emp.position}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-[11px] font-mono text-slate-400 bg-slate-900/50 rounded-xl px-3 py-2 border border-white/5">
                  X: {deskForm.xPct}% &nbsp;•&nbsp; Y: {deskForm.yPct}%
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  {isAdmin && editingDesk ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDeleteDesk}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.officeMap.delete}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDeskModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      {t.officeMap.cancel}
                    </button>
                    {isAdmin && (
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
                      >
                        {t.officeMap.save}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Zone Add/Edit Modal */}
      <AnimatePresence>
        {zoneModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-md glass-panel rounded-3xl p-6"
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-white">
                  {editingZone ? t.officeMap.modalZoneEditTitle : t.officeMap.modalZoneAddTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setZoneModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveZone} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.officeMap.fieldZoneType}
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={zoneForm.zoneType}
                    onChange={(e) => {
                      const nextType = e.target.value as OfficeZoneType;
                      setZoneForm((prev) => ({
                        ...prev,
                        zoneType: nextType,
                        color: getZoneDefaultColor(nextType),
                        name: editingZone ? prev.name : t.officeMap.zoneTypes[nextType],
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400/60"
                  >
                    {ZONE_TYPES.map((zt) => (
                      <option key={zt.type} value={zt.type}>
                        {t.officeMap.zoneTypes[zt.type]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-4 gap-3 items-end">
                  <div className="col-span-3">
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.officeMap.fieldZoneName}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={zoneForm.name}
                      onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.officeMap.fieldZoneColor}
                    </label>
                    <input
                      type="color"
                      disabled={!isAdmin}
                      value={zoneForm.color}
                      onChange={(e) => setZoneForm({ ...zoneForm, color: e.target.value })}
                      className="w-full h-[42px] rounded-xl bg-slate-900/80 border border-white/10 p-1 cursor-pointer disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-400 bg-slate-900/50 rounded-xl px-3 py-2 border border-white/5">
                  X: {zoneForm.xPct}% • Y: {zoneForm.yPct}% • W: {zoneForm.widthPct}% • H:{' '}
                  {zoneForm.heightPct}%
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  {isAdmin && editingZone ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDeleteZone}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.officeMap.delete}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoneModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      {t.officeMap.cancel}
                    </button>
                    {isAdmin && (
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
                      >
                        {t.officeMap.save}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
