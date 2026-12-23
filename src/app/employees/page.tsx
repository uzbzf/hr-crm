'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Pencil,
  Search,
  ShieldCheck,
  UserCheck,
  Monitor,
  X,
  Lock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import type { SafeEmployee, UserRole } from '@/lib/db';

const EMP_STATUS_BADGE: Record<string, string> = {
  in_office: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  out_of_office: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  off_work: 'bg-slate-500/20 text-slate-300 border-slate-400/30',
};

export default function EmployeesPage() {
  const { user, t } = useApp();
  const [employees, setEmployees] = useState<SafeEmployee[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SafeEmployee | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    position: '',
    login: '',
    password: '',
    deskCode: '',
    role: 'employee' as UserRole,
  });

  const isAdmin = user?.role === 'admin';

  const loadEmployees = useCallback(async () => {
    const res = await fetch('/api/employees', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setEmployees(data.employees || []);
    }
  }, []);

  useEffect(() => {
    if (user) loadEmployees();
  }, [user, loadEmployees]);

  const openAddModal = () => {
    setEditing(null);
    setError(null);
    setForm({
      fullName: '',
      position: '',
      login: '',
      password: '',
      deskCode: '',
      role: 'employee',
    });
    setModalOpen(true);
  };

  const openEditModal = (emp: SafeEmployee) => {
    setEditing(emp);
    setError(null);
    setForm({
      fullName: emp.fullName,
      position: emp.position,
      login: emp.login,
      password: '',
      deskCode: emp.deskCode,
      role: emp.role,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const url = editing ? `/api/employees/${editing.id}` : '/api/employees';
      const method = editing ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'LOGIN_EXISTS') {
          setError(t.employees.errorLoginExists);
        } else {
          setError(data.error || 'Error');
        }
        return;
      }

      setModalOpen(false);
      await loadEmployees();
      setToast(t.employees.savedSuccess);
      setTimeout(() => setToast(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.fullName.toLowerCase().includes(q) ||
      e.position.toLowerCase().includes(q) ||
      e.login.toLowerCase().includes(q) ||
      e.deskCode.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t.employees.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.employees.subtitle}</p>
          </div>

          {isAdmin && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t.employees.addButton}
            </motion.button>
          )}
        </div>

        {!isAdmin && (
          <div className="flex items-center gap-2.5 text-xs text-slate-300 glass-card rounded-2xl px-4 py-3 border-amber-400/20">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <span>{t.employees.adminOnlyNote}</span>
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
        </AnimatePresence>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.employees.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/70 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
          />
        </div>

        {/* Table */}
        <div className="glass-panel rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-5">{t.employees.colName}</th>
                  <th className="py-3.5 px-4">{t.employees.colPosition}</th>
                  <th className="py-3.5 px-4">{t.employees.colLogin}</th>
                  <th className="py-3.5 px-4">{t.employees.colDesk}</th>
                  <th className="py-3.5 px-4">{t.employees.colRole}</th>
                  <th className="py-3.5 px-4">{t.employees.colStatus}</th>
                  {isAdmin && <th className="py-3.5 px-5 text-right">{t.employees.colActions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filtered.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-white">
                      {emp.fullName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{emp.position}</td>
                    <td className="py-3.5 px-4">
                      <code className="text-xs px-2 py-1 rounded-lg bg-slate-800/80 text-cyan-300 border border-white/5">
                        {emp.login}
                      </code>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-white/[0.06] px-2.5 py-1 rounded-lg">
                        <Monitor className="h-3.5 w-3.5 text-indigo-400" />
                        {emp.deskCode}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                        {emp.role === 'admin' ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
                        )}
                        {t.roles[emp.role]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex text-xs font-medium px-2.5 py-1 rounded-full border ${
                          EMP_STATUS_BADGE[emp.status]
                        }`}
                      >
                        {t.employeeStatus[emp.status]}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/25 transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {t.employees.editButton}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal (Admin Only) */}
      <AnimatePresence>
        {modalOpen && isAdmin && (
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
                  {editing ? t.employees.modalEditTitle : t.employees.modalAddTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.employees.fieldName}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.employees.fieldPosition}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.position}
                      onChange={(e) => setForm({ ...form, position: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.employees.fieldDesk}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.deskCode}
                      onChange={(e) => setForm({ ...form, deskCode: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.employees.fieldLogin}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.login}
                      onChange={(e) => setForm({ ...form, login: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.employees.fieldRole}
                    </label>
                    <select
                      value={form.role}
                      onChange={(e) =>
                        setForm({ ...form, role: e.target.value as UserRole })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    >
                      <option value="employee">{t.roles.employee}</option>
                      <option value="admin">{t.roles.admin}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.employees.fieldPassword}
                  </label>
                  <input
                    type="password"
                    required={!editing}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={editing ? t.employees.fieldPasswordEditHint : ''}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                  />
                </div>

                {error && (
                  <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {t.employees.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
                  >
                    {t.employees.save}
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
