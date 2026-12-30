import { causasDoPedido, LER, type Causa } from "./causes";
import type { AcaoId, Complexidade, Financeiro, Parametros, Pedido, Recomendacao, Transportadora } from "./types";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export interface Contexto { causas: Causa[]; transportadoras: Transportadora[]; pedidos: Pedido[]; params: Parametros }

/** Outra transportadora para a mesma UF, fora das rotas com problema: menor SLA e, no empate, menor frete. */
function transportadoraAlternativa(p: Pedido, ctx: Contexto) {
  const ruins = new Set(
    ctx.causas.filter((c) => ["atraso_entrega", "rastreio_parado", "avaria_transporte", "extravio", "devolvido_transportadora"].includes(c.tipo))
      .filter((c) => c.dims.every((d) => d.campo === "transportadora" || LER[d.campo](p) === d.valor))
      .flatMap((c) => c.dims.filter((d) => d.campo === "transportadora").map((d) => d.valor)),
  );
  if (!ruins.has(p.transportadora)) return undefined;
  const t = ctx.transportadoras
    .filter((x) => x.uf_atendida === p.uf && !ruins.has(x.transportadora))
    .sort((a, b) => a.sla_contratado_dias_uteis - b.sla_contratado_dias_uteis || a.custo_medio_frete - b.custo_medio_frete)[0];
  return t && { nome: t.transportadora, sla: t.sla_contratado_dias_uteis, frete: t.custo_medio_frete };
}

/** Impressora do mesmo centro com menor participação de falhas. */
function maquinaAlternativa(p: Pedido, ctx: Contexto) {
  const m = new Map<string, { n: number; f: number }>();
  for (const q of ctx.pedidos) {
    if (!q.maquina || q.cd !== p.cd || q.maquina === p.maquina) continue;
    const e = m.get(q.maquina) ?? { n: 0, f: 0 };
    e.n++; if (q.tipo_excecao === "falha_personalizacao") e.f++;
    m.set(q.maquina, e);
  }
  return [...m].sort((a, b) => a[1].f / a[1].n - b[1].f / b[1].n)[0]?.[0];
}

