# BaixaMais

Plataforma brasileira de ofertas afiliadas com **histórico de preço verificado**, carrinho e lista de desejos com aviso de queda de preço, Central de Ofertas WhatsApp e painel administrativo.

> **Modo manual (06/12/2026):** as integrações com APIs de lojas (Mercado Livre, Amazon, Shopee, Awin), o Radar, a importação por link e o monitoramento automático de preço foram removidos. Ofertas são cadastradas e conferidas pela equipe; Evolution/WhatsApp e IA continuam. Os arquivos originais estão em `backups/apis-de-lojas-2026-12-06.zip`.

> O projeto se chamava "Faísca Ofertas". Nomes internos (banco `faisca_ofertas`, prefixo Redis `faisca`, header `x-faisca-token` do webhook do WhatsApp, chave de derivação de segredos) foram mantidos de propósito: trocá-los quebraria bancos existentes, segredos cifrados e integrações já configuradas.

## BaixaMais — o que entrou no rebranding

| Recurso | Onde | Observações |
|---|---|---|
| Identidade azul (logo, tokens, favicon, PWA, Open Graph) | `src/app/globals.css`, `src/components/ui/logo.tsx`, `src/app/manifest.ts`, `public/images/` | Nome vem de `src/config/site.ts`; o valor antigo de `NEXT_PUBLIC_SITE_NAME` ("Faísca Ofertas") é ignorado automaticamente |
| Contas de clientes | `/entrar`, `/cadastro`, `/conta` | Sessão própria (cookie `bm_user`), separada do painel; exclusão de conta pelo próprio usuário (LGPD) |
| Carrinho e lista de desejos | `/carrinho`, `/lista-de-desejos`, `src/services/lists/` | Visitante: salvo no servidor pelo cookie anônimo; ao entrar, os itens migram para a conta. Sem checkout: a compra é feita na loja |
| Aviso de queda de preço | `onDealPriceChanged()` chamado quando a equipe baixa o preço | Aviso dentro do site (não há e-mail configurado) |
| Painel | `/admin/listas` | Métricas agregadas (sem dados pessoais) |


> **Estado desta entrega:** o código foi escrito em um ambiente sem acesso ao registro npm. Foram verificados ali: a migração SQL (aplicada no PostgreSQL 16 como usuário não-superusuário), restrições de integridade, a consulta SQL de analytics, o script de backup, a sintaxe de todos os scripts shell, 70 testes unitários das regras de negócio (todos passando) e a tipagem estrita dos módulos de domínio. **Não foi possível executar `npm install`, `next build`, `prisma generate` nem o `tsc` completo.** O primeiro passo na sua máquina é rodar `npm run check` (seção 3) e corrigir qualquer erro de tipagem/build que aparecer.

---

## 1. Stack e decisões técnicas

| Item | Escolha | Por quê |
|---|---|---|
| Framework | Next.js 15.5 (patch mais recente da linha 15.5, com correções de segurança) (App Router) + React 19 + TypeScript estrito | Pedido no briefing; versões fixadas no `package.json` |
| Estilo | Tailwind CSS 4 (tokens em `src/app/globals.css`) | Sem biblioteca de componentes extra |
| Banco | PostgreSQL + Prisma 6 | `Decimal(12,2)` para todo valor monetário |
| Filas | BullMQ + Redis | 7 filas separadas, retentativas, backoff, deduplicação |
| Autenticação | **Sessões próprias em banco** (não Auth.js) | Só há login por e-mail/senha de admins; sessões em banco permitem revogar, expirar por inatividade e validar a cada request sem JWT. Menos dependências e menos superfície. |
| Hash de senha | `scrypt` nativo do Node (N=2¹⁵) | Recomendado pela OWASP, sem dependência nativa |
| Gráficos | SVG próprio | Evita biblioteca de gráficos |
| Ícones | lucide-react | Pedido no briefing |
| IA | Interface `AiProvider` + implementação Anthropic | Trocar de fornecedor = nova classe, sem mexer nas regras |

