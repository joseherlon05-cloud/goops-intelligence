import type { Pesos, Status, TipoExcecao, AcaoId } from "./types";

/**
 * Os três primeiros pesos multiplicam parcelas já expressas em R$. Peso 1 = usar o parâmetro de
 * negócio exatamente como informado. Os dois ajustes (10%) são política operacional, não dado:
 * ficam pequenos de propósito, e a tela de Simulação mostra quanto a fila muda sem eles.
 */
export const PESOS_PADRAO: Pesos = {
  cancelamento: 1, agravamento: 1, recompra: 1, severidade: 0.1, bloqueio: 0.1, horizonte: 5,
};

/** Tipos em que o cliente está sem produto utilizável e a solução depende de refazer ou reenviar. */
export const TIPOS_SEVEROS: TipoExcecao[] = [
  "extravio", "avaria_transporte", "vazamento_produto", "falha_personalizacao", "ruptura_pos_venda",
];
export const STATUS_BLOQUEADO: Status[] = ["aguardando_cliente", "aguardando_transportadora"];

export const ROTULO_TIPO: Record<TipoExcecao, string> = {
  atraso_entrega: "Atraso na entrega", extravio: "Extravio", rastreio_parado: "Rastreio parado",
  devolvido_transportadora: "Devolvido pela transportadora", avaria_transporte: "Avaria no transporte",
  vazamento_produto: "Vazamento de produto", item_faltante: "Item faltante",
  falha_personalizacao: "Falha de personalização", pagamento_pendente: "Pagamento pendente",
  ruptura_pos_venda: "Ruptura pós-venda", endereco_divergente: "Endereço divergente",
};
export const ROTULO_STATUS: Record<Status, string> = {
  aberta: "Aberta", em_analise: "Em análise", aguardando_transportadora: "Aguardando transportadora",
  aguardando_cliente: "Aguardando cliente",
};
export const ROTULO_ACAO: Record<AcaoId, string> = {
  investigar_transportadora: "Investigar com a transportadora", solicitar_reenvio: "Solicitar reenvio",
  recomendar_reembolso: "Recomendar reembolso", nova_producao: "Encaminhar para nova produção",
  corrigir_endereco: "Solicitar correção de endereço", investigar_pagamento: "Investigar pagamento",
  investigar_lote: "Investigar lote e reenviar", oferecer_troca: "Oferecer troca ou reembolso",
  comunicar_cliente: "Comunicar cliente e encerrar", monitorar_prazo: "Monitorar: dentro do prazo",
};
export const REGIAO: Record<string, string> = Object.fromEntries(
  Object.entries({
    Norte: "AC AM AP PA RO RR TO", Nordeste: "AL BA CE MA PB PE PI RN SE", "Centro-Oeste": "DF GO MS MT",
    Sudeste: "ES MG RJ SP", Sul: "PR RS SC",
  }).flatMap(([r, ufs]) => ufs.split(" ").map((uf) => [uf, r])),
);
