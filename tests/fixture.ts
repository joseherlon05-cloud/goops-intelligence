import { parseDia } from "@/lib/engine/calendar";
import type { BaseDados, Cliente, Parametros, PedidoBruto } from "@/lib/engine/types";
export const d = (s: string) => parseDia(s)!;
/** Valores inventados para os testes, escolhidos para dar contas redondas. */
export const P: Parametros = {
  capacidadeDiaria: 50, minutosPorTratativa: 10, cmv: 0.25, custoContato: 5, limiteAltoValor: 1000, recompraAltoValor: 0.6, recompraDemais: 0.2,
  perdaRecompraMalResolvida: 0.4, diasSeparacao: 1, feriados: [d("2026-05-01"), d("2026-06-04")], faixasCancelamento: [[12, 0.5], [7, 0.3], [4, 0.2], [2, 0.1]],
};
export const cliente = (o: Partial<Cliente> = {}): Cliente => ({
  customer_id: "C1", n_pedidos: 4, receita_acumulada: 400, data_primeiro_pedido: d("2025-01-01"), n_contatos_atendimento: 0, ...o });
/** Pedido de 04/05/2026 (segunda), SLA 2: prazo em 07/05; em aberto até 30/06. */
export const pedido = (o: Partial<PedidoBruto> = {}): PedidoBruto => ({
  order_id: "P1", customer_id: "C1", marca: "M", data_pedido: d("2026-05-04"), valor: 100, sku: "S1", descricao_produto: "Produto",
  qtd_itens: 1, brinde_no_pedido: false, tipo_excecao: "extravio", status: "aberta", transportadora: "T1", uf: "SP", cidade: "Cidade X",
  data_prometida: d("2026-05-07"), data_entrega: null, maquina: null, turno: "manhã", cd: "Centro 1", lote_produto: "L1",
  data_abertura_excecao: d("2026-05-11"), ...o });
export const base = (pedidos: PedidoBruto[], clientes = [cliente()]): BaseDados => ({
  origem: "arquivo", nome: "teste", pedidos, clientes, dataReferencia: d("2026-06-30"), params: P,
  transportadoras: [{ transportadora: "T1", uf_atendida: "SP", sla_contratado_dias_uteis: 2, custo_medio_frete: 20 },
    { transportadora: "T2", uf_atendida: "SP", sla_contratado_dias_uteis: 4, custo_medio_frete: 18 }] });
