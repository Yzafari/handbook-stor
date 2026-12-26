import { S3Client, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

/**
 * کلاینت S3 برای سکوکلاود.
 *
 * سکوکلاود یک فضای S3-compatible با endpoint اختصاصی است. آدرس‌دهی path-style
 * لازم است، چون bucket در زیردامنهٔ سرور نیست (نه `bucket.s3.sakoostorage.ir`).
 */
let cachedClient = null;

export function isS3Configured() {
  return Boolean(env.S3_ENDPOINT && env.S3_ACCESS_KEY && env.S3_SECRET_KEY && env.S3_BUCKET_NAME);
}

function getClient() {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: env.S3_REGION || 'iran-central',
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
      },
    });
  }
  return cachedClient;
}

/** همهٔ فایل‌های PDF باکت را برمی‌گرداند؛ صفحه‌صفحه، چون ListObjectsV2 تا ۱۰۰۰ مورد می‌دهد. */
export async function listStandardObjects(prefix = '') {
  const objects = [];
  let continuationToken;

  do {
    const page = await getClient().send(new ListObjectsV2Command({
      Bucket: env.S3_BUCKET_NAME,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    }));

    for (const object of page.Contents ?? []) {
      if (!object.Key || object.Key.endsWith('/')) continue;
      if (!object.Key.toLowerCase().endsWith('.pdf')) continue;
      objects.push(object);
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

/** لینک دانلود امضاشده برای یک فایل. کلید محرمانه هرگز به اپ نمی‌رسد. */
export async function createDownloadUrl(key, expiresIn = env.S3_PRESIGN_EXPIRES_SECONDS) {
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: key, ResponseContentType: 'application/pdf' }),
    { expiresIn },
  );
}