export function recomendar(p: Pedido, fin: Financeiro, ctx: Contexto): Recomendacao {
  const P = ctx.params;
  /** Na faixa de maior risco, esperar a entrega deixa de ser a melhor opção. */
  const limiteEspera = P.faixasCancelamento[0][0];
  const causas = causasDoPedido(p, ctx.causas);
  const alt = transportadoraAlternativa(p, ctx);
  const reenvio = p.valor * P.cmv + (alt?.frete ?? p.frete);
  const reembolsoCompensa = reenvio >= p.valor;
  const motivos: string[] = [];
  const passos: string[] = [];
  let permitidas: AcaoId[] = [];
  let acao: AcaoId;
  let complexidade: Complexidade = "media";
  let custo = 0;
  let maquina: string | undefined;

  const viaAlternativa = alt ? ` pela ${alt.nome} (SLA de ${alt.sla} dias úteis)` : "";
  const refazer = (a: AcaoId, texto: string) => {
    if (reembolsoCompensa) {
      motivos.push(`O reenvio custaria ${brl(reenvio)}, mais do que o valor pago (${brl(p.valor)}): reembolsar sai mais barato.`);
      passos.push("Submeter o reembolso à aprovação", "Avisar o cliente do prazo de estorno");
      custo = p.valor; return "recomendar_reembolso" as const;
    }
    motivos.push(`Refazer o envio custa ${brl(reenvio)}, contra ${brl(p.valor)} de reembolso.`);
    passos.push(texto); custo = reenvio; return a;
  };

  switch (p.tipo_excecao) {
    case "atraso_entrega":
      if (p.data_entrega !== null) {
        acao = "comunicar_cliente"; permitidas = ["comunicar_cliente"]; complexidade = "baixa";
        motivos.push(p.atrasoReal > 0 ? `Já foi entregue, com ${p.atrasoReal} dia(s) úteis de atraso.` : "Já foi entregue, dentro do prazo em dias úteis.");
        passos.push("Enviar mensagem automática de confirmação", "Encerrar a exceção");
        break;
      }
      if (p.atrasoReal === 0) {
        acao = "monitorar_prazo"; permitidas = ["monitorar_prazo", "comunicar_cliente"]; complexidade = "baixa";
        motivos.push("Ainda está no prazo contratado em dias úteis; o alerta usou a data prometida pelo sistema, anterior a esse prazo.");
        passos.push("Informar o prazo correto ao cliente", "Devolver à fila se o prazo real vencer");
        break;
      }
    // eslint-disable-next-line no-fallthrough
    case "rastreio_parado":
      permitidas = ["investigar_transportadora", "solicitar_reenvio", "recomendar_reembolso"];
      if (p.atrasoReal >= limiteEspera) {
        motivos.push(`São ${p.atrasoReal} dias úteis de atraso, na faixa máxima de cancelamento: não vale continuar esperando.`);
        acao = refazer("solicitar_reenvio", `Confirmar a perda com a ${p.transportadora} e reenviar${viaAlternativa}`);
        passos.push("Acionar ressarcimento da transportadora");
      } else {
        acao = "investigar_transportadora";
        motivos.push(p.atrasoReal > 0 ? `São ${p.atrasoReal} dia(s) úteis de atraso: ainda é viável recuperar a entrega original sem custo de reenvio.`
          : "Sem atraso em dias úteis: basta confirmar a posição da carga.");
        passos.push(`Abrir chamado com a ${p.transportadora} pedindo posição e nova previsão`, "Avisar o cliente da nova previsão", `Reavaliar o reenvio se passar de ${limiteEspera - 1} dias úteis de atraso`);
      }
      break;
    case "extravio":
      permitidas = ["solicitar_reenvio", "recomendar_reembolso", "investigar_transportadora"];
      acao = refazer("solicitar_reenvio", `Separar novo pedido e enviar${viaAlternativa}`);
      passos.push(`Acionar ressarcimento da ${p.transportadora}`);
      break;
    case "devolvido_transportadora":
      permitidas = ["solicitar_reenvio", "corrigir_endereco", "recomendar_reembolso"];
      motivos.push("O pacote voltou: é preciso confirmar o endereço antes de reenviar, para não repetir a devolução.");
      acao = refazer("solicitar_reenvio", `Confirmar o endereço com o cliente e reenviar${viaAlternativa}`);
      if (acao === "solicitar_reenvio") passos.push("Conferir se o item devolvido pode ser reaproveitado, o que reduz o custo");
      break;
    case "avaria_transporte":
      permitidas = ["solicitar_reenvio", "recomendar_reembolso"];
      acao = refazer("solicitar_reenvio", `Reenviar com embalagem reforçada${viaAlternativa}`);
      passos.push(`Pedir foto ao cliente e acionar ressarcimento da ${p.transportadora}`);
      break;
    case "vazamento_produto": {
      const lote = causas.find((c) => c.dims.some((d) => d.campo === "lote"));
      permitidas = ["investigar_lote", "solicitar_reenvio", "recomendar_reembolso"];
      if (lote) {
        motivos.push(`O lote ${p.lote_produto} concentra vazamentos (${lote.casos} de ${lote.total} pedidos do grupo): reenviar do mesmo lote repetiria o problema.`);
        acao = refazer("investigar_lote", `Reenviar de um lote diferente do ${p.lote_produto}`);
        passos.push("Encaminhar o lote para a qualidade e bloquear o saldo"); complexidade = "alta";
      } else {
        acao = refazer("solicitar_reenvio", "Reenviar com conferência de vedação");
      }
      break;
    }
    case "item_faltante":
      permitidas = ["solicitar_reenvio", "recomendar_reembolso"];
      acao = refazer("solicitar_reenvio", "Confirmar com o cliente qual item faltou e enviar somente esse item");
      motivos.push(`Custo máximo: a base não informa qual dos ${p.qtd_itens} item(ns)${p.brinde_no_pedido ? " (ou o brinde)" : ""} faltou.`);
      break;
    case "falha_personalizacao":
      permitidas = ["nova_producao", "recomendar_reembolso"]; complexidade = "alta";
      maquina = causas.some((c) => c.dims.some((d) => d.campo === "maquina")) ? maquinaAlternativa(p, ctx) : undefined;
      if (maquina) motivos.push(`A ${p.maquina} concentra falhas de personalização: a nova peça deve sair de outra impressora.`);
      acao = refazer("nova_producao", `Produzir novamente${maquina ? ` na ${maquina}` : ""} e conferir a arte antes de separar`);
      break;
    case "pagamento_pendente":
      acao = "investigar_pagamento"; permitidas = ["investigar_pagamento", "comunicar_cliente"]; complexidade = "baixa";
      motivos.push("Sem pagamento confirmado, não cabe reenvio nem reembolso.");
      passos.push("Verificar a situação no meio de pagamento", "Enviar nova forma de pagamento ao cliente", "Cancelar e liberar o estoque se não houver resposta");
      break;
    case "endereco_divergente":
      acao = "corrigir_endereco"; permitidas = ["corrigir_endereco", "recomendar_reembolso"]; complexidade = "baixa";
      motivos.push("O pedido está parado até o endereço ser confirmado; um contato pode destravar o envio.");
      passos.push("Pedir a confirmação do endereço ao cliente", "Atualizar o cadastro e liberar a expedição");
      break;
    case "ruptura_pos_venda":
      acao = "oferecer_troca"; permitidas = ["oferecer_troca", "recomendar_reembolso"];
      motivos.push("Não há estoque do item: reenviar o mesmo produto não é possível.");
      passos.push("Confirmar a previsão de reposição", "Oferecer produto equivalente ou reembolso, à escolha do cliente");
      break;
  }
  if (p.atrasoReal >= limiteEspera && complexidade === "baixa" && p.via === "humana") complexidade = "media";
  if (p.excecoesDoCliente > 1) passos.push(`Tratar junto as ${p.excecoesDoCliente} exceções abertas deste cliente`);
  if (alt && acao === "solicitar_reenvio") motivos.push(`A rota atual (${p.transportadora}/${p.uf}) está entre as que concentram problemas.`);
  return {
    acao, permitidas, passos, motivos, complexidade, custoEstimado: custo, maquinaAlternativa: maquina, transportadoraAlternativa: alt,
    requerAprovacao: ["recomendar_reembolso", "solicitar_reenvio", "nova_producao", "investigar_lote", "oferecer_troca"].includes(acao),
  };
}
