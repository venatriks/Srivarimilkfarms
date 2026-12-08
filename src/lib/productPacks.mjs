export const PRODUCT_PACKS = Object.freeze({
  p1: { unit: 'L', sizes: [500, 1000, 5000, 10000] },
  p2: { unit: 'KG', sizes: [500, 1000, 5000] },
  p3: { unit: 'KG', sizes: [250, 500, 1000, 5000, 10000] },
  p4: { unit: 'L', sizes: [250, 500, 1000, 5000, 10000] },
  p5: { unit: 'KG', sizes: [500, 1000, 5000] },
  p6: { unit: 'L', sizes: [500, 1000, 5000, 10000] }
});

export function calculatePack(productId, size, count, basePrice) {
  const config = PRODUCT_PACKS[productId];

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

export function packLabel(productId, size) {
  const config = PRODUCT_PACKS[productId];

  if (!config || !config.sizes.includes(size)) {
    throw new Error('Invalid pack size');
  }

  if (size >= 1000) {
    return `${size / 1000}${config.unit}`;
  }

  return `${size}${config.unit === 'L' ? 'ML' : 'G'}`;
}
