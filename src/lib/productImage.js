// Product photos are kept in products.image, which every visitor downloads, so shrink them before saving.
const MAX_SIDE = 1200;
const QUALITY = 0.82;

export async function prepareProductImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', QUALITY);
    // Some browsers cannot write WebP and return PNG instead.
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', QUALITY);
  } catch {
    throw new Error('This photo could not be opened. Please use a JPG, PNG or WebP photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
