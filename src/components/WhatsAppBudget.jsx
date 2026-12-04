import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const money = value =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR'
  }).format(Number(value || 0) / 100);

export default function WhatsAppBudget() {
  const [budget, setBudget] = useState(null);
  const [newLimit, setNewLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadBudget() {
    setBusy(true);
    setError('');

    try {
      const { data, error } = await supabase.rpc(
        'smf_whatsapp_admin_budget'
      );

      if (error) throw error;

      setBudget(data);
    } catch (err) {
      setError(err.message || 'Unable to load budget');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadBudget();
  }, []);

  async function increaseBudget(event) {
    event.preventDefault();

    const amount = Number(newLimit);
    const paise = Math.round(amount * 100);

    if (
      !Number.isSafeInteger(paise) ||
      paise <= Number(budget?.limit_paise || 0)
    ) {
      setError('Enter a limit higher than the current budget.');
      return;
    }

    if (!window.confirm(
      `Increase this month's WhatsApp budget to ${money(paise)}? ` +
      'This does not recharge your Meta wallet.'
    )) return;

    setBusy(true);
    setError('');
    setNotice('');

    try {
      const { data, error } = await supabase.rpc(
        'smf_whatsapp_admin_budget',
        { p_new_limit_paise: paise }
      );

      if (error) throw error;

      setBudget(data);
      setNewLimit('');
      setNotice('Monthly budget increased successfully.');
    } catch (err) {
      setError(err.message || 'Budget update failed');
    } finally {
      setBusy(false);
    }
  }

  const percent = budget
    ? Math.min(
        100,
        Number(budget.reserved_paise) /
        Math.max(1, Number(budget.limit_paise)) * 100
      )
    : 0;

  return (
    <section className="mb-6 rounded-xl border border-stone-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">
            WhatsApp Monthly Budget
          </h2>
          <p className="text-sm text-stone-500">
            Spending protection and manual budget control
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={loadBudget}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mb-3 text-sm text-green-700">
          {notice}
        </p>
      )}

      {!budget && busy && <p>Loading budget...</p>}

      {budget && (
        <>
          <p className="mb-3 text-sm text-stone-500">
            Billing month: {budget.month_start}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ['Monthly limit', budget.limit_paise],
              ['Reserved expenditure', budget.reserved_paise],
              ['Remaining budget', budget.remaining_paise]
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-stone-50 p-4">
                <p className="text-sm text-stone-500">{label}</p>
                <p className="text-xl font-bold">{money(value)}</p>
              </div>
            ))}
          </div>

          <div className="my-4 h-3 overflow-hidden rounded-full bg-stone-200">
            <div
              className={percent >= 100 ? 'h-full bg-red-600' : 'h-full bg-green-600'}
              style={{ width: `${percent}%` }}
            />
          </div>

          {budget.limit_reached_at && (
            <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">
              WhatsApp budget limit reached.
              Paid messages requiring unavailable funds are blocked.
              Eligible free messages can continue.
            </div>
          )}

          <form onSubmit={increaseBudget}
            className="flex flex-wrap items-end gap-3">

            <label className="text-sm">
              New monthly limit (INR)
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                disabled={busy}
                value={newLimit}
                onChange={e => setNewLimit(e.target.value)}
                className="mt-1 block rounded-lg border p-2"
                placeholder="Enter new total limit"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-50"
            >
              Increase budget
            </button>
          </form>

          <p className="mt-3 text-xs text-stone-500">
            Reserved expenditure is an estimate, not actual Meta billing.
            Increasing this limit does not add funds to your Meta wallet.
            The default monthly budget resets to ₹500 each month.
          </p>
        </>
      )}
    </section>
  );
}
