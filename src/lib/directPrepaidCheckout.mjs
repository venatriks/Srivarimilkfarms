// Full-plan prepaid checkout. Server remains authoritative for payment and delivery.
export async function runPrepaidCheckout({storage, locks, customerId, plan, expectedPaise, create, status, order, open, onPaid, sleep}) {
  if (!customerId || !locks?.request) throw new Error('Use a current browser supporting secure checkout locks.');
  const key = `srivari_direct_prepaid_v1_${customerId}`;
  const fingerprint = JSON.stringify(plan);
  return locks.request(key, {ifAvailable: true}, async lock => {
    if (!lock) throw new Error('Subscription checkout is already open in another tab.');
    let saved = JSON.parse(storage.getItem(key) || 'null');
    const save = value => { storage.setItem(key, JSON.stringify(value)); saved = value; };
    if (saved && saved.fingerprint !== fingerprint) throw new Error('An earlier prepaid checkout is unfinished. Restore its original plan or contact support before starting another.');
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
    const read = async () => {
      const state = await status(id);
      if (String(state?.subscription_id) !== String(id) || state.billing_type !== 'prepaid' || state.recurring || state.monthly) throw new Error('Unexpected subscription payment status. Contact support.');
      return state;
    };
    const paid = state => state.invoice?.status === 'paid' && state.payment_attempt?.status === 'captured' && state.subscription_status === 'Active' && state.approval_status === 'Approved';
    const finish = () => { onPaid(); storage.removeItem(key); return 'paid'; };
    let state = await read();
    if (paid(state)) return finish();
    if (saved.submitted || state.invoice?.status === 'paid' || ['captured','authorized'].includes(state.payment_attempt?.status)) return 'pending';
    if (saved.expectedPaise !== expectedPaise) throw new Error('Plan price changed. Contact support before paying the existing subscription.');
    const payment = await order(id);
    if (Number(payment.amount_paise) !== expectedPaise || payment.currency !== 'INR' || !payment.invoice_id) throw new Error('Server invoice differs from the displayed plan. No payment opened; contact support.');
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
