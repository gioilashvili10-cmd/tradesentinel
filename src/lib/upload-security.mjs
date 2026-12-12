const SAFE_RASTER_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const IMAGE_SIGNATURES = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  "image/webp": (b) =>
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  "image/gif": (b) =>
    b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61,
};

const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Check both the declared MIME type and the file signature before decoding or upload. */
export async function isSafeRasterImage(file, maxBytes) {
  if (!file || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > maxBytes) {
    return false;
  }
  const signatureCheck = IMAGE_SIGNATURES[file.type?.toLowerCase()];
  if (!SAFE_RASTER_TYPES.has(file.type?.toLowerCase()) || !signatureCheck || file.size < 12) {
    return false;
  }
  try {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    return signatureCheck(bytes);
  } catch {
    return false;
  }
}

export function safeRasterExtension(file) {
  return EXTENSIONS[file?.type?.toLowerCase()] ?? null;
}
