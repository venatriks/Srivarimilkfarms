import React, { useState } from 'react';

// Shows the description customers see, with an Edit Description button. Saves only on the button.
export function ProductDescriptionEditor({ product, onSave }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const editing = draft !== null;
  const text = (draft ?? '').trim();
  const canSave = text !== '' && text !== (product.description || '').trim();

  async function save() {
    setSaving(true);
    try {
      if (await onSave(text)) setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="text-xs">
        <p className="text-stone-500 font-medium">Description</p>
        <p className="text-stone-700 leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{product.description || 'No description yet.'}</p>
        <button type="button" onClick={() => setDraft(product.description || '')}
          className="mt-1 text-xs font-bold text-[#0B422B] underline">
          Edit Description
        </button>
      </div>
    );
  }

  return (
    <div className="text-xs">
      <label className="text-stone-500 block font-medium">
        Description
        <textarea
          rows={4}
          autoFocus
          value={draft}
          disabled={saving}
          onChange={e => setDraft(e.target.value)}
          className="mt-1 w-full p-2.5 bg-white rounded-lg border border-stone-300 text-xs font-normal text-[#042B1B] leading-relaxed"
        />
      </label>
      <div className="flex flex-wrap gap-2 mt-1.5">
        <button type="button" disabled={!canSave || saving} onClick={save}
          className="rounded-lg bg-[#042B1B] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
          {saving ? 'Saving…' : 'Save Description'}
        </button>
        <button type="button" disabled={saving} onClick={() => setDraft(null)}
          className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-bold">
          Cancel
        </button>
      </div>
    </div>
  );
}
