import { parseDia } from "../engine/calendar";
import { calendarioDe, prazoContratual } from "../engine/prepare";
import type { BaseDados, Cliente, Parametros, PedidoBruto, Status, TipoExcecao, Transportadora } from "../engine/types";

/** Gerador pseudoaleatório com semente fixa: a demonstração é idêntica em todo acesso. */
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parâmetros INVENTADOS para a demonstração. Não são os de nenhuma empresa. */
export const PARAMS_DEMO: Parametros = {
  capacidadeDiaria: 100, minutosPorTratativa: 15, cmv: 0.35, custoContato: 6,
  limiteAltoValor: 900, recompraAltoValor: 0.55, recompraDemais: 0.2, perdaRecompraMalResolvida: 0.4,
  diasSeparacao: 2, feriados: ["2026-05-01", "2026-06-04"].map((d) => parseDia(d)!),
  faixasCancelamento: [[13, 0.5], [8, 0.3], [4, 0.12], [1, 0.05]],
};

const ROTAS: [string, [string, string][], number, number][] = [
  ["Sudeste", [["SP", "Cidade 01"], ["SP", "Cidade 02"], ["RJ", "Cidade 03"], ["MG", "Cidade 04"], ["ES", "Cidade 05"]], 2, 15],
  ["Sul", [["PR", "Cidade 06"], ["SC", "Cidade 07"], ["RS", "Cidade 08"]], 5, 19],
  ["Nordeste", [["BA", "Cidade 09"], ["PE", "Cidade 10"], ["CE", "Cidade 11"]], 7, 25],
  ["Centro-Oeste", [["GO", "Cidade 12"], ["DF", "Cidade 13"]], 4, 21],
  ["Norte", [["PA", "Cidade 14"], ["AM", "Cidade 15"]], 9, 32],
];
const TRANSP: [string, number, number][] = [["Alfa Cargas", 1, 0.95], ["Beta Log", 0, 1.1], ["Delta Express", 0, 0.9], ["Sigma Entregas", 2, 0.85]];
const MARCAS: [string, string, number, string][] = [
  ["Marca Aurora", "AUR", 10, "Capa personalizada modelo"], ["Marca Brisa", "BRI", 8, "Creme corporal"],
  ["Marca Cristal", "CRI", 12, "Perfume em vidro"], ["Marca Duna", "DUN", 14, "Hidratante facial"],
];

/**
 * Base FICTÍCIA da versão pública. Marcas, transportadoras, SKUs, cidades, clientes, parâmetros,
 * período e proporções são inventados. Alguns problemas são plantados de propósito, só para mostrar
 * a detecção de causas; eles não representam o que existe nos arquivos do desafio.
 */
