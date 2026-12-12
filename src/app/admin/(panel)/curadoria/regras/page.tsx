import { requireAdmin } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { getSettings } from "@/services/settings/settings";
import { FACTOR_LABEL, type QualityWeights } from "@/services/curation/rules";
import { aiStatus } from "@/services/ai/ai-runtime";
import { STORE_HINTS } from "@/services/whatsapp/capture-rules";
import { Flash, PageHeader, Panel } from "@/components/admin/ui";
import { Notice } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveCurationSettingsAction } from "../../actions";

export const metadata = { title: "Regras de curadoria" };

type Props = { searchParams: Promise<{ ok?: string; erro?: string; detail?: string }> };

function Check({ name, label, checked, hint }: { name: string; label: string; checked: boolean; hint?: string }) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 size-4 accent-brand-500" />
      <span><span className="font-semibold">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
    </label>
  );
}

function Num({ name, label, value, min, max, hint }: { name: string; label: string; value: number; min: number; max: number; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <input name={name} type="number" min={min} max={max} step="1" defaultValue={value} required className="field tabular" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export default async function CurationRulesPage({ searchParams }: Props) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const s = await getSettings();
  const e = env();
  const ai = await aiStatus().catch(() => null);
  const w = s["curation.weights"];
  const canEdit = admin.role === "OWNER";
  return (
    <>
      <PageHeader title="Regras de curadoria" description="Critérios objetivos calculados em código. A IA só ajuda a identificar problemas e nunca aprova sozinha." />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />
      {!canEdit && <div className="mb-6"><Notice tone="info">Somente o perfil Proprietário pode alterar estas regras.</Notice></div>}
      <form action={saveCurationSettingsAction}>
        <fieldset disabled={!canEdit} className="grid gap-6 xl:grid-cols-2">
          <Panel title="Decisão">
            <div className="space-y-4">
              <Check name="useAi" label="Usar IA como apoio" checked={s["curation.useAi"]} hint="Usada só quando você clica em “Analisar com IA”." />
              <Check name="allowUnverifiedDiscount" label="Permitir publicar sem desconto comprovado" checked={s["curation.allowUnverifiedDiscount"]} hint="A oferta sai sem “de/por” e sem percentual. Desligado: vai para revisão." />
              <div className="grid gap-4 sm:grid-cols-2">
                <Num name="approveMin" label="Aprovar a partir de" value={s["curation.approveMin"]} min={0} max={100} />
                <Num name="rejectBelow" label="Recusar abaixo de" value={s["curation.rejectBelow"]} min={0} max={100} />
              </div>
            </div>
          </Panel>

          <Panel title="Pesos da pontuação de qualidade" description="0 a 10 cada. O total é normalizado para 0–100.">
            <div className="grid gap-3 sm:grid-cols-3">
              {(Object.keys(FACTOR_LABEL) as Array<keyof QualityWeights>).map((k) => (
                <Num key={k} name={`w.${k}`} label={FACTOR_LABEL[k]} value={w[k]} min={0} max={10} />
              ))}
            </div>
          </Panel>

          <Panel title="Link de afiliado">
            <div className="space-y-4">
              <label className="block text-sm">
                <span className="mb-1.5 block font-semibold">Oferta sem link de afiliado</span>
                <select name="fallback" defaultValue={s["affiliate.fallback"]} className="field">
                  <option value="REVIEW">Não publicar até informar o link (recomendado)</option>
                  <option value="BLOCK">Recusar a oferta</option>
                  <option value="ORIGINAL">Publicar com o link original da loja (sem comissão)</option>
                </select>
              </label>
            </div>
          </Panel>

          <Panel title="WhatsApp (Evolution API)">
            <div className="space-y-4">
              {!e.EVOLUTION_WEBHOOK_TOKEN && <Notice tone="warn">Defina EVOLUTION_WEBHOOK_TOKEN no .env do servidor para o webhook aceitar mensagens.</Notice>}
              <p className="text-xs text-muted">
                Webhook: <code className="rounded bg-paper px-1">{e.APP_URL.replace(/\/$/, "")}/api/webhooks/evolution</code> — evento MESSAGES_UPSERT, header <code className="rounded bg-paper px-1">x-faisca-token</code>.
              </p>
              <Check name="whatsappEnabled" label="Receber links pelo WhatsApp" checked={s["whatsapp.enabled"]} />
              <Check name="acceptFromMe" label="Aceitar mensagens enviadas pelo próprio número conectado" checked={s["whatsapp.acceptFromMe"]} />
              <label className="block text-sm">
                <span className="mb-1.5 block font-semibold">Números autorizados</span>
                <textarea name="allowedSenders" rows={3} defaultValue={s["whatsapp.allowedSenders"].join("\n")} placeholder={"5511999999999\n1203630xxxx@g.us"} className="field font-mono text-xs" />
                <span className="mt-1 block text-xs text-muted">Um por linha (DDI + DDD + número, ou id de grupo). Mensagens de outros números são descartadas sem serem gravadas. Grupos marcados em Central WhatsApp → Grupos não precisam estar aqui.</span>
              </label>
              <Check name="groupsOnly" label="Ler só mensagens de grupos" checked={s["whatsapp.groupsOnly"]} hint="Conversas individuais (mensagens diretas) são ignoradas e nem ficam gravadas." />
              <Check name="autoMonitorGroups" label="Monitorar automaticamente os grupos novos" checked={s["whatsapp.autoMonitorGroups"]} hint="Todo grupo em que o número conectado estiver já manda as mensagens para a Central. Dá para desligar grupo por grupo em Central WhatsApp → Grupos." />
              <Check name="captureUseAi" label="Central de Ofertas: usar IA para ler as mensagens dos grupos" checked={s["whatsapp.captureUseAi"]} hint="Sem IA, a Central usa só as regras (links, preços e cupons escritos na mensagem)." />
              {s["whatsapp.captureUseAi"] && !(ai?.enabled && ai.configured) && <Notice tone="warn">A IA está {ai?.configured ? "desligada em Configurações" : "sem chave ou modelo configurado"}: a Central está usando só as regras.</Notice>}
              <fieldset className="text-sm">
                <legend className="mb-1.5 font-semibold">Central: lojas aceitas</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {STORE_HINTS.map((h) => (
                    <label key={h.label} className="flex items-center gap-2">
                      <input type="checkbox" name="captureStores" value={h.label} defaultChecked={s["whatsapp.captureStores"].includes(h.label)} className="size-4 accent-brand-500" />
                      {h.label}
                    </label>
                  ))}
                </div>
                <span className="mt-1 block text-xs text-muted">Ofertas de outras lojas são filtradas antes da IA, sem custo. Nenhuma marcada = aceita todas.</span>
              </fieldset>
              <Num name="captureMinConfidence" label="Central: confiança mínima (abaixo vai para Revisar)" value={s["whatsapp.captureMinConfidence"]} min={0} max={100} />
              <Num name="captureMaxAgeMinutes" label="Central: só ofertas lançadas nos últimos (minutos)" value={s["whatsapp.captureMaxAgeMinutes"]} min={5} max={1440} />
              <label className="block text-sm">
                <span className="mb-1.5 block font-semibold">Central: modelo da OpenAI para ler as ofertas</span>
                <input name="whatsappAiModel" defaultValue={s["whatsapp.aiModel"]} maxLength={100} className="field font-mono" />
                <span className="mt-1 block text-xs text-muted">Use um modelo nano (barato e rápido). Padrão: gpt-5.4-nano. Se ele falhar, o site usa o modelo geral da IA.</span>
              </label>
            </div>
          </Panel>
        </fieldset>
        {canEdit && <div className="mt-6 flex justify-end"><SubmitButton pendingText="Salvando...">Salvar regras</SubmitButton></div>}
      </form>
    </>
  );
}