Outras decisões documentadas no código:
- **Estado editorial x disponibilidade são separados**: `status` (DRAFT, SCHEDULED, PUBLISHED, PAUSED, UNPUBLISHED) é decidido pelo admin; `availability` (ACTIVE, PRICE_CHANGED, OUT_OF_STOCK, UNAVAILABLE, EXPIRED, PAUSED, CHECK_PENDING, UNKNOWN) é decidido pelo monitoramento. Uma oferta só aparece nas listas se ambos permitirem (`liveDealWhere()` em `src/services/products/deals.ts`).
- **Botão de compra aponta direto para o link afiliado** (sem redirecionamento intermediário). O clique é registrado em paralelo via `sendBeacon`.
- **Pontuação é determinística** (regras explicáveis em `deal-scorer.ts`); a IA só redige justificativas e textos, e passa por um filtro que remove afirmações sem comprovação (`guardClaims`).
- **Datas de formulário** são interpretadas no horário de Brasília, independentemente do fuso da VPS.

## 2. Estrutura

```
src/
  app/
    (public)/            site público: home, /ofertas, /ofertas/[slug], /categorias, /busca, páginas institucionais
    admin/login/         login
    admin/(panel)/       painel protegido: dashboard, ofertas, importar, radar, categorias, analytics,
                         conversoes, integracao, alertas, configuracoes + actions.ts (server actions)
    api/                 health, track/view, track/click, integrations/mercadolivre/{connect,callback}
    sitemap.ts robots.ts
  components/            ui/, layout/, products/, admin/
  services/
    integrations/        contrato StoreProvider + registro de lojas
    mercadolivre/        url.ts (puro), mappers.ts (puro), client.ts, oauth.ts, provider.ts
    ai/                  ai-provider, ai-runtime, deal-analyzer, deal-scorer, product-classifier,
                         description-generator, price-analyzer, deal-validator
    radar/               radar.ts (pesquisa + candidatos), automation.ts (editorial + modo automático)
    monitoring/          availability-state.ts (máquina de estados pura), monitor.ts, alerts.ts
    products/            deals.ts, importer.ts
    analytics/           tracking.ts, reports.ts
    settings/            configurações tipadas (tabela Setting)
    jobs/                processadores das filas
  lib/                   auth/, db/, security/, validation/, queue/, utils/, env.ts
workers/index.ts         processo dos workers (PM2: faisca-worker)
prisma/                  schema.prisma, migrations/, seed.ts
tests/unit, tests/integration
scripts/                 preflight, banco, instalação, deploy, nginx, backup, health
deploy/nginx/            template do server block
```

## 3. Rodando localmente

Pré-requisitos: Node 20.18+ (recomendado 22), PostgreSQL 14+, Redis 6+ (ou Docker).

```bash
cp .env.example .env    # Windows: veja a seção "Windows (PowerShell)" abaixo
# Edite .env: AUTH_SECRET (openssl rand -base64 48), ADMIN_EMAIL, ADMIN_PASSWORD (12+ caracteres, letras e números)
# Para ver o layout com dados fictícios marcados como demonstração: SEED_DEMO=true

# Banco/Redis via Docker (portas 55432/56379 só em 127.0.0.1):
docker compose -f docker-compose.dev.yml up -d
# então, no .env:
# DATABASE_URL=postgresql://faisca:faisca-dev@127.0.0.1:55432/faisca_ofertas?schema=public
# REDIS_URL=redis://127.0.0.1:56379/0

npm install
npx prisma migrate deploy      # aplica prisma/migrations
npm run db:seed                # admin inicial + categorias (+ demonstração se SEED_DEMO=true)
npm run dev                    # http://localhost:3210  (painel: /admin)
npm run worker                 # em outro terminal: filas, Radar e monitoramento
```

### Windows (PowerShell)

Use `npm.cmd` no PowerShell (evita o bloqueio de scripts `.ps1` pela política de execução). Todos os scripts do `package.json` são multiplataforma: a porta é lida por `scripts/node/next.mjs` (ambiente > `.env` > 3210), sem `${VAR}`, então `cross-env` não é necessário.

