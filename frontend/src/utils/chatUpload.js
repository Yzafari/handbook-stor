export const CHAT_ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_MAX_DIMENSION = 1600;
export const IMAGE_JPEG_QUALITY = 0.8;

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_FILE_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function isSupportedChatFile(file) {
  return Boolean(file) && (ALLOWED_IMAGE_TYPES.has(file.type) || ALLOWED_FILE_TYPES.has(file.type));
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('خواندن تصویر ناموفق بود.'));
    };
    image.src = url;
  });
}

/**
 * Downsample the image so its long side is at most 1600px and re-encode it as
 * JPEG quality 0.8. PNG input becomes JPEG too, which cuts size by ~70-80%.
 */
export async function compressImageFile(file) {
  const image = await loadImageElement(file);
  const scale = Math.min(
    1,
    IMAGE_MAX_DIMENSION / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height)
  );
  const width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  const blob = await new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/jpeg', IMAGE_JPEG_QUALITY);
  });
  if (!blob) throw new Error('فشرده‌سازی تصویر ناموفق بود.');

  const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
}

export async function prepareChatFile(file) {
  if (!file) throw new Error('فایلی انتخاب نشده است.');
  if (ALLOWED_IMAGE_TYPES.has(file.type)) {
    const compressed = await compressImageFile(file);
    if (compressed.size > CHAT_ATTACHMENT_MAX_BYTES) {
      throw new Error('حجم تصویر پس از فشرده‌سازی هنوز بیش از ۲ مگابایت است.');
    }
    return compressed;
  }
  if (!ALLOWED_FILE_TYPES.has(file.type)) {
    throw new Error('فقط تصویر، PDF و فایل Word (doc/docx) مجاز است.');
  }
  if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error('حجم فایل نباید بیشتر از ۲ مگابایت باشد.');
  }
  return file;
}

export function requestCurrentLocation() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
