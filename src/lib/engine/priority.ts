import { recomendar, type Contexto } from "./actions";
import { calcularFinanceiro } from "./finance";
import { PESOS_PADRAO, ROTULO_STATUS, STATUS_BLOQUEADO, TIPOS_SEVEROS } from "./params";
import type { Financeiro, Parametros, Pedido, PedidoPriorizado, Pesos, Urgencia } from "./types";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Valor de prioridade, em R$ por tratativa. Como toda tratativa consome o mesmo tempo,
 * ordenar por R$ em jogo maximiza o valor protegido com a capacidade fixa do dia.
 */
export function valorPrioridade(p: Pedido, f: Financeiro, w: Pesos) {
  const rs = w.cancelamento * f.perdaCancelamento + w.agravamento * f.agravamento + w.recompra * f.perdaRecompra;
  const ajuste = 1 + (TIPOS_SEVEROS.includes(p.tipo_excecao) ? w.severidade : 0) - (STATUS_BLOQUEADO.includes(p.status) ? w.bloqueio : 0);
  return rs * Math.max(0, ajuste);
}

export function abertasPorCliente(pedidos: Pedido[]) {
  const m = new Map<string, number>();
  for (const p of pedidos) if (p.via === "humana") m.set(p.customer_id, (m.get(p.customer_id) ?? 0) + 1);
  return m;
}

/** Risco alto: as duas faixas de atraso mais longas. */
export const riscoAltoMinimo = (P: Parametros) => P.faixasCancelamento[1][1];

function urgencia(p: Pedido, f: Financeiro, media: number, P: Parametros): Urgencia {
  if (p.via === "lote") return "baixa";
  const riscoAlto = f.probCancelamento >= riscoAltoMinimo(P), valorAlto = f.exposicao >= 2 * media;
  if (riscoAlto && valorAlto) return "critica";
  if (riscoAlto && f.exposicao >= media || valorAlto) return "alta";
  return f.probCancelamento > 0 || f.agravamento > 0 ? "media" : "baixa";
}

function explicar(p: Pedido, f: Financeiro): string[] {
  if (p.via === "lote") return [p.data_entrega !== null ? "Já entregue: resolve com mensagem automática" : "Dentro do prazo em dias úteis: não é atraso real"];
  const m: [number, string][] = [
    [f.perdaCancelamento, `${pct(f.probCancelamento)} de chance de cancelar sobre ${brl(f.baseCancelamento)} (${p.atrasoReal} dias úteis de atraso) = ${brl(f.perdaCancelamento)}`],
    [f.agravamento, `esperar mais uma semana acrescenta ${brl(f.agravamento)} de risco`],
    [f.perdaRecompra, `${brl(f.perdaRecompra)} de recompra em risco (cliente com ${pct(f.probRecompra)} de recompra e ticket de ${brl(f.ticketMedio)})`],
  ];
  const t = m.filter(([v]) => v > 0.005).sort((a, b) => b[0] - a[0]).map(([, s]) => s);
  if (TIPOS_SEVEROS.includes(p.tipo_excecao)) t.push("o cliente está sem produto utilizável");
  if (STATUS_BLOQUEADO.includes(p.status)) t.push(`depende de terceiros (${ROTULO_STATUS[p.status].toLowerCase()})`);
  return t;
}

/** Fila completa. Primeiro a via humana, por valor de prioridade; depois a via em lote. */
export function priorizar(pedidos: Pedido[], hoje: number, ctx: Contexto, pesos: Pesos = PESOS_PADRAO): PedidoPriorizado[] {
  const abertas = abertasPorCliente(pedidos), P = ctx.params;
  const itens = pedidos.map((p) => {
    const fin = calcularFinanceiro(p, hoje, pesos.horizonte, abertas.get(p.customer_id) ?? 1, P);
    return { p, fin, v: p.via === "lote" ? 0 : valorPrioridade(p, fin, pesos) };
  });
  const humanos = itens.filter((i) => i.p.via === "humana");
  const media = humanos.reduce((s, i) => s + i.fin.exposicao, 0) / Math.max(1, humanos.length);
  itens.sort((a, b) => Number(a.p.via === "lote") - Number(b.p.via === "lote") || b.v - a.v || a.p.ordemChegada - b.p.ordemChegada);
  return itens.map(({ p, fin, v }, i) => ({
    ...p, fin, valorPrioridade: v, posicao: i + 1, hoje: p.via === "humana" && i < P.capacidadeDiaria,
    score: p.via === "lote" ? 0 : Math.round(100 * (1 - i / Math.max(1, humanos.length))),
    urgencia: urgencia(p, fin, media, P), motivosPosicao: explicar(p, fin), rec: recomendar(p, fin, ctx),
  }));
}

export const cabeHoje = (p: PedidoPriorizado) => p.hoje;
