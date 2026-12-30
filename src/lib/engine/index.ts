import { detectarCausas, diagnosticoPrazo, estruturalPorTipo } from "./causes";
import { PESOS_PADRAO } from "./params";
import { prepararPedidos } from "./prepare";
import { priorizar } from "./priority";
import type { AcaoId, BaseDados, Parametros, PedidoPriorizado, Pesos } from "./types";

/** Parte da análise que não depende dos pesos: calculada uma vez por base. */
export function preparar(base: BaseDados) {
  const pedidos = prepararPedidos(base);
  const causas = detectarCausas(pedidos, base.params);
  return { base, pedidos, causas, prazo: diagnosticoPrazo(pedidos, base.params), estrutural: estruturalPorTipo(pedidos, causas) };
}
export type Preparado = ReturnType<typeof preparar>;

export const fila = (pre: Preparado, pesos: Pesos = PESOS_PADRAO) =>
  priorizar(pre.pedidos, pre.base.dataReferencia, { causas: pre.causas, transportadoras: pre.base.transportadoras, pedidos: pre.pedidos, params: pre.base.params }, pesos);

const REENVIO: AcaoId[] = ["solicitar_reenvio", "nova_producao", "investigar_lote"];
export function resumo(itens: PedidoPriorizado[], P: Parametros) {
  const soma = (l: PedidoPriorizado[], f: (p: PedidoPriorizado) => number) => l.reduce((s, p) => s + f(p), 0);
  const humana = itens.filter((p) => p.via === "humana");
  const lote = itens.filter((p) => p.via === "lote");
  const reenvio = itens.filter((p) => REENVIO.includes(p.rec.acao));
  const reembolso = itens.filter((p) => p.rec.acao === "recomendar_reembolso");
  return {
    unicos: itens.length, humana: humana.length, lote: lote.length,
    loteEntregue: lote.filter((p) => p.data_entrega !== null).length,
    criticos: itens.filter((p) => p.urgencia === "critica").length,
    valorTotal: soma(itens, (p) => p.valor), valorHumana: soma(humana, (p) => p.valor),
    perdaCancelamento: soma(humana, (p) => p.fin.perdaCancelamento), perdaRecompra: soma(humana, (p) => p.fin.perdaRecompra),
    exposicao: soma(humana, (p) => p.fin.exposicao), agravamento: soma(humana, (p) => p.fin.agravamento),
    nReenvio: reenvio.length, custoReenvio: soma(reenvio, (p) => p.rec.custoEstimado),
    nReembolso: reembolso.length, custoReembolso: soma(reembolso, (p) => p.rec.custoEstimado),
    custoSeTudoReembolsado: soma(humana, (p) => p.fin.custoReembolso),
    custoAtendimento: humana.length * P.custoContato, horas: (humana.length * P.minutosPorTratativa) / 60,
    diasParaZerar: Math.ceil(humana.length / P.capacidadeDiaria),
    hoje: Math.min(humana.length, P.capacidadeDiaria),
  };
}
export type Resumo = ReturnType<typeof resumo>;
