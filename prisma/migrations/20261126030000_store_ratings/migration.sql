-- Avaliação das lojas pelos visitantes (1 a 5 estrelas)
CREATE TABLE "StoreRating" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "visitorHash" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreRating_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StoreRating_stars_check" CHECK ("stars" BETWEEN 1 AND 5)
);

CREATE UNIQUE INDEX "StoreRating_storeId_visitorHash_key" ON "StoreRating"("storeId", "visitorHash");
CREATE INDEX "StoreRating_storeId_idx" ON "StoreRating"("storeId");

ALTER TABLE "StoreRating" ADD CONSTRAINT "StoreRating_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
