import { Pseudonimos } from "./pseudonyms";
import { consultasDoDossie, executarFerramenta, type AmbienteAgente } from "./tools";

export interface ChamadaFerramenta { id: string; type: "function"; function: { name: string; arguments: string } }
export type Mensagem =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ChamadaFerramenta[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type Evento =
  | { tipo: "ferramenta"; nome: string; args: Record<string, unknown>; saida: Record<string, unknown> }
  | { tipo: "resposta"; texto: string }
  | { tipo: "aviso"; texto: string };

export class ErroModelo extends Error {
  constructor(message: string, public codigo: string, public esperar = 0) { super(message); }
}
const MAX_PASSOS = 10;
/** Espera total por execução. Acima disso, o roteiro de regras assume. */
const ESPERA_MAXIMA = 90;
const pausa = (s: number, sinal?: AbortSignal) => new Promise<void>((ok, falha) => {
  const t = setTimeout(ok, s * 1000);
  sinal?.addEventListener("abort", () => { clearTimeout(t); falha(sinal.reason); }, { once: true });
});

/** Chamada ao servidor, que guarda a chave e fala com o provedor do modelo. */
export async function chamarServidor(mensagens: Mensagem[], sinal?: AbortSignal): Promise<Extract<Mensagem, { role: "assistant" }>> {
  const r = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: mensagens }), signal: sinal });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.message) throw new ErroModelo(j?.erro ?? "O modelo não respondeu.", j?.codigo ?? "falha", Number(j?.esperar) || 0);
  return j.message;
}

/**
 * Ciclo do agente: o modelo escolhe as ferramentas, elas rodam aqui sobre os dados do navegador e o
 * resultado volta para o modelo, até ele concluir. IDs reais nunca saem: são trocados por apelidos.
 */
export async function executarAgente(o: {
  pergunta: string; historico: Mensagem[]; amb: AmbienteAgente; nomes: Pseudonimos; sinal?: AbortSignal;
  aoEvento: (e: Evento) => void; chamar?: typeof chamarServidor;
}): Promise<Mensagem[]> {
  const { amb, nomes, aoEvento } = o;
  const chamar = o.chamar ?? chamarServidor;
  const msgs: Mensagem[] = [...o.historico, { role: "user", content: nomes.ocultarPergunta(o.pergunta) }];
  let esperado = 0;
  for (let passo = 0; passo < MAX_PASSOS; passo++) {
    let m: Awaited<ReturnType<typeof chamar>>;
    for (;;) {
      try {
        m = await chamar(msgs, o.sinal);
        break;
      } catch (e) {
        if (!(e instanceof ErroModelo) || e.codigo !== "limite" || !e.esperar || esperado + e.esperar > ESPERA_MAXIMA) throw e;
        const s = Math.ceil(e.esperar);
        esperado += s;
        aoEvento({ tipo: "aviso", texto: `Limite do provedor atingido. Retomando em ${s} s.` });
        await pausa(s, o.sinal);
      }
    }
    o.sinal?.throwIfAborted();
    msgs.push({ role: "assistant", content: m.content, ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) });
    if (!m.tool_calls?.length) {
      aoEvento({ tipo: "resposta", texto: nomes.revelar(m.content?.trim() || "O agente concluiu sem escrever uma resposta.") });
      return msgs;
    }
    for (const c of m.tool_calls) {
      let args: Record<string, unknown> = {}, saida: Record<string, unknown>;
      try {
        const v = JSON.parse(nomes.revelar(c.function.arguments || "{}"));
        args = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      } catch {
        args = {};
      }
      // O dossiê vira uma linha por consulta na tela, para a investigação ficar auditável.
      const consultas = c.function.name === "investigar_pedido" ? consultasDoDossie(String(args.order_id ?? ""), amb) : null;
      if (consultas) {
        saida = {};
        for (const [nome, a] of consultas) {
          saida[nome] = executarFerramenta(nome, a, amb);
          aoEvento({ tipo: "ferramenta", nome, args: a, saida: saida[nome] as Record<string, unknown> });
        }
      } else {
        saida = executarFerramenta(c.function.name, args, amb);
        aoEvento({ tipo: "ferramenta", nome: c.function.name, args, saida });
      }
      msgs.push({ role: "tool", tool_call_id: c.id, content: nomes.ocultar(JSON.stringify(saida)) });
    }
  }
  aoEvento({ tipo: "aviso", texto: `O agente parou após ${MAX_PASSOS} passos sem concluir. Tente uma pergunta mais específica.` });
  return msgs;
}
