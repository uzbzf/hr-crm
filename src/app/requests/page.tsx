'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  Calendar,
  MapPin,
  UserPlus,
  X,
  CheckCircle2,
  Filter,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import type { ClientItem, RequestItem, RequestStatus, SafeEmployee } from '@/lib/db';

const STATUS_OPTIONS: Array<'all' | RequestStatus> = [
  'all',
  'new',
  'assigned',
  'in_progress',
  'done',
];

const STATUS_BADGE: Record<RequestStatus, string> = {
  new: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  assigned: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
  in_progress: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  done: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
};

export default function RequestsPage() {
  const { user, t } = useApp();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [employees, setEmployees] = useState<SafeEmployee[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    clientId: '',
    description: '',
    status: 'new' as RequestStatus,
    assigneeId: '',
    dueDate: '2026-12-25',
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadData = useCallback(async () => {
    const query = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
    const [reqRes, cliRes, empRes] = await Promise.all([
      fetch(`/api/requests${query}`, { cache: 'no-store' }),
      fetch('/api/clients', { cache: 'no-store' }),
      fetch('/api/employees', { cache: 'no-store' }),
    ]);
    if (reqRes.ok) setRequests((await reqRes.json()).requests || []);
    if (cliRes.ok) {
      const cliList = (await cliRes.json()).clients || [];
      setClients(cliList);
      setForm((prev) =>
        prev.clientId || cliList.length === 0
          ? prev
          : { ...prev, clientId: String(cliList[0].id) }
      );
    }
    if (empRes.ok) setEmployees((await empRes.json()).employees || []);
  }, [statusFilter]);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: Number(form.clientId),
          description: form.description,
          status: form.status,
          assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
          dueDate: form.dueDate,
        }),
      });
      if (res.ok) {
        setModalOpen(false);
        setForm((prev) => ({
          ...prev,
          description: '',
          status: 'new',
          assigneeId: '',
        }));
        await loadData();
        showToast(t.requests.createdSuccess);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdate = async (
    requestId: number,
    payload: { status?: RequestStatus; assigneeId?: number | null }
  ) => {
    const res = await fetch(`/api/requests/${requestId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await loadData();
      showToast(t.requests.updatedSuccess);
    }
  };

  const filtered = requests.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.clientName.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      (r.assigneeName || '').toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t.requests.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.requests.subtitle}</p>
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.requests.addButton}
          </motion.button>
        </div>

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
        </AnimatePresence>

        {/* Status filters & Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="h-4 w-4 text-slate-400 mr-1" />
            {STATUS_OPTIONS.map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`relative px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-slate-400 bg-slate-900/60 border border-white/10 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="status-filter-pill"
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-md shadow-indigo-500/25"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10">{t.requestStatus[st]}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.requests.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
            />
          </div>
        </div>

        {/* Requests list */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="glass-panel rounded-3xl p-10 text-center text-sm text-slate-400">
              {t.requests.empty}
            </div>
          ) : (
            filtered.map((req, idx) => (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                className="glass-panel rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-xs font-mono text-slate-500">#{req.id}</span>
                    <span className="font-semibold text-white text-base">
                      {req.clientName}
                    </span>
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${
                        STATUS_BADGE[req.status]
                      }`}
                    >
                      {t.requestStatus[req.status]}
                    </span>
                  </div>

                  <p className="text-sm text-slate-200">{req.description}</p>

                  <div className="flex items-center gap-4 flex-wrap text-xs text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                      {req.clientAddress}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                      {t.requests.colDueDate}: <strong>{req.dueDate}</strong>
                    </span>
                  </div>
                </div>

                {/* Inline controls: Assign employee & Change status */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                  <div className="flex items-center gap-2 bg-slate-900/70 border border-white/10 rounded-xl px-3 py-2">
                    <UserPlus className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    <select
                      aria-label={t.requests.colAssignee}
                      value={req.assigneeId ?? ''}
                      onChange={(e) =>
                        handleQuickUpdate(req.id, {
                          assigneeId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
                    >
                      <option value="" className="bg-slate-900">
                        {t.requests.unassigned}
                      </option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id} className="bg-slate-900">
                          {emp.fullName} ({emp.position})
                        </option>
                      ))}
                    </select>
                  </div>

                  <select
                    aria-label={t.requests.colStatus}
                    value={req.status}
                    onChange={(e) =>
                      handleQuickUpdate(req.id, {
                        status: e.target.value as RequestStatus,
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-cyan-400/50 cursor-pointer"
                  >
                    <option value="new" className="bg-slate-900">
                      {t.requestStatus.new}
                    </option>
                    <option value="assigned" className="bg-slate-900">
                      {t.requestStatus.assigned}
                    </option>
                    <option value="in_progress" className="bg-slate-900">
                      {t.requestStatus.in_progress}
                    </option>
                    <option value="done" className="bg-slate-900">
                      {t.requestStatus.done}
                    </option>
                  </select>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>

      {/* Create Request Modal */}
      <AnimatePresence>
        {modalOpen && (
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
              className="w-full max-w-lg glass-panel rounded-3xl p-6"
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-white">
                  {t.requests.modalAddTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.requests.fieldClient}
                  </label>
                  <select
                    required
                    value={form.clientId}
                    onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.address}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.requests.fieldDescription}
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.requests.fieldStatus}
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as RequestStatus })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    >
                      <option value="new">{t.requestStatus.new}</option>
                      <option value="assigned">{t.requestStatus.assigned}</option>
                      <option value="in_progress">{t.requestStatus.in_progress}</option>
                      <option value="done">{t.requestStatus.done}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.requests.fieldDueDate}
                    </label>
                    <input
                      type="date"
                      required
                      value={form.dueDate}
                      onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.requests.fieldAssignee}
                  </label>
                  <select
                    value={form.assigneeId}
                    onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                  >
                    <option value="">{t.requests.unassigned}</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} — {emp.position}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    {t.requests.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
                  >
                    {t.requests.save}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
