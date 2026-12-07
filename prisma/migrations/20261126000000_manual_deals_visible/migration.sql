-- Ofertas cadastradas à mão e já publicadas ficavam "em verificação" (ou "não verificada")
-- e não apareciam no site nem nas categorias. Publicar já é a confirmação do administrador:
-- passam a ACTIVE. Só mexe em ofertas manuais/sem checagem automática que nunca falharam numa consulta.
UPDATE "Deal" d
SET "availability" = 'ACTIVE',
    "priceConfirmedAt" = COALESCE(d."priceConfirmedAt", NOW())
FROM "Product" p
WHERE p."id" = d."productId"
  AND d."status" IN ('PUBLISHED', 'SCHEDULED')
  AND d."availability" IN ('UNKNOWN', 'CHECK_PENDING')
  AND d."consecutiveCheckFailures" = 0
  AND (d."origin" = 'manual' OR p."platform" = 'OTHER');