export function gerarDemo(total = 1200, semente = 4242): BaseDados {
  const r = mulberry32(semente);
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const de = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  const P = PARAMS_DEMO, calendario = calendarioDe(P);
  const ref = parseDia("2026-06-30")!, inicio = parseDia("2026-04-27")!;

  const transportadoras: Transportadora[] = TRANSP.flatMap(([nome, extra, fator]) =>
    ROTAS.flatMap(([, cidades, sla, frete]) => [...new Set(cidades.map((c) => c[0]))].map((uf) => ({
      transportadora: nome, uf_atendida: uf, sla_contratado_dias_uteis: sla + extra, custo_medio_frete: +(frete * fator).toFixed(2),
    }))));
  const sla = new Map(transportadoras.map((t) => [`${t.transportadora}|${t.uf_atendida}`, t.sla_contratado_dias_uteis]));

  const clientes: Cliente[] = Array.from({ length: 820 }, (_, i) => {
    const n = 1 + Math.floor(-Math.log(1 - r() * 0.999) * 4);
    return {
      customer_id: `CF${20001 + i}`, n_pedidos: n, receita_acumulada: +(n * (55 + r() * 190)).toFixed(2),
      data_primeiro_pedido: inicio - int(1, 540), n_contatos_atendimento: Math.floor(-Math.log(1 - r() * 0.99) * 0.9),
    };
  });

  const pedidos: PedidoBruto[] = Array.from({ length: total }, (_, i) => {
    const [marca, pre, nSku, desc] = de([...MARCAS, MARCAS[0]]);
    const kSku = int(1, nSku), sku = `${pre}-${String(kSku).padStart(3, "0")}`;
    const [regiao, cidades] = de([ROTAS[0], ROTAS[0], ROTAS[1], ROTAS[1], ROTAS[2], ROTAS[3], ROTAS[4]]);
    const [uf, cidade] = de(cidades);
    const transportadora = de(TRANSP)[0], cd = de(["CD-A", "CD-B"]), turno = de(["manhã", "tarde", "noite"]);
    const brinde = r() < 0.35, data = int(inicio, ref - 3);
    const maquina = pre === "AUR" ? de(cd === "CD-A" ? ["PRT-01", "PRT-02"] : ["PRT-03", "PRT-04"]) : null;
    const lote = `LX0${int(5, 8)}-${de(["A", "B", "C"])}`;

    const peso: [TipoExcecao, number][] = [
      ["atraso_entrega", 24], ["extravio", transportadora === "Beta Log" && regiao === "Norte" ? 150 : 5], ["rastreio_parado", 9],
      ["devolvido_transportadora", transportadora === "Sigma Entregas" && data >= inicio + 30 ? 75 : 6], ["avaria_transporte", sku === "CRI-007" ? 400 : 9],
      ["vazamento_produto", pre === "AUR" ? 0 : 6], ["item_faltante", sku === "BRI-003" ? 320 : 8],
      ["falha_personalizacao", !maquina ? 0 : turno === "tarde" ? 110 : 9],
      ["pagamento_pendente", 9], ["ruptura_pos_venda", 7], ["endereco_divergente", pre === "DUN" ? 55 : 6],
    ];
    let x = r() * peso.reduce((s, p) => s + p[1], 0);
    const tipo = peso.find(([, w]) => (x -= w) < 0)![0];

    const s = sla.get(`${transportadora}|${uf}`)!, prazo = prazoContratual(data, s, P);
    let entrega: number | null = null, abertura: number;
    if (["avaria_transporte", "vazamento_produto", "item_faltante"].includes(tipo)) {
      entrega = Math.min(ref - 1, calendario.somarUteis(prazo - int(1, 3), int(0, 4)));
      abertura = Math.min(ref, entrega + int(0, 3));
    } else if (tipo === "atraso_entrega") {
      const chega = calendario.somarUteis(prazo - 2, int(1, 11));
      if (chega < ref && r() < 0.6) entrega = chega;
      abertura = Math.min(ref, Math.max(data + 1, (entrega ?? prazo) + int(-1, 2)));
    } else if (["pagamento_pendente", "endereco_divergente", "ruptura_pos_venda", "falha_personalizacao"].includes(tipo)) {
      abertura = Math.min(ref, data + int(0, 3));
    } else abertura = Math.min(ref, prazo + int(-1, 4));
    abertura = Math.max(abertura, data);

    const q = r();
    const status: Status = q < 0.45 ? "aberta" : q < 0.68 ? "em_analise"
      : ["pagamento_pendente", "endereco_divergente", "ruptura_pos_venda"].includes(tipo) ? "aguardando_cliente" : "aguardando_transportadora";
    return {
      order_id: `PD${100001 + i}`, customer_id: de(clientes).customer_id, marca, data_pedido: data,
      valor: +(18 + -Math.log(1 - r() * 0.995) * 95).toFixed(2), sku, descricao_produto: `${desc} ${kSku}`,
      qtd_itens: int(1, 4), brinde_no_pedido: brinde, tipo_excecao: tipo, status, transportadora, uf, cidade,
      data_prometida: calendario.somarUteis(data, s), data_entrega: entrega, maquina, turno, cd, lote_produto: lote,
      data_abertura_excecao: abertura,
    };
  });
  // Algumas linhas repetidas, para mostrar a unificação.
  for (let i = 0; i < 15; i++) pedidos.push({ ...pedidos[i * 71] });
  return { origem: "demo", nome: "Base fictícia de demonstração", pedidos, clientes, transportadoras, dataReferencia: ref, params: P };
}
