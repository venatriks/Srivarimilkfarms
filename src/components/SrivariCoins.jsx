import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { istDateTime } from '../lib/istDate';

// Srivari Coins: 4 coins = ₹1. From 1000 coins, any number can be used, up to 25% of the price
// on cow milk, buffalo milk and curd. Earned on delivered prepaid subscription days and delivered online-paid one-time orders.
export const COINS_PER_RUPEE = 4;
export const COIN_BLOCK = 1000;

const PRODUCT_NAMES = { p1: 'Cow milk', p2: 'Ghee', p3: 'Paneer', p4: 'Curd', p5: 'Butter', p6: 'Buffalo milk' };

const KIND_LABELS = {
  earn: 'Earned',
  earn_reversal: 'Removed',
  redeem: 'Used',
  redeem_return: 'Returned',
  admin_add: 'Added by Srivari',
  admin_remove: 'Removed by Srivari'
};

export const coinsToRupees = coins => (Number(coins || 0) / COINS_PER_RUPEE).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function CoinHistory({ rows }) {
  if (!rows?.length) {
    return <p className="text-sm text-stone-500">No coins yet.</p>;
  }
  return (
    <ul className="divide-y divide-stone-100">
      {rows.map(row => (
        <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-bold text-[#0F3E2E]">{KIND_LABELS[row.kind] || row.kind}</p>
            <p className="text-xs text-stone-600">
              {row.delivery_date
                ? `${PRODUCT_NAMES[row.product] || 'Delivery'} delivered on ${String(row.delivery_date).split('-').reverse().join('-')}`
                : row.note || ''}
              {row.reference ? ` · ${row.reference}` : ''}
            </p>
            <p className="text-[11px] text-stone-400">{istDateTime(row.created_at)}</p>
          </div>
          <span className={`shrink-0 font-bold ${row.coins > 0 ? 'text-green-700' : 'text-red-700'}`}>
            {row.coins > 0 ? '+' : ''}{row.coins}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function SrivariCoins() {
  const [state, setState] = useState({ loading: true, error: '', balance: 0, history: [] });

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    const { data, error } = await supabase.rpc('smf_my_coins');
    if (error) {
      setState({ loading: false, error: 'Could not load your coins. Please try again.', balance: 0, history: [] });
      return;
    }
    setState({ loading: false, error: '', balance: Number(data?.balance || 0), history: data?.history || [] });
  }, []);

  useEffect(() => { load(); }, [load]);

  const { balance } = state;
  const blocks = Math.floor(balance / COIN_BLOCK);
  const toNext = COIN_BLOCK - (balance % COIN_BLOCK);
  const progress = Math.min(100, ((balance % COIN_BLOCK) / COIN_BLOCK) * 100);

  return (
    <section className="space-y-6" aria-label="Srivari Coins">
      <div className="rounded-2xl bg-[#0F3E2E] text-white p-5 sm:p-6 shadow-md">
        <p className="text-xs uppercase tracking-wider text-[#D4AF37] font-bold">Srivari Coins</p>
        <p className="mt-1 text-3xl font-bold">{state.loading ? '…' : balance.toLocaleString('en-IN')} coins</p>
        <p className="text-sm text-emerald-100">Worth ₹{coinsToRupees(balance)}</p>
        <div className="mt-4 h-2 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
          <div className="h-full bg-[#D4AF37]" style={{ width: `${blocks > 0 ? 100 : progress}%` }} />
        </div>
        <p className="mt-2 text-sm text-emerald-100">
          {blocks > 0
            ? `You can use your coins (worth ₹${coinsToRupees(balance)}) on milk and curd, up to 25% of their price.`
            : `${toNext} more coins to start using them.`}
        </p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-700 space-y-1">
        <p className="font-bold text-[#0F3E2E]">How coins work</p>
        <p>Earn coins on every delivered day of a prepaid subscription, and on one-time orders paid online once they are delivered (the part paid with coins does not earn). Cow milk, buffalo milk and curd earn 4 coins per litre. Ghee, butter and paneer earn 4 coins for every ₹100 of their price.</p>
        <p>4 coins = ₹1. Once you have 1000 coins, use any number of them on cow milk, buffalo milk and curd, up to 25% of their price; the rest is paid by cash or online. Coins never expire.</p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-bold text-[#0F3E2E]">Coin history</h3>
          <button type="button" onClick={load} className="text-xs font-bold text-[#0F3E2E] underline">Refresh</button>
        </div>
        {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p>
          : state.loading ? <p className="text-sm text-stone-500">Loading…</p>
          : <CoinHistory rows={state.history} />}
      </div>
    </section>
  );
}
