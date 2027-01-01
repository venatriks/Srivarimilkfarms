import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { istDateTime } from '../lib/istDate';
import { CoinHistory, coinsToRupees } from './SrivariCoins';

export default function AdminCoins({ users = [], showToast }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({ coins: '', reason: '', mode: 'add' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: e } = await supabase.rpc('smf_admin_coin_balances');
    if (e) setError(e.message || 'Could not load coins.');
    else setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const open = async customer => {
    setSelected(customer); setHistory([]); setForm({ coins: '', reason: '', mode: 'add' });
    const { data } = await supabase.rpc('smf_admin_coin_history', { p_customer_id: customer.customer_id });
    setHistory(data || []);
  };

  const balanceOf = id => Number(rows.find(r => r.customer_id === id)?.balance || 0);

  // Customers with coins first, then everyone else so coins can be added to anyone.
  const q = search.trim().toLowerCase();
  const known = new Set(rows.map(r => r.customer_id));
  const others = users
    .filter(u => u.role !== 'admin' && !known.has(u.id))
    .map(u => ({ customer_id: u.id, name: u.name, email: u.email, phone: u.phone, balance: 0, earned: 0, used: 0 }));
  const list = [...rows, ...others].filter(r => !q
    || [r.name, r.email, r.phone].some(v => String(v || '').toLowerCase().includes(q)));

  const save = async e => {
    e.preventDefault();
    const n = parseInt(form.coins, 10);
    if (!Number.isFinite(n) || n <= 0) { showToast?.('Enter the number of coins', 'error'); return; }
    setBusy(true);
    const { data, error: e2 } = await supabase.rpc('smf_admin_adjust_coins', {
      p_customer_id: selected.customer_id,
      p_coins: form.mode === 'add' ? n : -n,
      p_reason: form.reason
    });
    setBusy(false);
    if (e2) { showToast?.(e2.message || 'Could not change coins', 'error'); return; }
    showToast?.(`Coins updated. New balance: ${data.balance}`, 'success');
    await load();
    await open({ ...selected, balance: data.balance });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif-display text-xl font-bold text-[#042B1B]">Srivari Coins</h2>
        <input
          type="search" value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search name, email or phone" aria-label="Search customers"
          className="w-full sm:w-72 px-3 py-2 rounded-xl border border-stone-300 text-sm" />
      </div>
      <p className="text-xs text-stone-500">Earned on delivered prepaid subscription days and delivered online-paid one-time orders. 4 coins = ₹1. Usable from 1000 coins, up to 25% of the milk and curd price.</p>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white divide-y divide-stone-100 max-h-[32rem] overflow-y-auto">
          {loading ? <p className="p-4 text-sm text-stone-500">Loading…</p>
            : !list.length ? <p className="p-4 text-sm text-stone-500">No customers found.</p>
            : list.slice(0, 100).map(r => (
              <button key={r.customer_id} type="button" onClick={() => open(r)}
                className={`w-full text-left p-3 flex items-center justify-between gap-3 hover:bg-stone-50 ${selected?.customer_id === r.customer_id ? 'bg-amber-50' : ''}`}>
                <span className="min-w-0">
                  <span className="block font-bold text-sm text-[#042B1B]">{r.name || 'Customer'}</span>
                  <span className="block text-xs text-stone-500">{r.email || r.phone || ''}</span>
                  {r.last_activity && <span className="block text-[11px] text-stone-400">Last: {istDateTime(r.last_activity)}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-bold text-[#042B1B]">{Number(r.balance).toLocaleString('en-IN')}</span>
                  <span className="block text-[11px] text-stone-500">₹{coinsToRupees(r.balance)}</span>
                </span>
              </button>
            ))}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          {!selected ? <p className="text-sm text-stone-500">Select a customer to see their coins or add or remove coins.</p> : (
            <div className="space-y-4">
              <div>
                <p className="font-bold text-[#042B1B]">{selected.name || 'Customer'}</p>
                <p className="text-sm">Balance: <strong>{balanceOf(selected.customer_id).toLocaleString('en-IN')}</strong> coins (₹{coinsToRupees(balanceOf(selected.customer_id))})</p>
              </div>
              <form onSubmit={save} className="space-y-2 rounded-xl bg-stone-50 p-3">
                <div className="flex gap-2">
                  <select value={form.mode} onChange={e => setForm(f => ({ ...f, mode: e.target.value }))}
                    aria-label="Add or remove" className="px-2 py-2 rounded-lg border border-stone-300 text-sm">
                    <option value="add">Add</option>
                    <option value="remove">Remove</option>
                  </select>
                  <input type="number" min="1" max="100000" step="1" inputMode="numeric" value={form.coins}
                    onChange={e => setForm(f => ({ ...f, coins: e.target.value }))} placeholder="Coins"
                    aria-label="Number of coins" className="w-28 px-3 py-2 rounded-lg border border-stone-300 text-sm" />
                </div>
                <input type="text" required minLength={3} maxLength={200} value={form.reason}
                  onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder="Reason (shown to the customer)"
                  aria-label="Reason" className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
                <button type="submit" disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#042B1B] text-white text-xs font-bold disabled:opacity-50">
                  {busy ? 'Saving…' : 'Save'}
                </button>
              </form>
              <CoinHistory rows={history} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