**Serviços:** PostgreSQL é **obrigatório** (sem ele as páginas mostram "Site temporariamente indisponível" com a causa). Redis é **opcional** para o site e **obrigatório** para os workers (filas, Radar, monitoramento).

Caminho sem Docker (PostgreSQL embutido no projeto, dados em `.postgres-data\`):

```powershell
cd C:\caminho\faisca-ofertas
npm.cmd run setup:env                 # cria/completa o .env (backup automático; não sobrescreve valores preenchidos)
npm.cmd install
npm.cmd run db:local -- --setup       # 1ª vez: sobe o banco, aplica migrações e seed (deixe esta janela aberta)
npm.cmd run dev                       # em outra janela: http://localhost:3210
```

Nas próximas vezes basta `npm.cmd run dev:local` (banco + site no mesmo terminal).

Com Docker Desktop (também traz o Redis): `docker compose -f docker-compose.dev.yml up -d`, depois `npx.cmd prisma migrate deploy`, `npm.cmd run db:seed` e `npm.cmd run dev`.

Outros comandos:

```powershell
npm.cmd run worker        # workers em outro terminal (precisa de Redis e PostgreSQL)
npm.cmd run dev:all       # site + workers no mesmo terminal (precisa de Redis)
npm.cmd run dev:local     # banco embutido + site no mesmo terminal
npm.cmd run build         # build de produção
npm.cmd start             # produção (se não houver build, roda o build antes)
npm.cmd run diagnostico   # testa tudo e grava logs\diagnostico-latest.txt
$env:PORT = "3211"; npm.cmd run dev   # outra porta só nesta janela
```

Gerar uma chave manualmente (Windows ou Linux): `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`; no Linux também `openssl rand -hex 32`.

Sem Docker: instale PostgreSQL 16 para Windows, crie usuário/banco próprios e ajuste `DATABASE_URL`; para Redis use WSL ou Memurai, ou deixe sem Redis (o site funciona, os workers não).

Os arquivos `scripts/*.sh` são apenas para a VPS Linux (o `.gitattributes` força fim de linha LF neles). A pasta `workers/` não é um pacote separado: usa as dependências da raiz.

### Verificação completa (faça isto primeiro)

```bash
npm run check          # tsc --noEmit + testes unitários + next build
SHADOW_DATABASE_URL=... npm run db:check-drift   # confirma que a migração bate com o schema
```

A migração `20261118000000_init` foi escrita a partir do `schema.prisma` e testada no PostgreSQL. Se `db:check-drift` acusar diferença, gere uma migração corretiva com `npx prisma migrate dev --name ajuste`.

## 4. Testes

```bash
npm run test:unit
# Integridade do banco (use um banco descartável):
TEST_DATABASE_URL=postgresql://.../faisca_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://.../faisca_test npm run test:integration
# Rotas críticas e autenticação contra o servidor rodando:
TEST_BASE_URL=http://localhost:3210 npm run test:integration
```

Cobertura: dinheiro/decimais, URLs e mapeamento do Mercado Livre, histórico e anomalias de preço, pontuação e falso desconto, validação de publicação, filtro de afirmações da IA, máquina de estados de disponibilidade (falha temporária ≠ esgotado), senhas, login com limite de tentativas, sanitização, criptografia de tokens, formulários, analytics; integração: unicidade, `Restrict`/`Cascade`, Decimal, proteção do painel, CSRF do tracking, cabeçalhos de segurança, sitemap/robots.

## 5. Segurança implementada

- Sessão: token aleatório de 256 bits em cookie `httpOnly`, `SameSite=Lax`, `Secure` e prefixo `__Host-` em produção; só o SHA-256 vai para o banco; expiração absoluta (7 dias) e por inatividade (12 h); admin desativado perde acesso imediatamente.
- Proteção do painel em duas camadas: middleware (sem cookie → login) e validação no servidor em **toda** página e Server Action (`requireAdmin`, com papéis OWNER/ADMIN/EDITOR).
- Login: limite por IP (anônimo, via HMAC) e por e-mail, tempo de resposta equalizado, mensagem genérica. Nginx adiciona `limit_req` no `/admin/login` e `/api/`.
- CSRF: Server Actions do Next verificam Origin/Host; rotas de tracking exigem mesma origem; OAuth usa `state` aleatório comparado em tempo constante.
- SQL injection: somente API parametrizada do Prisma e `Prisma.sql` com placeholders.
- XSS: React escapa tudo; conteúdo de admin/API/IA é sanitizado antes de salvar; URLs só `http(s)`; CSP, `X-Frame-Options: DENY`, `nosniff`.
- Tokens OAuth do Mercado Livre cifrados (AES-256-GCM, chave derivada de `AUTH_SECRET`).
- Chaves de API só no servidor; nada sensível em `NEXT_PUBLIC_*`.
- Analytics sem dados pessoais: sem IP, referrer reduzido ao domínio, sessão = ID aleatório, robôs ignorados.

## 6. Deploy isolado na VPS

Nada aqui altera configurações globais, outros sites, outros bancos ou outros processos PM2.

```bash
# 0) Pré-verificação SOMENTE LEITURA (porta, PM2, Nginx, Redis, DNS):
bash scripts/vps-preflight.sh ofertas.seudominio.com.br 3210

# 1) Banco e usuário exclusivos:
sudo -u postgres bash scripts/setup-database.sh faisca faisca_ofertas

# 2) .env de produção (NODE_ENV=production, APP_URL=https://..., REDIS_URL com índice livre, ex.: /7)
cp .env.example .env && nano .env && chmod 600 .env

# 3) Instalação: dependências, Prisma, migrações, seed, build
bash scripts/install.sh

# 4) Processos PM2 próprios (faisca-web e faisca-worker):
pm2 startOrReload ecosystem.config.cjs && pm2 save

# 5) Nginx só para este domínio (aborta se o domínio já estiver em outro arquivo; valida com nginx -t):
sudo bash scripts/install-nginx.sh ofertas.seudominio.com.br 3210

# 6) SSL (Certbot altera apenas o server block deste domínio):
sudo certbot --nginx -d ofertas.seudominio.com.br --redirect

# Atualizações futuras:
bash scripts/deploy.sh      # backup → deps → migrações → build → reload só dos faisca-* → health check
```

**Nunca** use `pm2 restart all`, `pm2 delete all` ou `pm2 kill` na VPS compartilhada.

Backup diário (crontab do usuário da aplicação):
```
15 3 * * * cd /caminho/faisca && bash scripts/backup.sh >> logs/backup.log 2>&1
*/5 * * * * cd /caminho/faisca && bash scripts/healthcheck.sh >/dev/null || pm2 restart faisca-web
```
Restauração: `pg_restore --clean --no-owner -d "postgresql://usuario:senha@127.0.0.1:5432/faisca_ofertas" backups/faisca-AAAAMMDD-HHMMSS.dump`

Health check: `GET /api/health` → `{"status":"ok"|"degraded"|"error","db":true,"redis":true}` (503 se o banco cair).

## 7. Fluxo de trabalho no painel

1. **Cadastrar oferta**: em Ofertas → Cadastrar oferta, ou na Central WhatsApp (abre o formulário preenchido com título, preço, cupom e link da mensagem).
2. Cole o **seu link de afiliado**, confira o preço na loja, envie a imagem e salve o rascunho.
3. **Publicar / agendar / pausar / despublicar / destacar / excluir**. Publicar confirma que o produto está à venda; “Colocar de volta no ar” reativa uma oferta encerrada.
4. **Conferência de preço**: “Conferi: preço continua valendo” atualiza o horário mostrado no site. Mudar o preço registra no histórico e avisa quem salvou a oferta, se baixou.

## 8. Integrações que ainda dependem de você

| Integração | Situação | O que falta |
|---|---|---|
| **WhatsApp (Evolution API)** | Webhook `/api/webhooks/evolution` (MESSAGES_UPSERT) com token, remetentes autorizados e idempotência | Defina `EVOLUTION_WEBHOOK_TOKEN`, configure o webhook na sua instância e autorize os números em **Curadoria → Regras**. |
| **IA (OpenAI)** | Implementada; ativa quando houver chave | `OPENAI_API_KEY` e `OPENAI_MODEL` no `.env` (modelo econômico com Structured Outputs). Opcional: preços por milhão de tokens em Configurações para estimar custo e aplicar o limite mensal. Anthropic segue disponível como alternativa. |
| **Domínio, DNS, SSL, e-mail de contato** | Configuráveis | Defina `APP_URL`, aponte o DNS, rode o Certbot e preencha `CONTACT_EMAIL`. |
| **Textos legais** | Modelos em /privacidade e /termos | Revise com sua assessoria jurídica. |

## Central de Ofertas WhatsApp (grupos → triagem → cadastro)

Painel → **Central WhatsApp** (`/admin/whatsapp`).

**Fluxo:** grupo monitorado → Evolution API → webhook `/api/webhooks/evolution` → a mensagem original é gravada (`InboundMessage`, idempotente pelo id do WhatsApp) → filtro de conversas sem oferta → links seguidos com validação a cada salto (anti-SSRF) → loja pelo domínio → regras (preço, preço anterior, parcelas, cupom, %) → IA como apoio (texto + imagem, se houver) → **validação da IA contra a mensagem** (preço/cupom/loja que não aparecem são descartados) → duplicidade → captura na Central. Falha em qualquer etapa deixa a mensagem como erro, reprocessável; nada se perde.

**Ativar:**
1. `.env`: `EVOLUTION_WEBHOOK_TOKEN` (mín. 24 caracteres) e, para buscar nomes dos grupos, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`.
2. Na Evolution: webhook `https://SEU_SITE/api/webhooks/evolution?token=SEU_TOKEN`, eventos `MESSAGES_UPSERT` e `GROUPS_UPSERT`; ligue **Webhook Base64** para receber as imagens.
3. Painel → Curadoria → Regras: “Receber links pelo WhatsApp”.
4. Central WhatsApp → Grupos: “Buscar grupos na Evolution API” e marque os grupos a monitorar.

**Site no computador (localhost):** a Evolution em outro servidor não alcança o webhook. O monitor (`start:local`/`dev:local`) busca as mensagens dos grupos a cada 30 s por `/chat/findMessages`; a Evolution precisa guardar as mensagens (`DATABASE_SAVE_DATA_NEW_MESSAGE=true`). O resultado da última busca aparece em Central WhatsApp → Grupos. Nesse modo chega só a miniatura das imagens.

**Lojas aceitas:** por padrão só Mercado Livre, Magalu, Amazon e Shopee (Curadoria → Regras → “Central: lojas aceitas”). O domínio do link decide; a IA entra quando o link é desconhecido ou não há link, e nesses casos a captura vai para “Revisar”.

**Duplicidade:** mesma loja+produto (ASIN, id Shopee/ML) ou mesmo link normalizado em 14 dias → a captura é consolidada (histórico de grupos, mensagens e horários em `CaptureSource`). Título muito parecido com preço próximo → só *sugere* duplicata; nada é descartado automaticamente. Produto que já tem oferta no BaixaMais é sinalizado.

**Cadastrar oferta:** abre o cadastro manual preenchido; ao salvar, a captura fica “Adicionada” e vinculada à oferta.

**Assistente:** em Indicadores, perguntas em linguagem natural viram um plano de consulta validado (sem SQL, somente leitura); as mensagens dos grupos nunca chegam ao planejador.

**Limites reais:** a IA precisa de chave configurada (sem ela, só regras); imagens só são lidas se a Evolution enviar o conteúdo (Webhook Base64) — sem isso há apenas a miniatura; nomes de grupo dependem do evento `GROUPS_UPSERT` ou da busca manual.

**Senha do painel:** `npm.cmd run admin:senha` define uma senha nova para o administrador (com o banco ligado).
