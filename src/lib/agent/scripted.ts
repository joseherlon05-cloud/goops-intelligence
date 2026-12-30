import { ROTULO_ACAO, ROTULO_TIPO } from "../engine/params";
import { TIPOS, type AcaoId, type PedidoPriorizado } from "../engine/types";
import type { Evento } from "./loop";
import { executarFerramenta, type AmbienteAgente } from "./tools";

const brl = (v: unknown) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function mensagemPadrao(p: PedidoPriorizado, a: AcaoId): string {
  const ref = `pedido ${p.order_id}`;
  const m: Record<AcaoId, string> = {
    investigar_transportadora: `À ${p.transportadora}: solicitamos a posição atual e a nova previsão de entrega do ${ref}, com destino a ${p.uf}. O prazo contratado já foi ultrapassado. Aguardamos retorno ainda hoje.`,
    solicitar_reenvio: `Olá! Identificamos um problema com o seu ${ref} e pedimos desculpas. Estamos providenciando uma solução de reenvio. Para seguir, confirme por favor o seu endereço de entrega.`,
    recomendar_reembolso: `Olá! Pedimos desculpas pelo problema com o seu ${ref}. Encaminhamos o seu caso para análise de reembolso e voltaremos com a confirmação e o prazo.`,
    nova_producao: `Olá! A personalização do seu ${ref} não passou no nosso controle de qualidade. Encaminhamos uma nova produção e avisaremos assim que a peça for enviada.`,
    corrigir_endereco: `Olá! Para liberar o envio do seu ${ref}, precisamos que você confirme o endereço completo de entrega, com número, complemento e CEP.`,
    investigar_pagamento: `Olá! Ainda não recebemos a confirmação do pagamento do seu ${ref}. Se você já pagou, responda com o comprovante; se preferir, podemos enviar uma nova forma de pagamento.`,
    investigar_lote: `Olá! Lamentamos o vazamento no produto do seu ${ref}. Estamos analisando o ocorrido e providenciando a substituição. Se puder, envie uma foto da embalagem.`,
    oferecer_troca: `Olá! O item do seu ${ref} ficou indisponível no estoque, e pedimos desculpas. Você prefere um produto equivalente ou seguir com a análise de reembolso?`,
    comunicar_cliente: `Olá! Consta que o seu ${ref} foi entregue. Está tudo certo com ele? Se precisar de algo, é só responder a esta mensagem.`,
    monitorar_prazo: `Olá! O seu ${ref} está a caminho e dentro do prazo de entrega. Acompanhamos o envio e avisaremos se algo mudar.`,
  };
  return m[a];
}

/**
 * Roteiro fixo, usado quando o modelo de linguagem não está disponível. Usa as mesmas ferramentas e
 * regras do agente, mas não há raciocínio do modelo; a interface deixa isso explícito.
 */
