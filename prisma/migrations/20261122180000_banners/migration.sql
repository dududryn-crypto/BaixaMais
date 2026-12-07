-- Banners gerenciados no painel (não destrutiva: só adiciona)

-- CreateEnum
CREATE TYPE "BannerPlacement" AS ENUM ('HOME_CAROUSEL', 'HOME_STRIP', 'FEED_SIDEBAR');

-- CreateTable
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "alt" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "imageMobilePath" TEXT,
    "linkUrl" TEXT NOT NULL,
    "placement" "BannerPlacement" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sponsored" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Banner_placement_active_sortOrder_idx" ON "Banner"("placement", "active", "sortOrder");
