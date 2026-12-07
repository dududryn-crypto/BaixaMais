-- Central de Ofertas WhatsApp. Não destrutiva: só cria tipos, tabelas, colunas e índices.

ALTER TYPE "AiTask" ADD VALUE IF NOT EXISTS 'WHATSAPP_EXTRACTION';
ALTER TYPE "AiTask" ADD VALUE IF NOT EXISTS 'ADMIN_QUERY';

CREATE TYPE "CaptureStatus" AS ENUM ('PENDING', 'IN_REVIEW', 'ADDED', 'DISCARDED', 'DUPLICATE', 'REVIEW');
CREATE TYPE "CaptureValidity" AS ENUM ('VALID', 'DOUBTFUL', 'INCOMPLETE', 'EXPIRED');

ALTER TABLE "InboundMessage" ADD COLUMN "chatJid" TEXT;
ALTER TABLE "InboundMessage" ADD COLUMN "isGroup" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "InboundMessage" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE "InboundMessage" ADD COLUMN "groupId" TEXT;
ALTER TABLE "InboundMessage" ADD COLUMN "imagePath" TEXT;
ALTER TABLE "InboundMessage" ADD COLUMN "mediaType" TEXT;

CREATE TABLE "WhatsappGroup" (
    "id" TEXT NOT NULL,
    "jid" TEXT NOT NULL,
    "name" TEXT,
    "instance" TEXT,
    "monitored" BOOLEAN NOT NULL DEFAULT false,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "offerCount" INTEGER NOT NULL DEFAULT 0,
    "ignoredCount" INTEGER NOT NULL DEFAULT 0,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WhatsappGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WhatsappCapture" (
    "id" TEXT NOT NULL,
    "status" "CaptureStatus" NOT NULL DEFAULT 'PENDING',
    "validity" "CaptureValidity" NOT NULL DEFAULT 'INCOMPLETE',
    "title" TEXT,
    "brand" TEXT,
    "model" TEXT,
    "variants" TEXT,
    "storeLabel" TEXT,
    "platform" "Platform",
    "storeDomain" TEXT,
    "price" DECIMAL(12,2),
    "originalPrice" DECIMAL(12,2),
    "discountPct" INTEGER,
    "couponCode" TEXT,
    "shippingInfo" TEXT,
    "originalUrl" TEXT,
    "resolvedUrl" TEXT,
    "normalizedUrl" TEXT,
    "externalId" TEXT,
    "imageUrl" TEXT,
    "features" JSONB,
    "reasons" JSONB,
    "confidence" INTEGER NOT NULL DEFAULT 0,
    "aiUsed" BOOLEAN NOT NULL DEFAULT false,
    "dedupeKey" TEXT,
    "duplicateOfId" TEXT,
    "existingDealId" TEXT,
    "dealId" TEXT,
    "assignedToId" TEXT,
    "notes" TEXT,
    "sourcesCount" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "statusChangedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WhatsappCapture_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CaptureSource" (
    "id" TEXT NOT NULL,
    "captureId" TEXT NOT NULL,
    "inboundMessageId" TEXT,
    "groupId" TEXT,
    "groupJid" TEXT NOT NULL,
    "senderName" TEXT,
    "text" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CaptureSource_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InboundMessage_kind_status_receivedAt_idx" ON "InboundMessage"("kind", "status", "receivedAt");
CREATE INDEX "InboundMessage_groupId_receivedAt_idx" ON "InboundMessage"("groupId", "receivedAt");
CREATE UNIQUE INDEX "WhatsappGroup_jid_key" ON "WhatsappGroup"("jid");
CREATE INDEX "WhatsappGroup_monitored_idx" ON "WhatsappGroup"("monitored");
CREATE INDEX "WhatsappCapture_status_lastSeenAt_idx" ON "WhatsappCapture"("status", "lastSeenAt");
CREATE INDEX "WhatsappCapture_dedupeKey_idx" ON "WhatsappCapture"("dedupeKey");
CREATE INDEX "WhatsappCapture_platform_externalId_idx" ON "WhatsappCapture"("platform", "externalId");
CREATE INDEX "WhatsappCapture_lastSeenAt_idx" ON "WhatsappCapture"("lastSeenAt");
CREATE UNIQUE INDEX "CaptureSource_captureId_inboundMessageId_key" ON "CaptureSource"("captureId", "inboundMessageId");
CREATE INDEX "CaptureSource_groupId_idx" ON "CaptureSource"("groupId");
CREATE INDEX "CaptureSource_receivedAt_idx" ON "CaptureSource"("receivedAt");

ALTER TABLE "InboundMessage" ADD CONSTRAINT "InboundMessage_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "WhatsappGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WhatsappCapture" ADD CONSTRAINT "WhatsappCapture_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WhatsappCapture" ADD CONSTRAINT "WhatsappCapture_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WhatsappCapture" ADD CONSTRAINT "WhatsappCapture_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES "WhatsappCapture"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CaptureSource" ADD CONSTRAINT "CaptureSource_captureId_fkey" FOREIGN KEY ("captureId") REFERENCES "WhatsappCapture"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CaptureSource" ADD CONSTRAINT "CaptureSource_inboundMessageId_fkey" FOREIGN KEY ("inboundMessageId") REFERENCES "InboundMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CaptureSource" ADD CONSTRAINT "CaptureSource_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "WhatsappGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