export function executarRoteiro(pergunta: string, amb: AmbienteAgente, aoEvento: (e: Evento) => void): void {
  const usar = (nome: string, args: Record<string, unknown> = {}) => {
    const saida = executarFerramenta(nome, args, amb);
    aoEvento({ tipo: "ferramenta", nome, args, saida });
    return saida;
  };
  const responder = (texto: string) => aoEvento({ tipo: "resposta", texto });
  const q = pergunta.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const p = pergunta.split(/[^A-Za-z0-9_]+/).map((t) => amb.porId.get(t.toUpperCase())).find(Boolean);

  if (p) {
    const id = { order_id: p.order_id };
    usar("consultar_detalhes_pedido", id);
    usar("consultar_historico_cliente", { customer_id: p.customer_id });
    usar("consultar_transportadora", { nome: p.transportadora, uf: p.uf });
    const risco = usar("calcular_risco_cancelamento", id), imp = usar("calcular_impacto_financeiro", id);
    const causa = usar("verificar_causa_estrutural", id);
    usar("recomendar_acao", id);
    const justificativa = `${p.rec.motivos.join(" ")} Exposição estimada de ${brl(imp.exposicao_estimada)}, com ${risco.probabilidade_hoje} de risco de cancelamento.`;
    const reg = usar("registrar_plano_de_tratamento", { ...id, decisao: p.rec.acao, justificativa, mensagem: mensagemPadrao(p, p.rec.acao) });
    const padrao = (causa.padroes as { padrao: string }[] | undefined)?.[0]?.padrao;
    responder([
      `**${ROTULO_ACAO[p.rec.acao]}** para o pedido ${p.order_id}.`, "", ...p.rec.motivos.map((m) => `- ${m}`),
      `- Exposição estimada: ${brl(imp.exposicao_estimada)}. Risco de cancelamento: ${risco.probabilidade_hoje}.`,
      ...(padrao ? [`- Faz parte de um padrão recorrente: ${padrao}.`] : []), "",
      reg.erro ? `O plano não foi registrado: ${reg.erro}` : "Plano registrado como simulação.",
    ].join("\n"));
    return;
  }
  type Pad = { padrao: string; casos: number; leitura: string; mudanca_sugerida: string };
  if (/exporta|csv|baixar/.test(q)) {
    const s = usar("exportar_fila_priorizada", { somente_hoje: /hoje/.test(q) });
    return responder(`Exportei ${s.linhas} linhas em **${s.arquivo}**.`);
  }
  if (/lote/.test(q) && /comunica|encerr|encaminh/.test(q)) {
    const s = usar("encaminhar_comunicacao_em_lote");
    return responder(`${s.registrados} comunicações em lote registradas como simulação. ${s.observacao}`);
  }
  if (/transportadora/.test(q)) {
    const s = usar("comparar_transportadoras") as { transportadoras: ReturnType<typeof Object>[]; padroes: string[] };
    const l = s.transportadoras as { nome: string; excecoes: number; atrasosReais: number; avarias: number }[];
    return responder([`**${l[0].nome}** concentra mais exceções: ${l[0].excecoes}.`, "", ...l.map((t) => `- ${t.nome}: ${t.excecoes} exceções, ${t.atrasosReais} atrasos reais, ${t.avarias} avarias`), "", "Padrões detectados:", ...s.padroes.map((x) => `- ${x}`)].join("\n"));
  }
  const tipo = TIPOS.find((t) => q.includes(ROTULO_TIPO[t].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(" ").at(-1)!) || q.includes(t.split("_")[0]));
  if (/padr|causa|falha|recorren|problema/.test(q)) {
    const s = usar("analisar_padroes", tipo ? { tipo_excecao: tipo } : {}) as { padroes: Pad[] };
    if (!s.padroes.length) return responder(`Nenhuma concentração anormal em ${tipo ? ROTULO_TIPO[tipo].toLowerCase() : "nenhum tipo"}: os casos estão espalhados.`);
    return responder([...s.padroes.map((c) => `- **${c.padrao}**: ${c.casos} casos. ${c.leitura}. ${c.mudanca_sugerida}`), "", "São participações entre exceções: indicam onde investigar, não provam a causa."].join("\n"));
  }
  if (/fifo|resumo|operacao|geral|capacidade/.test(q)) {
    const s = usar("resumo_operacao") as Record<string, number> & { simulacao: Record<string, number> };
    return responder([`São ${s.fila_humana} pedidos na fila humana, com ${brl(s.exposicao_estimada)} de exposição estimada.`, "", `- Cobertura simulada no dia 1: ${brl(s.simulacao.cobertura_dia1_priorizada)}, contra ${brl(s.simulacao.cobertura_dia1_fifo)} no FIFO.`, `- ${s.comunicacao_em_lote} casos podem sair da fila por comunicação em lote.`].join("\n"));
  }
  if (/risco|priori|financeir|maior|fila|hoje|valor/.test(q)) {
    const s = usar("listar_fila", { ordenar_por: /financeir|risco/.test(q) ? "exposicao" : "prioridade", limite: 5, ...(tipo ? { tipo_excecao: tipo } : {}) }) as { pedidos: { order_id: string; tipo: keyof typeof ROTULO_TIPO; exposicao: number; risco: string; atraso: number }[] };
    return responder(["Pedidos com maior exposição estimada:", "", ...s.pedidos.map((x) => `- **${x.order_id}** (${ROTULO_TIPO[x.tipo]}): ${brl(x.exposicao)}, ${x.risco} de risco, ${x.atraso} dias úteis de atraso`)].join("\n"));
  }
  responder("Sem o modelo de linguagem, atendo a pedidos específicos. Informe o ID de um pedido ou pergunte sobre maior risco financeiro, padrões de um tipo de exceção, transportadoras ou a comparação com o FIFO.");
}
