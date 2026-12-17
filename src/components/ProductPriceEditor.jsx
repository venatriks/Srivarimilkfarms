import React, { useState } from 'react';

const PER = { L: 'litre', KG: 'KG' };

// Saves once, on the button, so half-typed prices never reach customers.
export function ProductPriceEditor({ product, onSave }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const value = draft ?? String(product.price);
  const price = Number(value);
  const changed = draft !== null && price !== Number(product.price);
  const valid = value.trim() !== '' && Number.isFinite(price) && price > 0;

  async function save() {
    if (!window.confirm(`Change ${product.name} price from ₹${product.price} to ₹${price}? All pack prices will follow.`)) return;
    setSaving(true);
    try {
      if (await onSave(price)) setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label className="text-stone-500 block font-medium">
        Price (₹ per {PER[product.baseUnit] || 'unit'})
        <input
          type="number"
          min="0"
          step="0.01"
          value={value}
          disabled={saving}
          onChange={e => setDraft(e.target.value)}
          className="w-full px-2.5 py-1.5 bg-white rounded-lg border border-stone-300 font-bold text-[#042B1B]"
        />
      </label>
      {changed && (
        <div className="flex flex-wrap gap-2 mt-1.5">
          <button type="button" disabled={!valid || saving} onClick={save}
            className="rounded-lg bg-[#042B1B] px-3 py-1 text-xs font-bold text-white disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" disabled={saving} onClick={() => setDraft(null)}
            className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-bold">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
