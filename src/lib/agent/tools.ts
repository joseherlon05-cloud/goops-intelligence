import { cabeHoje } from "../engine/priority";
import { causasDoPedido, type Causa } from "../engine/causes";
import { fmtDia } from "../engine/calendar";
import { gerarCsv } from "../engine/csv";
import { probCancelamento } from "../engine/finance";
import { ROTULO_ACAO, ROTULO_STATUS, ROTULO_TIPO } from "../engine/params";
import { calendarioDe } from "../engine/prepare";
import type { Preparado, Resumo } from "../engine/index";
import type { simular } from "../engine/simulation";
import type { AcaoId, BaseDados, PedidoPriorizado } from "../engine/types";

export type Etapa = "planejado" | "em_execucao" | "resolvido";
export interface Plano {
  order_id: string; decisao: AcaoId; justificativa: string; mensagem: string;
  autor: "agente" | "roteiro" | "pessoa" | "lote"; custoEstimado: number; requerAprovacao: boolean; etapa: Etapa;
  historico: { em: string; texto: string }[];
}
export type NovoPlano = Omit<Plano, "historico" | "etapa">;

/** O que as ferramentas enxergam e alteram. A interface fornece a implementação. */
export interface AmbienteAgente {
  itens: PedidoPriorizado[];
  porId: Map<string, PedidoPriorizado>;
  pre: Preparado;
  resumo: Resumo;
  simulacao: ReturnType<typeof simular>;
  plano(id: string): Plano | undefined;
  registrar(p: NovoPlano): void;
  registrarLote(): number;
  baixar(nome: string, conteudo: string): void;
  autor: Plano["autor"];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;
/** Na troca, o custo depende da escolha do cliente: mostrar zero seria enganoso. */
export const custoLegivel = (a: AcaoId, v: number) => (a === "oferecer_troca" ? "depende da escolha do cliente" : r2(v));
/** Termos internos que não podem chegar ao cliente. */
const JARGAO = /ruptura|exceç(?:ão|ões)|\bsla\b|\blote\b|cancelamento em risco|probabilidade/i;
type Args = Record<string, unknown>;
type Saida = Record<string, unknown>;

export function linhaFila(p: PedidoPriorizado, plano?: Plano) {
  return {
    posicao: p.posicao, order_id: p.order_id, customer_id: p.customer_id, marca: p.marca, tipo: ROTULO_TIPO[p.tipo_excecao],
    valor: r2(p.valor), dias_uteis_atraso: p.atrasoReal, risco_cancelamento: pct(p.fin.probCancelamento), exposicao_estimada: r2(p.fin.exposicao),
    score: p.score, urgencia: p.urgencia, status: ROTULO_STATUS[p.status], acao_recomendada: ROTULO_ACAO[p.rec.acao],
    via: p.via === "lote" ? "comunicação em lote" : cabeHoje(p) ? "tratar hoje" : "próximos dias", plano: plano ? ROTULO_ACAO[plano.decisao] : "",
  };
}
export const csvFila = (itens: PedidoPriorizado[], plano: (id: string) => Plano | undefined) => gerarCsv(itens.map((p) => linhaFila(p, plano(p.order_id))));

/** O nome do arquivo avisa quando os dados são inventados. */
export const nomeCsv = (b: BaseDados) => (b.origem === "demo" ? "fila-priorizada-dados-ficticios.csv" : "fila-priorizada.csv");

const descreverCausa = (c: Causa) => ({
  padrao: c.titulo, casos: c.casos, excecoes_do_grupo: c.total,
  leitura: `${pct(c.taxa)} das ${c.total} exceções deste grupo são deste tipo; fora do grupo, são ${pct(c.taxaFora)}`,
  casos_acima_do_esperado: Math.round(c.excesso), custo_direto_estimado: r2(c.custoDireto),
  piora_a_partir_de: c.inicio ? `${fmtDia(c.inicio.dia)} (${pct(c.inicio.antes)} antes, ${pct(c.inicio.depois)} depois)` : null, mudanca_sugerida: c.acao,
});

export function resumoTransportadoras(itens: PedidoPriorizado[]) {
  const m = new Map<string, PedidoPriorizado[]>();
  for (const p of itens) m.set(p.transportadora, [...(m.get(p.transportadora) ?? []), p]);
  return [...m].map(([nome, l]) => {
    const n = (t: string) => l.filter((p) => p.tipo_excecao === t).length;
    return {
      nome, excecoes: l.length, atrasosReais: l.filter((p) => p.tipo_excecao === "atraso_entrega" && p.atrasoReal > 0).length,
      rastreioParado: n("rastreio_parado"), avarias: n("avaria_transporte"), extravios: n("extravio"), devolucoes: n("devolvido_transportadora"),
      exposicao: l.reduce((s, p) => s + p.fin.exposicao, 0),
    };
  }).sort((a, b) => b.excecoes - a.excecoes);
}

/** Executa uma ferramenta. Sempre devolve um objeto; erros viram { erro }, para o agente poder se corrigir. */
export function executarFerramenta(nome: string, args: Args, amb: AmbienteAgente): Saida {
  const achar = (): PedidoPriorizado => {
    const p = amb.porId.get(String(args.order_id ?? "").trim().toUpperCase());
    if (!p) throw new Error(`Pedido ${String(args.order_id)} não encontrado na base.`);
    return p;
  };
  const P = amb.pre.base.params, calendario = calendarioDe(P);
  const filtroTipo = (t: string) => !args.tipo_excecao || t === args.tipo_excecao;

  const ferramentas: Record<string, () => Saida> = {
    consultar_detalhes_pedido() {
      const p = achar(), plano = amb.plano(p.order_id);
      return {
        order_id: p.order_id, customer_id: p.customer_id, marca: p.marca, produto: p.descricao_produto, sku: p.sku, qtd_itens: p.qtd_itens,
        brinde: p.brinde_no_pedido, valor: p.valor, tipo_excecao: p.tipo_excecao, status: ROTULO_STATUS[p.status], uf: p.uf, transportadora: p.transportadora,
        data_pedido: fmtDia(p.data_pedido), prazo_contratado: fmtDia(p.prazoReal), prazo_do_sistema: fmtDia(p.data_prometida),
        data_entrega: p.data_entrega === null ? "não entregue" : fmtDia(p.data_entrega), dias_uteis_atraso: p.atrasoReal,
        excecao_aberta_em: fmtDia(p.data_abertura_excecao), idade_excecao_dias_uteis: p.idadeExcecao, cd: p.cd, turno: p.turno, impressora: p.maquina,
        lote: p.lote_produto, posicao_na_fila: p.via === "lote" ? "fora da fila humana" : p.posicao, urgencia: p.urgencia, cabe_hoje: cabeHoje(p),
        motivos_da_posicao: p.motivosPosicao, linhas_duplicadas: p.linhasDuplicadas,
        plano_atual: plano ? { decisao: plano.decisao, etapa: plano.etapa } : null,
      };
    },
    consultar_historico_cliente() {
      const id = String(args.customer_id ?? "").trim().toUpperCase();
      const l = amb.itens.filter((p) => p.customer_id.toUpperCase() === id);
      if (!l.length) throw new Error(`Cliente ${id} não encontrado entre os pedidos com exceção.`);
      const c = l[0].cliente;
      return {
        customer_id: c.customer_id, pedidos: c.n_pedidos, receita_acumulada: c.receita_acumulada, ticket_medio: r2(c.receita_acumulada / c.n_pedidos),
        cliente_desde: fmtDia(c.data_primeiro_pedido), contatos_12_meses: c.n_contatos_atendimento, probabilidade_recompra: pct(l[0].fin.probRecompra),
        alto_valor: c.receita_acumulada > P.limiteAltoValor,
        excecoes_abertas: l.map((p) => ({ order_id: p.order_id, tipo: p.tipo_excecao, valor: p.valor, tem_plano: !!amb.plano(p.order_id) })),
      };
    },
    consultar_transportadora() {
      const nome = String(args.nome ?? "").trim().toLowerCase(), uf = String(args.uf ?? "").trim().toUpperCase();
      const rotas = amb.pre.base.transportadoras.filter((t) => t.uf_atendida === uf);
      const t = rotas.find((x) => x.transportadora.toLowerCase() === nome);
      if (!t) throw new Error(`Sem contrato de "${String(args.nome)}" para ${uf || "a UF informada"}. Nomes válidos: ${[...new Set(amb.pre.base.transportadoras.map((x) => x.transportadora))].join(", ")}.`);
      const l = amb.itens.filter((p) => p.transportadora === t.transportadora && p.uf === uf);
      return {
        transportadora: t.transportadora, uf, sla_dias_uteis: t.sla_contratado_dias_uteis, frete_medio: t.custo_medio_frete, excecoes_na_rota: l.length,
        atrasos_reais_na_rota: l.filter((p) => p.tipo_excecao === "atraso_entrega" && p.atrasoReal > 0).length,
        padroes_detectados: amb.pre.causas.filter((c) => c.dims.some((d) => d.campo === "transportadora" && d.valor === t.transportadora)).map((c) => `${c.titulo} (${c.casos} casos)`),
        alternativas: rotas.filter((x) => x !== t).map((x) => ({ nome: x.transportadora, sla: x.sla_contratado_dias_uteis, frete: x.custo_medio_frete })),
      };
    },
    calcular_risco_cancelamento() {
      const p = achar(), hoje = amb.pre.base.dataReferencia;
      const futuro = p.data_entrega !== null ? p.atrasoReal : calendario.uteisEntre(p.prazoReal, calendario.somarUteis(hoje, 5));
      return {
        dias_uteis_atraso: p.atrasoReal, probabilidade_hoje: pct(p.fin.probCancelamento), probabilidade_em_5_dias_uteis: pct(probCancelamento(futuro, P)),
        valor_sujeito_a_perda: r2(p.fin.baseCancelamento), perda_esperada_hoje: r2(p.fin.perdaCancelamento), acrescimo_se_esperar_5_dias: r2(p.fin.agravamento),
        observacao: p.fin.baseCancelamento === 0 ? "Pedido já entregue: não há cancelamento a evitar." : p.tipo_excecao === "pagamento_pendente" ? "Sem pagamento, a perda é a margem da venda." : undefined,
      };
    },
    calcular_impacto_financeiro() {
      const { fin, rec } = achar();
      return {
        exposicao_estimada: r2(fin.exposicao), por_cancelamento: r2(fin.perdaCancelamento), por_recompra: r2(fin.perdaRecompra),
        custo_reenvio: r2(fin.custoReenvio), custo_reembolso: r2(fin.custoReembolso), custo_da_acao_recomendada: custoLegivel(rec.acao, rec.custoEstimado), custo_contato: P.custoContato,
      };
    },
    verificar_causa_estrutural() {
      const l = causasDoPedido(achar(), amb.pre.causas);
      return l.length ? { faz_parte_de_padrao: true, padroes: l.map(descreverCausa) } : { faz_parte_de_padrao: false, leitura: "Nenhuma concentração anormal: tratar como caso isolado." };
    },
    recomendar_acao() {
      const { rec } = achar();
      return {
        acao: rec.acao, acoes_permitidas: rec.permitidas, motivos: rec.motivos, passos: rec.passos, custo_estimado: custoLegivel(rec.acao, rec.custoEstimado), complexidade: rec.complexidade,
        requer_aprovacao_humana: rec.requerAprovacao, impressora_alternativa: rec.maquinaAlternativa, transportadora_alternativa: rec.transportadoraAlternativa,
      };
    },
    registrar_plano_de_tratamento() {
      const p = achar(), decisao = String(args.decisao) as AcaoId;
      const justificativa = String(args.justificativa ?? "").trim(), mensagem = String(args.mensagem ?? "").trim();
      if (!p.rec.permitidas.includes(decisao)) throw new Error(`Decisão "${decisao}" não é permitida para ${p.tipo_excecao}. Permitidas: ${p.rec.permitidas.join(", ")}.`);
      if (justificativa.length < 20) throw new Error("Justificativa curta demais: explique com os números consultados.");
      if (amb.plano(p.order_id)?.etapa === "resolvido") throw new Error("Este pedido já foi concluído; reabra-o antes de registrar outro plano.");
      if (amb.autor === "agente") {
        if (!mensagem.includes(p.order_id)) throw new Error("A mensagem ao cliente precisa citar o ID do pedido. Reescreva e registre de novo.");
        const termo = mensagem.match(JARGAO)?.[0];
        if (termo) throw new Error(`A mensagem ao cliente usa o termo interno "${termo}". Reescreva em linguagem de cliente e registre de novo.`);
      }
      const custoEstimado = decisao === p.rec.acao ? p.rec.custoEstimado
        : decisao === "recomendar_reembolso" ? p.fin.custoReembolso : ["solicitar_reenvio", "nova_producao", "investigar_lote"].includes(decisao) ? p.fin.custoReenvio : 0;
      const requerAprovacao = ["recomendar_reembolso", "solicitar_reenvio", "nova_producao", "investigar_lote", "oferecer_troca"].includes(decisao);
      amb.registrar({ order_id: p.order_id, decisao, justificativa, mensagem, autor: amb.autor, custoEstimado, requerAprovacao });
      return { registrado: true, order_id: p.order_id, decisao, custo_estimado: custoLegivel(decisao, custoEstimado), etapa: "planejado", requer_aprovacao_humana: requerAprovacao, simulacao: true, mensagem_enviada: false, observacao: "A mensagem é um rascunho para revisão humana. Nada foi enviado ao cliente nem executado." };
    },
    listar_fila() {
      const lim = Math.min(15, Math.max(1, Number(args.limite) || 5)), tr = String(args.transportadora ?? "").toLowerCase();
      const l = amb.itens.filter((p) => p.via === "humana" && filtroTipo(p.tipo_excecao) && (!tr || p.transportadora.toLowerCase() === tr) && (!args.somente_sem_plano || !amb.plano(p.order_id)));
      const ch = { exposicao: (p: PedidoPriorizado) => p.fin.exposicao, valor: (p: PedidoPriorizado) => p.valor, atraso: (p: PedidoPriorizado) => p.atrasoReal }[String(args.ordenar_por)];
      if (ch) l.sort((a, b) => ch(b) - ch(a));
      return {
        encontrados: l.length, exposicao_total: r2(l.reduce((s, p) => s + p.fin.exposicao, 0)),
        pedidos: l.slice(0, lim).map((p) => ({ order_id: p.order_id, posicao: p.posicao, tipo: p.tipo_excecao, valor: p.valor, atraso: p.atrasoReal, risco: pct(p.fin.probCancelamento), exposicao: r2(p.fin.exposicao), acao: p.rec.acao })),
      };
    },
    analisar_padroes() {
      const l = amb.pre.causas.filter((c) => filtroTipo(c.tipo));
      return { padroes: l.slice(0, 8).map(descreverCausa), aviso: "Participação entre exceções. A base não traz o total de pedidos expedidos." };
    },
    comparar_transportadoras() {
      return { transportadoras: resumoTransportadoras(amb.itens).map((t) => ({ ...t, exposicao: r2(t.exposicao) })), padroes: amb.pre.causas.filter((c) => c.dims.some((d) => d.campo === "transportadora")).map((c) => `${c.titulo}: ${c.casos} casos, ${pct(c.taxa)} do grupo contra ${pct(c.taxaFora)} fora`) };
    },
    resumo_operacao() {
      const s = amb.resumo, [fifo, , , go] = amb.simulacao.politicas;
      return {
        pedidos_unicos: s.unicos, fila_humana: s.humana, comunicacao_em_lote: s.lote, criticos: s.criticos, capacidade_diaria: P.capacidadeDiaria, dias_para_zerar: s.diasParaZerar,
        exposicao_estimada: r2(s.exposicao), custo_estimado_reenvios: r2(s.custoReenvio),
        simulacao: { cobertura_dia1_fifo: r2(fifo.coberturaDia1), cobertura_dia1_priorizada: r2(go.coberturaDia1), risco_criado_pela_espera_fifo: r2(fifo.agravamento), risco_criado_pela_espera_priorizada: r2(go.agravamento) },
      };
    },
    encaminhar_comunicacao_em_lote() {
      const n = amb.registrarLote();
      return { registrados: n, simulacao: true, observacao: n ? "Planos criados para atrasos já entregues ou ainda no prazo." : "Todos os casos em lote já tinham plano." };
    },
    exportar_fila_priorizada() {
      const l = args.somente_hoje ? amb.itens.filter(cabeHoje) : amb.itens;
      const arquivo = nomeCsv(amb.pre.base);
      amb.baixar(arquivo, csvFila(l, amb.plano));
      return { arquivo, linhas: l.length };
    },
  };
  try {
    if (!Object.hasOwn(ferramentas, nome)) throw new Error(`Ferramenta "${nome}" não existe.`);
    return ferramentas[nome]();
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Falha ao executar a ferramenta." };
  }
}

/** Consultas que compõem o dossiê de investigação, na ordem do fluxo de trabalho. */
export function consultasDoDossie(orderId: string, amb: AmbienteAgente): [string, Args][] {
  const p = amb.porId.get(orderId.trim().toUpperCase());
  const id = { order_id: p?.order_id ?? orderId };
  if (!p) return [["consultar_detalhes_pedido", id]];
  return [
    ["consultar_detalhes_pedido", id], ["consultar_historico_cliente", { customer_id: p.customer_id }],
    ["consultar_transportadora", { nome: p.transportadora, uf: p.uf }], ["calcular_risco_cancelamento", id],
    ["calcular_impacto_financeiro", id], ["verificar_causa_estrutural", id], ["recomendar_acao", id],
  ];
}
