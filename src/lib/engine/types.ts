export const TIPOS = [
  "atraso_entrega", "extravio", "rastreio_parado", "devolvido_transportadora", "avaria_transporte",
  "vazamento_produto", "item_faltante", "falha_personalizacao", "pagamento_pendente", "ruptura_pos_venda",
  "endereco_divergente",
] as const;
export type TipoExcecao = (typeof TIPOS)[number];

export const STATUS = ["aberta", "em_analise", "aguardando_transportadora", "aguardando_cliente"] as const;
export type Status = (typeof STATUS)[number];

/** Datas são inteiros: dias desde 1970-01-01 (UTC). Evita qualquer efeito de fuso horário. */
export type Dia = number;

export interface PedidoBruto {
  order_id: string; customer_id: string; marca: string; data_pedido: Dia; valor: number; sku: string;
  descricao_produto: string; qtd_itens: number; brinde_no_pedido: boolean; tipo_excecao: TipoExcecao;
  status: Status; transportadora: string; uf: string; cidade: string; data_prometida: Dia;
  data_entrega: Dia | null; maquina: string | null; turno: string; cd: string; lote_produto: string;
  data_abertura_excecao: Dia;
}
export interface Cliente {
  customer_id: string; n_pedidos: number; receita_acumulada: number; data_primeiro_pedido: Dia;
  n_contatos_atendimento: number;
}
export interface Transportadora {
  transportadora: string; uf_atendida: string; sla_contratado_dias_uteis: number; custo_medio_frete: number;
}
/**
 * Parâmetros de negócio. Nunca ficam escritos no código: vêm do arquivo carregado pela pessoa ou,
 * na demonstração, de valores fictícios.
 */
export interface Parametros {
  capacidadeDiaria: number;
  minutosPorTratativa: number;
  cmv: number;
  custoContato: number;
  limiteAltoValor: number;
  recompraAltoValor: number;
  recompraDemais: number;
  /** Parcela da chance de recompra que se perde após uma exceção mal resolvida. */
  perdaRecompraMalResolvida: number;
  diasSeparacao: number;
  feriados: Dia[];
  /** [mínimo de dias úteis de atraso, probabilidade], da maior faixa para a menor. */
  faixasCancelamento: [number, number][];
}
export interface BaseDados {
  origem: "demo" | "arquivo" | "local";
  nome: string;
  pedidos: PedidoBruto[];
  clientes: Cliente[];
  transportadoras: Transportadora[];
  dataReferencia: Dia;
  params: Parametros;
}

export type AcaoId =
  | "investigar_transportadora" | "solicitar_reenvio" | "recomendar_reembolso" | "nova_producao"
  | "corrigir_endereco" | "investigar_pagamento" | "investigar_lote" | "oferecer_troca"
  | "comunicar_cliente" | "monitorar_prazo";

export type Urgencia = "critica" | "alta" | "media" | "baixa";
export type Complexidade = "baixa" | "media" | "alta";

/** Pedido único, após deduplicação e enriquecimento. */
export interface Pedido extends PedidoBruto {
  cliente: Cliente;
  slaDiasUteis: number;
  frete: number;
  linhasDuplicadas: number;
  statusConflitantes: Status[];
  ordemChegada: number;
  prazoReal: Dia;
  atrasoReal: number;
  atrasoSistema: number;
  idadeExcecao: number;
  /** "humana" consome uma das tratativas do dia; "lote" pode ser resolvido por comunicação automática. */
  via: "humana" | "lote";
  excecoesDoCliente: number;
}

export interface Financeiro {
  probCancelamento: number;
  baseCancelamento: number;
  perdaCancelamento: number;
  agravamento: number;
  perdaRecompra: number;
  probRecompra: number;
  ticketMedio: number;
  /** perdaCancelamento + perdaRecompra: o risco como está hoje. */
  exposicao: number;
  custoReenvio: number;
  custoReembolso: number;
}

export interface Recomendacao {
  acao: AcaoId;
  permitidas: AcaoId[];
  passos: string[];
  motivos: string[];
  custoEstimado: number;
  complexidade: Complexidade;
  requerAprovacao: boolean;
  maquinaAlternativa?: string;
  transportadoraAlternativa?: { nome: string; sla: number; frete: number };
}

export interface PedidoPriorizado extends Pedido {
  fin: Financeiro;
  valorPrioridade: number;
  score: number;
  posicao: number;
  /** Cabe na capacidade do dia. */
  hoje: boolean;
  urgencia: Urgencia;
  motivosPosicao: string[];
  rec: Recomendacao;
}

export interface Pesos {
  cancelamento: number;
  agravamento: number;
  recompra: number;
  severidade: number;
  bloqueio: number;
  /** Dias úteis à frente usados para medir o custo de esperar. */
  horizonte: number;
}
