import React from 'react';


import {
  PRODUCT_PACKS,
  calculatePack,
  packLabel
} from '../lib/productPacks.mjs';

export function selectedPack(product, selection) {
  if (!selection) return null;

  try {
    return calculatePack(
      String(product.id),
      Number(selection.size),
      Number(selection.count),
      Number(product.price)
    );
  } catch {
    return null;
  }
}

// Preserve existing checkout compatibility until migration.
export function legacyQuantity(product, selection) {
  const pack = selectedPack(product, selection);
  if (!pack) return null;

  const unit = String(product.unit || '').trim().toLowerCase();

  // Only enable fractional checkout with migrated base units.
  if (pack.unit === 'L' && !/^1\s*(liter|litre|l)$/.test(unit)) {
    return null;
  }

  if (pack.unit === 'KG' && !/^1\s*kg$/.test(unit)) {
    return null;
  }

  return pack.quantity;
}

export function PackQuantitySelector({
  product,
  selection,
  onChange
}) {
  const config = PRODUCT_PACKS[String(product.id)];

  if (!config) return null;

  const result = selectedPack(product, selection);

  return (
    <div className="px-3 py-1 space-y-2 text-xs">
      <label className="block font-medium">
        Pack Size
        <select
          className="block w-full border rounded-lg px-2 py-1.5 min-h-[34px]"
          value={selection?.size || ''}
          onChange={e => onChange({
            size: Number(e.target.value),
            count: selection?.count || 1
          })}
        >
          <option value="">Select pack size</option>
          {config.sizes.map(size => (
            <option key={size} value={size}>
              {packLabel(product.id, size)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center justify-between gap-2 font-medium">
        Number of Packs
        <input
          type="number"
          min="1"
          max="100"
          step="1"
          className="w-20 min-w-0 border rounded-lg px-2 py-1 min-h-[32px]"
          value={selection?.count ?? 1}
          onChange={e => onChange({
            size: selection?.size || 0,
            count: Number(e.target.value)
          })}
        />
      </label>

      {result && (
        <div className="rounded-lg bg-emerald-50 p-2">
          <p>
            Pack Price: ₹
            {(result.packPricePaise / 100).toFixed(2)}
          </p>
          <p>
            Total Quantity: {result.quantity} {result.unit}
          </p>
          <p className="font-bold text-emerald-900">
            Total: ₹{(result.totalPaise / 100).toFixed(2)}
          </p>
        </div>
      )}

      {selection?.size > 0 &&
        legacyQuantity(product, selection) === null && (
          <p className="text-amber-700">
            This pack is not yet available for checkout.
          </p>
        )}
    </div>
  );
}
