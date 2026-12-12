-- Lojas principais no menu "Lojas": Mercado Livre, Amazon, Shopee e Magalu.
-- Cria as que faltam (sem mexer nas que já existem) e liga as ofertas à loja certa pelo link.
INSERT INTO "Store" ("id", "name", "slug", "website", "platform", "active", "createdAt", "updatedAt")
SELECT v.id, v.name, v.slug, v.website, v.platform::"Platform", true, NOW(), NOW()
FROM (VALUES
  ('store_mercado_livre', 'Mercado Livre', 'mercado-livre', 'https://www.mercadolivre.com.br', 'MERCADO_LIVRE'),
  ('store_amazon',        'Amazon',        'amazon',        'https://www.amazon.com.br',       'AMAZON'),
  ('store_shopee',        'Shopee',        'shopee',        'https://shopee.com.br',           'SHOPEE'),
  ('store_magalu',        'Magalu',        'magalu',        'https://www.magazineluiza.com.br','OTHER')
) AS v(id, name, slug, website, platform)
WHERE NOT EXISTS (SELECT 1 FROM "Store" s WHERE s."slug" = v.slug);

UPDATE "Deal" d SET "storeId" = s."id"
FROM "Store" s
WHERE s."slug" = CASE
    WHEN COALESCE(d."originalLink", '') || ' ' || COALESCE(d."affiliateLink", '') ~* '(magazineluiza\.com|magalu\.com|magazinevoce\.com|maga\.lu)' THEN 'magalu'
    WHEN COALESCE(d."originalLink", '') || ' ' || COALESCE(d."affiliateLink", '') ~* '(mercadoli[vb]re\.com|meli\.la)' THEN 'mercado-livre'
    WHEN COALESCE(d."originalLink", '') || ' ' || COALESCE(d."affiliateLink", '') ~* '(amazon\.com|amzn\.to|//a\.co/)' THEN 'amazon'
    WHEN COALESCE(d."originalLink", '') || ' ' || COALESCE(d."affiliateLink", '') ~* '(shopee\.com|shope\.ee)' THEN 'shopee'
  END
  AND d."isDemo" = false
  AND (d."storeId" IS NULL OR d."storeId" <> s."id");
