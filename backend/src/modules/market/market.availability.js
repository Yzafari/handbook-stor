const PRODUCT_ID_CHUNK_SIZE = 1000;

export async function recomputeHasAvailable(db, productIds) {
  if (productIds.length === 0) return 0;

  let updatedCount = 0;
  for (let index = 0; index < productIds.length; index += PRODUCT_ID_CHUNK_SIZE) {
    const chunk = productIds.slice(index, index + PRODUCT_ID_CHUNK_SIZE);
    updatedCount += await db.$executeRaw`
      UPDATE "MarketProduct" p
      SET "hasAvailable" = EXISTS (
        SELECT 1
        FROM "MarketListing" l
        JOIN "MarketStore" s ON s."id" = l."storeId"
        WHERE l."productId" = p."id"
          AND l."status" = 'ACTIVE'
          AND s."status" = 'APPROVED'
          AND s."financialStatus" NOT IN ('SUSPENDED','CLOSED')
      )
      WHERE p."id" = ANY(${chunk}::text[])
    `;
  }

  return updatedCount;
}

export async function recomputeForStore(db, storeId) {
  return db.$executeRaw`
    UPDATE "MarketProduct" p
    SET "hasAvailable" = EXISTS (
      SELECT 1
      FROM "MarketListing" l
      JOIN "MarketStore" s ON s."id" = l."storeId"
      WHERE l."productId" = p."id"
        AND l."status" = 'ACTIVE'
        AND s."status" = 'APPROVED'
        AND s."financialStatus" NOT IN ('SUSPENDED','CLOSED')
    )
    WHERE p."id" IN (
      SELECT "productId"
      FROM "MarketListing"
      WHERE "storeId" = ${storeId}
    )
  `;
}
