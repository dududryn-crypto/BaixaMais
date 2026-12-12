-- Afiliados, curadoria e entrada pelo WhatsApp (não destrutiva: só adiciona)

-- AlterEnum
ALTER TYPE "AuditCategory" ADD VALUE IF NOT EXISTS 'AFFILIATE';
ALTER TYPE "AuditCategory" ADD VALUE IF NOT EXISTS 'CURATION';
ALTER TYPE "AuditCategory" ADD VALUE IF NOT EXISTS 'WHATSAPP';

-- CreateEnum
CREATE TYPE "AffiliateNetwork" AS ENUM ('AMAZON_ASSOCIATES', 'SHOPEE_AFFILIATE', 'AWIN', 'MANUAL_PORTAL');
CREATE TYPE "IntegrationStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "LinkConversionStatus" AS ENUM ('CONVERTED', 'FAILED', 'NOT_CONFIGURED', 'UNSUPPORTED', 'PASSTHROUGH', 'REJECTED');
CREATE TYPE "LinkConversionSource" AS ENUM ('WHATSAPP', 'IMPORT', 'MANUAL', 'MONITOR');
CREATE TYPE "CurationStatus" AS ENUM ('PENDING', 'APPROVED', 'REVIEW', 'REJECTED', 'SUSPENDED');
CREATE TYPE "InboundStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'DONE', 'IGNORED', 'FAILED');

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN "curationStatus" "CurationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "curationScore" INTEGER,
ADD COLUMN "curationReasons" JSONB,
ADD COLUMN "curatedAt" TIMESTAMP(3),
ADD COLUMN "suspendedReason" TEXT,
ADD COLUMN "suspendedAt" TIMESTAMP(3),
ADD COLUMN "suspendedBy" TEXT,
ADD COLUMN "showDiscount" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "originalLinkAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "affiliateCheckedAt" TIMESTAMP(3),
ADD COLUMN "origin" TEXT;

-- CreateTable
CREATE TABLE "AffiliateIntegration" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "network" "AffiliateNetwork" NOT NULL,
    "platform" "Platform" NOT NULL,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'INACTIVE',
    "allowedDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "affiliateId" TEXT,
    "config" JSONB,
    "credentialsEnc" TEXT,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestMessage" TEXT,
    "lastConversionAt" TIMESTAMP(3),
    "successCount" INTEGER NOT NULL DEFAULT 0,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AffiliateIntegration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LinkConversion" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT,
    "dealId" TEXT,
    "inboundMessageId" TEXT,
    "source" "LinkConversionSource" NOT NULL,
    "platform" "Platform",
    "storeDomain" TEXT,
    "originalUrl" TEXT NOT NULL,
    "resolvedUrl" TEXT,
    "cleanedUrl" TEXT,
    "externalId" TEXT,
    "convertedUrl" TEXT,
    "status" "LinkConversionStatus" NOT NULL,
    "message" TEXT,
    "validated" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinkConversion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InboundMessage" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "externalId" TEXT NOT NULL,
    "instance" TEXT,
    "sender" TEXT NOT NULL,
    "senderName" TEXT,
    "text" TEXT NOT NULL,
    "urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "InboundStatus" NOT NULL DEFAULT 'RECEIVED',
    "result" JSONB,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "InboundMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CurationReview" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "factors" JSONB NOT NULL,
    "discountVerdict" TEXT NOT NULL,
    "aiVerdict" TEXT,
    "aiFlags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiSummary" TEXT,
    "decision" "CurationStatus" NOT NULL,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CurationReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Deal_curationStatus_idx" ON "Deal"("curationStatus");
CREATE INDEX "AffiliateIntegration_platform_status_idx" ON "AffiliateIntegration"("platform", "status");
CREATE INDEX "LinkConversion_dealId_createdAt_idx" ON "LinkConversion"("dealId", "createdAt");
CREATE INDEX "LinkConversion_status_createdAt_idx" ON "LinkConversion"("status", "createdAt");
CREATE INDEX "LinkConversion_integrationId_createdAt_idx" ON "LinkConversion"("integrationId", "createdAt");
CREATE UNIQUE INDEX "InboundMessage_externalId_key" ON "InboundMessage"("externalId");
CREATE INDEX "InboundMessage_status_receivedAt_idx" ON "InboundMessage"("status", "receivedAt");
CREATE INDEX "CurationReview_dealId_createdAt_idx" ON "CurationReview"("dealId", "createdAt");
CREATE INDEX "CurationReview_decision_createdAt_idx" ON "CurationReview"("decision", "createdAt");

-- AddForeignKey
ALTER TABLE "LinkConversion" ADD CONSTRAINT "LinkConversion_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "AffiliateIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LinkConversion" ADD CONSTRAINT "LinkConversion_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LinkConversion" ADD CONSTRAINT "LinkConversion_inboundMessageId_fkey" FOREIGN KEY ("inboundMessageId") REFERENCES "InboundMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CurationReview" ADD CONSTRAINT "CurationReview_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
