import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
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

// Plain heading on computers; on phones a button that opens its section (owner 2 Jan 2027: short box on phones).
function SectionHeading({ open, onToggle, controls, children }) {
  return (
    <>
      <p className="max-lg:hidden font-bold text-[#0F3E2E] text-sm">{children}</p>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={controls}
        className="lg:hidden w-full min-h-11 flex items-center justify-between text-left font-bold text-[#0F3E2E] text-sm"
      >
        <span>{children}</span>
        <ChevronDown aria-hidden="true" className={`w-5 h-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
    </>
  );
}

// Shown inside the first dashboard tab (owner 2 Jan 2027: no separate coins tab).
export default function SrivariCoins() {
  const [state, setState] = useState({ loading: true, error: '', balance: 0, history: [] });
  const [showAll, setShowAll] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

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

  const { balance, history } = state;
  const canUse = balance >= COIN_BLOCK;
  const progress = Math.min(100, (balance / COIN_BLOCK) * 100);
  const historyShown = historyOpen || Boolean(state.error); // a loading problem is never hidden
  const rows = showAll ? history : history.slice(0, 5);

  return (
    <div className="space-y-4 max-lg:space-y-2" aria-label="Srivari Coins">
      <div className="rounded-2xl bg-[#0F3E2E] text-white p-4">
        <p className="text-2xl font-bold">{state.loading ? '…' : balance.toLocaleString('en-IN')} coins</p>
        <p className="text-sm text-emerald-100">Worth ₹{coinsToRupees(balance)}</p>
        <div className="mt-3 h-2 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
          <div className="h-full bg-[#D4AF37]" style={{ width: `${progress}%` }} />
        </div>
        <p className="mt-2 text-xs text-emerald-100">
          {canUse
            ? 'You can use your coins at checkout on milk and curd, up to 25% of their price.'
            : `${(COIN_BLOCK - balance).toLocaleString('en-IN')} more coins to start using them.`}
        </p>
      </div>

      <div className="text-xs text-stone-700 lg:space-y-2">
        <SectionHeading open={rulesOpen} onToggle={() => setRulesOpen(v => !v)} controls="srivari-coins-rules">How coins work</SectionHeading>
        <div id="srivari-coins-rules" className={`space-y-2 ${rulesOpen ? '' : 'max-lg:hidden'}`}>
        <p><span className="font-bold">Earn:</span> on every delivered day of a prepaid subscription, and on one-time orders paid online once they are delivered. Cow milk, buffalo milk and curd earn 4 coins per litre. Ghee, butter and paneer earn 4 coins for every ₹100. The part paid with coins does not earn.</p>
        <p><span className="font-bold">Use:</span> 4 coins = ₹1. Once you have 1000 coins, use any number of them on cow milk, buffalo milk and curd, up to 25% of the price, for orders and prepaid plans. The rest is paid by cash or online (prepaid plans: online only).</p>
        <p><span className="font-bold">Cancel or refund:</span> coins used on a cancelled order come back to you. If you cancel a prepaid plan, the undelivered days are returned as the coins you used first, then as money. Coins earned on a refunded order are taken back. Coins never expire.</p>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <SectionHeading open={historyShown} onToggle={() => setHistoryOpen(v => !v)} controls="srivari-coins-history">Coin history</SectionHeading>
          <button type="button" onClick={load} className="max-lg:hidden text-xs font-bold text-[#0F3E2E] underline">Refresh</button>
        </div>
        <div id="srivari-coins-history" className={historyShown ? '' : 'max-lg:hidden'}>
        <button type="button" onClick={load} className="lg:hidden py-1 text-xs font-bold text-[#0F3E2E] underline">Refresh</button>
        {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p>
          : state.loading ? <p className="text-sm text-stone-500">Loading…</p>
          : <CoinHistory rows={rows} />}
        {!state.loading && history.length > 5 && (
          <button type="button" onClick={() => setShowAll(v => !v)} className="mt-1 text-xs font-bold text-[#0F3E2E] underline">
            {showAll ? 'Show less' : `Show all ${history.length}`}
          </button>
        )}
        </div>
      </div>
    </div>
  );
}
