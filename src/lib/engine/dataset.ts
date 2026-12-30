import { parseDia } from "./calendar";
import { lerCsv } from "./csv";
import { lerParametros } from "./parametros";
import { STATUS, TIPOS, type BaseDados, type Cliente, type PedidoBruto, type Transportadora } from "./types";

export class ErroDados extends Error {
  constructor(public problemas: string[]) {
    super(problemas.slice(0, 5).join(" · ") + (problemas.length > 5 ? ` · e mais ${problemas.length - 5}` : ""));
  }
}

const COLUNAS = {
  pedidos: ["order_id", "customer_id", "marca", "data_pedido", "valor", "sku", "descricao_produto", "qtd_itens",
    "brinde_no_pedido", "tipo_excecao", "status", "transportadora", "uf", "cidade", "data_prometida",
    "data_entrega", "maquina", "turno", "cd", "lote_produto", "data_abertura_excecao"],
  clientes: ["customer_id", "n_pedidos", "receita_acumulada", "data_primeiro_pedido", "n_contatos_atendimento"],
  transportadoras: ["transportadora", "uf_atendida", "sla_contratado_dias_uteis", "custo_medio_frete"],
};

export interface ArquivosCsv { pedidos: string; clientes: string; transportadoras: string; parametros: string }

/** Valida e tipa os três CSVs e os parâmetros. Nada é corrigido em silêncio: linha inválida gera erro com o número da linha. */
export function montarBase(arq: ArquivosCsv, origem: BaseDados["origem"], nome: string): BaseDados {
  const erros: string[] = [];
  const tabela = (k: keyof typeof COLUNAS) => {
    const l = lerCsv(arq[k]);
    if (!l.length) throw new ErroDados([`${k}: arquivo vazio`]);
    const faltam = COLUNAS[k].filter((c) => !(c in l[0]));
    if (faltam.length) throw new ErroDados([`${k}: colunas ausentes (${faltam.join(", ")})`]);
    return l;
  };
  const num = (s: string, onde: string, min = 0) => {
    const v = s === "" ? NaN : Number(s);
    if (!Number.isFinite(v) || v < min) erros.push(`${onde}: número inválido "${s}"`);
    return v;
  };
  const data = (s: string, onde: string) => {
    const d = parseDia(s);
    if (d === null) erros.push(`${onde}: data inválida "${s}"`);
    return d ?? 0;
  };

  const transportadoras: Transportadora[] = tabela("transportadoras").map((l, i) => ({
    transportadora: l.transportadora, uf_atendida: l.uf_atendida,
    sla_contratado_dias_uteis: num(l.sla_contratado_dias_uteis, `transportadoras linha ${i + 2}`),
    custo_medio_frete: num(l.custo_medio_frete, `transportadoras linha ${i + 2}`),
  }));
  const clientes: Cliente[] = tabela("clientes").map((l, i) => ({
    customer_id: l.customer_id,
    n_pedidos: num(l.n_pedidos, `clientes linha ${i + 2}`, 1),
    receita_acumulada: num(l.receita_acumulada, `clientes linha ${i + 2}`),
    data_primeiro_pedido: data(l.data_primeiro_pedido, `clientes linha ${i + 2}`),
    n_contatos_atendimento: num(l.n_contatos_atendimento, `clientes linha ${i + 2}`),
  }));
  const idsCliente = new Set(clientes.map((c) => c.customer_id));
  const rotas = new Set(transportadoras.map((t) => `${t.transportadora}|${t.uf_atendida}`));

  const pedidos: PedidoBruto[] = tabela("pedidos").map((l, i) => {
    const onde = `pedidos linha ${i + 2}`;
    if (!l.order_id) erros.push(`${onde}: order_id vazio`);
    if (!(TIPOS as readonly string[]).includes(l.tipo_excecao)) erros.push(`${onde}: tipo desconhecido "${l.tipo_excecao}"`);
    if (!(STATUS as readonly string[]).includes(l.status)) erros.push(`${onde}: status desconhecido "${l.status}"`);
    if (!idsCliente.has(l.customer_id)) erros.push(`${onde}: cliente sem cadastro`);
    if (!rotas.has(`${l.transportadora}|${l.uf}`)) erros.push(`${onde}: sem SLA para ${l.transportadora}/${l.uf}`);
    return {
      order_id: l.order_id, customer_id: l.customer_id, marca: l.marca, sku: l.sku,
      descricao_produto: l.descricao_produto, transportadora: l.transportadora, uf: l.uf, cidade: l.cidade,
      turno: l.turno, cd: l.cd, lote_produto: l.lote_produto, maquina: l.maquina || null,
      tipo_excecao: l.tipo_excecao as PedidoBruto["tipo_excecao"], status: l.status as PedidoBruto["status"],
      valor: num(l.valor, onde), qtd_itens: num(l.qtd_itens, onde, 1),
      brinde_no_pedido: l.brinde_no_pedido.toLowerCase() === "true",
      data_pedido: data(l.data_pedido, onde), data_prometida: data(l.data_prometida, onde),
      data_entrega: l.data_entrega ? data(l.data_entrega, onde) : null,
      data_abertura_excecao: data(l.data_abertura_excecao, onde),
    };
  });
  if (erros.length) throw new ErroDados(erros);

  const { params, dataReferencia, faltam } = lerParametros(arq.parametros);
  if (faltam.length) throw new ErroDados([`parametros.md: não encontrei ${faltam.join(", ")}`]);
  return { origem, nome, pedidos, clientes, transportadoras, dataReferencia, params };
}
