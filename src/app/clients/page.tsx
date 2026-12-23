'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Phone,
  MapPin,
  Search,
  X,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import { TashkentMap } from '@/components/TashkentMap';
import type { ClientItem } from '@/lib/db';

const DEFAULT_TASHKENT = { lat: 41.3111, lng: 69.2797 };

export default function ClientsPage() {
  const { user, t } = useApp();
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    address: '',
    lat: DEFAULT_TASHKENT.lat,
    lng: DEFAULT_TASHKENT.lng,
  });

  const loadClients = useCallback(async () => {
    const res = await fetch('/api/clients', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setClients(data.clients || []);
    }
  }, []);

  useEffect(() => {
    if (user) loadClients();
  }, [user, loadClients]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setModalOpen(false);
        setForm({
          name: '',
          phone: '',
          address: '',
          lat: DEFAULT_TASHKENT.lat,
          lng: DEFAULT_TASHKENT.lng,
        });
        await loadClients();
        setToast(t.clients.createdSuccess);
        setTimeout(() => setToast(null), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  const filtered = clients.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t.clients.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.clients.subtitle}</p>
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.clients.addButton}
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

        {/* Map of Tashkent clients */}
        <div className="glass-panel rounded-3xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <MapPin className="h-4 w-4 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">
              {t.clients.mapTitle}
            </h2>
          </div>
          <TashkentMap
            heightClass="h-80"
            markers={filtered.map((c) => ({
              id: c.id,
              title: c.name,
              subtitle: c.address,
              detail: c.phone,
              lat: c.lat,
              lng: c.lng,
            }))}
          />
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.clients.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/70 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
          />
        </div>

        {/* Clients grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((client, idx) => (
            <motion.div
              key={client.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              whileHover={{ y: -3 }}
              className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/30 border border-white/10 flex items-center justify-center">
                    <Building2 className="h-4 w-4 text-cyan-300" />
                  </div>
                  <h3 className="font-semibold text-white text-base">{client.name}</h3>
                </div>
                <div className="space-y-1.5 text-xs text-slate-300 mt-3">
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{client.phone}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                    <span>{client.address}</span>
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-white/[0.07] text-[11px] text-slate-500 font-mono">
                {client.lat.toFixed(4)}, {client.lng.toFixed(4)}
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Add Client Modal with Tashkent Map Picker */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-xl glass-panel rounded-3xl p-6 my-8"
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-white">
                  {t.clients.modalAddTitle}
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.clients.fieldName}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.clients.fieldPhone}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="+998 90 ..."
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.clients.fieldAddress}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="г. Ташкент, ..."
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                    <span>{t.clients.fieldMapHint}</span>
                    <span className="font-mono text-cyan-300">
                      {form.lat.toFixed(4)}, {form.lng.toFixed(4)}
                    </span>
                  </div>
                  <TashkentMap
                    pickerMode
                    heightClass="h-56"
                    selectedPosition={{ lat: form.lat, lng: form.lng }}
                    onSelectPosition={(pos) =>
                      setForm((prev) => ({ ...prev, lat: pos.lat, lng: pos.lng }))
                    }
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    {t.clients.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
                  >
                    {t.clients.save}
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
