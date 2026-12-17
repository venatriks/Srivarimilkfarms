// Built-in values, used until the live pack settings load (or if they cannot).
export const PRODUCT_PACKS = Object.freeze({
  p1: { unit: 'L', sizes: [500, 1000, 5000, 10000] },
  p2: { unit: 'KG', sizes: [500, 1000, 5000], approvalRequired: true },
  p3: { unit: 'KG', sizes: [250, 500, 1000, 5000], approvalRequired: true },
  p4: { unit: 'L', sizes: [250, 500, 1000, 5000, 10000] },
  p5: { unit: 'KG', sizes: [500, 1000, 5000], approvalRequired: true },
  p6: { unit: 'L', sizes: [500, 1000, 5000, 10000] }
});

let livePacks = {};

// Rows of product_pack_config. The database stays the authority on price.
export function setPackConfig(rows) {
  livePacks = Object.fromEntries((rows || []).map(row => [
    String(row.product_id),
    {
      unit: row.base_unit,
      sizes: [...row.allowed_sizes].sort((a, b) => a - b),
      approvalRequired: row.approval_required === true
    }
  ]));
}

export const packConfig = productId =>
  livePacks[String(productId)] || PRODUCT_PACKS[String(productId)];

export const requiresApproval = productId =>
  packConfig(productId)?.approvalRequired === true;

export function defaultPackSelection(productId) {
  const sizes = packConfig(productId)?.sizes || [];
  return { size: sizes.includes(1000) ? 1000 : sizes[0] || 1000, count: 1 };
}

export function formatPackSize(size, unit) {
  return size >= 1000
    ? `${size / 1000}${unit}`
    : `${size}${unit === 'L' ? 'ML' : 'G'}`;
}

export function calculatePack(productId, size, count, basePrice) {
  const config = packConfig(productId);

  if (!config || !config.sizes.includes(size)) {
    throw new Error('Invalid pack size');
  }

  if (!Number.isSafeInteger(count) || count < 1 || count > 100) {
    throw new Error('Invalid pack count');
  }

  const pricePaise = Math.round(Number(basePrice) * 100);

  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) {
    throw new Error('Invalid product price');
  }

  const packPricePaise = Math.round(pricePaise * size / 1000);

  return {
    productId,
    packSize: size,
    packCount: count,
    unit: config.unit,
    quantity: size * count / 1000,
    packPricePaise,
    totalPaise: packPricePaise * count
  };
}

// Never throws: a pack size that is no longer sold must not break the cart.
export function packLabel(productId, size) {
  return formatPackSize(size, packConfig(productId)?.unit || 'L');
}
