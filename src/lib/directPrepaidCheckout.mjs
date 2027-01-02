// Full-plan prepaid checkout. Server remains authoritative for payment and delivery.
const storageKey = customerId => `srivari_direct_prepaid_v1_${customerId}`;

// Srivari Coins already set aside for this same plan by an earlier, unfinished payment (null: none started).
export function startedPrepaidCoins(storage, customerId, plan) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey(customerId)) || 'null');
    return saved?.requested && saved.fingerprint === JSON.stringify(plan) ? Number(saved.coins) || 0 : null;
  } catch { return null; }
}

// expectedPaise is the full plan price; coins (4 = Rs 1) reduce the amount paid online.
export async function runPrepaidCheckout({storage, locks, customerId, plan, expectedPaise, coins = 0, create, status, order, open, onPaid, sleep}) {
  if (!customerId || !locks?.request) throw new Error('Use a current browser supporting secure checkout locks.');
  const key = storageKey(customerId);
  const fingerprint = JSON.stringify(plan);
  return locks.request(key, {ifAvailable: true}, async lock => {
    if (!lock) throw new Error('Subscription checkout is already open in another tab.');
    let saved = JSON.parse(storage.getItem(key) || 'null');
    const save = value => { storage.setItem(key, JSON.stringify(value)); saved = value; };
    const read = async () => {
      const id = saved.id;
      const state = await status(id);
      if (String(state?.subscription_id) !== String(id) || state.billing_type !== 'prepaid' || state.recurring || state.monthly) throw new Error('Unexpected subscription payment status. Contact support.');
      return state;
    };
    const unpaid = state => state.invoice?.status !== 'paid' && !['captured', 'authorized'].includes(state.payment_attempt?.status);
    // The customer cancelled the unfinished plan from the dashboard before paying: start afresh.
    if (saved?.id && !saved.submitted) {
      const earlier = await read();
      if (earlier.subscription_status === 'Cancelled' && unpaid(earlier)) { storage.removeItem(key); saved = null; }
    }
    if (saved && saved.fingerprint !== fingerprint) throw new Error('An earlier prepaid checkout is unfinished. Restore its original plan, or cancel it from your dashboard before starting another.');
    if (!saved) {
      // Persist intent before the non-idempotent subscription creation RPC.
      save({fingerprint, expectedPaise, id: null, submitted: false});
      const created = await create();
      const row = Array.isArray(created) ? created[0] : created;
      if (!row?.id) throw new Error('Subscription creation could not be confirmed. Check your dashboard or contact support before retrying.');
      save({...saved, id: row.id});
    }
    if (!saved.id) throw new Error('Earlier subscription creation is uncertain. Contact support to reconcile it before retrying.');
    const id = saved.id;
    const paid = state => state.invoice?.status === 'paid' && state.payment_attempt?.status === 'captured' && state.subscription_status === 'Active' && state.approval_status === 'Approved';
    const finish = () => { onPaid(); storage.removeItem(key); return 'paid'; };
    let state = await read();
    if (paid(state)) return finish();
    if (saved.submitted || state.invoice?.status === 'paid' || ['captured','authorized'].includes(state.payment_attempt?.status)) return 'pending';
    if (saved.expectedPaise !== expectedPaise) throw new Error('Plan price changed. Contact support before paying the existing subscription.');
    // Once the server has made the bill, its amount (and coins) cannot change. Show it before paying.
    const useBilledAmount = billedPaise => {
      const billedCoins = (expectedPaise - Number(billedPaise)) / 25;
      if (!Number.isInteger(billedCoins) || billedCoins < 0 || billedCoins * 100 > expectedPaise) throw new Error('Server invoice differs from the displayed plan. No payment opened; contact support.');
      save({...saved, coins: billedCoins, requested: true});
      if (billedCoins !== coins) throw new Error(`Payment for this plan was already started with ${billedCoins} Srivari Coins. The amount shown is now updated; please check it and try again.`);
    };
    if (state.invoice) useBilledAmount(state.invoice.amount_due_paise);
    else save({...saved, coins, requested: true});
    let payment;
    try { payment = await order(id, coins); }
    catch (error) {
      // No bill was made (for example, the coins were refused): let the customer choose again.
      try { if (!(await read()).invoice) save({...saved, coins: 0, requested: false}); } catch { /* keep the saved choice */ }
      throw error;
    }
    if (payment.currency !== 'INR' || !payment.invoice_id) throw new Error('Server invoice differs from the displayed plan. No payment opened; contact support.');
    useBilledAmount(payment.amount_paise);
    // Mark uncertain before opening the provider; a browser crash must not reopen payment blindly.
    save({...saved, submitted: true});
    const result = await open(payment);
    if (!result?.submitted) {
      state = await read();
      if (paid(state)) return finish();
      if (state.invoice?.status === 'pending' && state.payment_attempt?.status === 'created') {
        save({...saved, submitted: false});
        return 'dismissed';
      }
      return 'pending';
    }
    for (let i = 0; i < 6; i++) {
      if (i) await sleep(2000);
      state = await read();
      if (paid(state)) return finish();
    }
    return 'pending';
  });
}
