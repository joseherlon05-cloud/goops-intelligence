import { atrasoUteis, calendarioDe } from "./prepare";
import type { Financeiro, Parametros, Pedido } from "./types";

export function probCancelamento(diasUteisAtraso: number, P: Parametros) {
  return P.faixasCancelamento.find(([min]) => diasUteisAtraso >= min)?.[1] ?? 0;
}
export const custoReenvio = (valor: number, frete: number, P: Parametros) => valor * P.cmv + frete;
export const probRecompra = (receita: number, P: Parametros) =>
  receita > P.limiteAltoValor ? P.recompraAltoValor : P.recompraDemais;

/**
 * Quanto a empresa perde se o cliente cancelar.
 * - Atraso já entregue: o cliente está com o produto, então não há o que cancelar.
 * - Pagamento pendente: não há valor a devolver; perde-se a margem da venda.
 * - Demais: reembolso do valor pago.
 */
export function baseCancelamento(p: Pick<Pedido, "tipo_excecao" | "data_entrega" | "valor">, P: Parametros) {
  if (p.tipo_excecao === "atraso_entrega" && p.data_entrega !== null) return 0;
  if (p.tipo_excecao === "pagamento_pendente") return p.valor * (1 - P.cmv);
  return p.valor;
}

/** Probabilidade de cancelamento do pedido se ele continuar como está até `dia`. */
export const probEm = (p: Pedido, dia: number, P: Parametros) => probCancelamento(atrasoUteis(p.prazoReal, p.data_entrega, dia, P), P);

/**
 * Perda de recompra por cliente = P(recompra) × parcela perdida × ticket médio × margem bruta.
 * É dividida entre as exceções abertas do cliente, para o total não contar a mesma pessoa duas vezes.
 */
export function calcularFinanceiro(p: Pedido, hoje: number, horizonte: number, abertasDoCliente: number, P: Parametros): Financeiro {
  const base = baseCancelamento(p, P);
  const prob = probEm(p, hoje, P);
  const perdaCancelamento = prob * base;
  const agravamento = (probEm(p, calendarioDe(P).somarUteis(hoje, horizonte), P) - prob) * base;
  const pr = probRecompra(p.cliente.receita_acumulada, P);
  const ticketMedio = p.cliente.receita_acumulada / p.cliente.n_pedidos;
  const perdaRecompra = p.via === "lote" ? 0
    : (pr * P.perdaRecompraMalResolvida * ticketMedio * (1 - P.cmv)) / Math.max(1, abertasDoCliente);
  return {
    probCancelamento: prob, baseCancelamento: base, perdaCancelamento, agravamento, perdaRecompra,
    probRecompra: pr, ticketMedio, exposicao: perdaCancelamento + perdaRecompra,
    custoReenvio: custoReenvio(p.valor, p.frete, P), custoReembolso: p.tipo_excecao === "pagamento_pendente" ? 0 : p.valor,
  };
}
