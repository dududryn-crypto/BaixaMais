-- Central WhatsApp: categoria e subcategoria sugeridas pela IA
ALTER TABLE "WhatsappCapture" ADD COLUMN "categoryId" TEXT;
ALTER TABLE "WhatsappCapture" ADD COLUMN "subcategoryId" TEXT;
ALTER TABLE "WhatsappCapture" ADD CONSTRAINT "WhatsappCapture_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WhatsappCapture" ADD CONSTRAINT "WhatsappCapture_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Não existe mais "Pendente": tudo o que chega vai para Revisar
UPDATE "WhatsappCapture" SET "status" = 'REVIEW' WHERE "status" = 'PENDING';
