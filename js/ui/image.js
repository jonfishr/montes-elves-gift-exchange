// Turns a photo the user picked into a small JPEG "data URL" that can be stored directly
// in the database. This keeps the site on Firebase's free plan (no file storage bucket
// needed), and re-encoding strips hidden photo metadata such as GPS location.

export const IMAGE_LIMITS = Object.freeze({
  maxUploadBytes: 10 * 1024 * 1024, // reject picked files larger than 10 MB
  maxSide: 640, // shrink so the longest side is at most 640 px
  maxStoredChars: 200_000, // stored image must end up under ~150 KB
  types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'],
});

export class ImageError extends Error {}

export async function shrinkImage(file) {
  if (!file) throw new ImageError('No file chosen.');
  if (!IMAGE_LIMITS.types.includes(file.type)) {
    throw new ImageError('Please choose a JPG, PNG, WebP or GIF image. (iPhone HEIC photos: take a screenshot of the photo and upload that.)');
  }
  if (file.size > IMAGE_LIMITS.maxUploadBytes) {
    throw new ImageError(`That image is ${(file.size / 1048576).toFixed(1)} MB. Please choose one under 10 MB.`);
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageError("That file couldn't be read as an image.");
  }

  let side = IMAGE_LIMITS.maxSide;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; // transparent PNGs get a white background
    g.fillRect(0, 0, w, h);
    g.drawImage(bitmap, 0, 0, w, h);
    for (const quality of [0.82, 0.7, 0.55]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= IMAGE_LIMITS.maxStoredChars) {
        bitmap.close?.();
        return url;
      }
    }
    side = Math.round(side * 0.75);
  }
  bitmap.close?.();
  throw new ImageError('That image is too detailed to shrink enough. Please try a different one.');
}

/** Only our own small JPEG data URLs are ever shown. */
export function safeImage(src) {
  return typeof src === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src) ? src : null;
}
