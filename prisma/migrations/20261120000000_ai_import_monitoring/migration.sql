-- Importação com IA, galeria de imagens, subcategorias, encerramento/reativação e auditoria.
-- Somente ADIÇÕES: nenhuma tabela, coluna ou dado existente é removido ou alterado.

-- AlterEnum
ALTER TYPE "DealAvailability" ADD VALUE IF NOT EXISTS 'ERROR';
ALTER TYPE "AiTask" ADD VALUE IF NOT EXISTS 'PRODUCT_ANALYSIS';

-- CreateEnum
CREATE TYPE "AuditCategory" AS ENUM ('IMPORT', 'AI', 'EXTRACTION', 'PRICE_CHECK', 'DEAL_ENDED', 'DEAL_REACTIVATED', 'STATUS_CHANGE', 'API_ERROR', 'WORKER_ERROR');
CREATE TYPE "AuditLevel" AS ENUM ('INFO', 'WARN', 'ERROR');

-- AlterTable
ALTER TABLE "Category" ADD COLUMN "parentId" TEXT;

ALTER TABLE "Product" ADD COLUMN "subcategoryId" TEXT,
ADD COLUMN "sellerId" TEXT,
ADD COLUMN "sellerName" TEXT,
ADD COLUMN "condition" TEXT,
ADD COLUMN "productType" TEXT,
ADD COLUMN "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "features" JSONB,
ADD COLUMN "filterSuggestions" JSONB,
ADD COLUMN "dataIssues" JSONB;

ALTER TABLE "Deal" ADD COLUMN "freeShipping" BOOLEAN,
ADD COLUMN "installmentsText" TEXT,
ADD COLUMN "endedAt" TIMESTAMP(3),
ADD COLUMN "endedReason" TEXT,
ADD COLUMN "autoReactivate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "importedAt" TIMESTAMP(3),
ADD COLUMN "sourceInfo" JSONB;

ALTER TABLE "PriceHistory" ADD COLUMN "availability" "DealAvailability",
ADD COLUMN "checkStatus" TEXT NOT NULL DEFAULT 'OK';

ALTER TABLE "AiAnalysis" ADD COLUMN "inputHash" TEXT;

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "localPath" TEXT,
    "sha256" TEXT,
    "mimeType" TEXT,
    "bytes" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'REMOTE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "category" "AuditCategory" NOT NULL,
    "level" "AuditLevel" NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "dealId" TEXT,
    "productId" TEXT,
    "context" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Category_parentId_idx" ON "Category"("parentId");
CREATE INDEX "Product_subcategoryId_idx" ON "Product"("subcategoryId");
CREATE INDEX "Deal_availability_lastCheckedAt_idx" ON "Deal"("availability", "lastCheckedAt");
CREATE INDEX "AiAnalysis_inputHash_idx" ON "AiAnalysis"("inputHash");
CREATE UNIQUE INDEX "ProductImage_productId_sourceUrl_key" ON "ProductImage"("productId", "sourceUrl");
CREATE INDEX "ProductImage_sha256_idx" ON "ProductImage"("sha256");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_category_createdAt_idx" ON "AuditLog"("category", "createdAt");
CREATE INDEX "AuditLog_dealId_idx" ON "AuditLog"("dealId");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
