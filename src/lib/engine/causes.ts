import { calendarioDe } from "./prepare";
import { custoReenvio } from "./finance";
import { REGIAO, ROTULO_TIPO } from "./params";
import { TIPOS, type Parametros, type Pedido, type TipoExcecao } from "./types";

export type Campo = "sku" | "lote" | "marca" | "transportadora" | "regiao" | "maquina" | "turno" | "cd" | "brinde";
export const LER: Record<Campo, (p: Pedido) => string | null> = {
  sku: (p) => p.sku, lote: (p) => p.lote_produto, marca: (p) => p.marca, transportadora: (p) => p.transportadora,
  regiao: (p) => REGIAO[p.uf] ?? null, maquina: (p) => p.maquina, turno: (p) => p.turno, cd: (p) => p.cd,
  brinde: (p) => (p.brinde_no_pedido ? "com brinde" : "sem brinde"),
};

export interface Causa {
  id: string; tipo: TipoExcecao; dims: { campo: Campo; valor: string }[]; titulo: string;
  casos: number; total: number; taxa: number; taxaFora: number; lift: number; z: number;
  /** Casos acima do que se esperaria se o grupo se comportasse como o restante. */
  excesso: number;
  custoDireto: number;
  inicio: { dia: number; antes: number; depois: number } | null;
  /** Data do último pedido do tipo no grupo: mostra se o problema segue ativo. */
  ultimo: number;
  acao: string;
}

const COMBOS: Campo[][] = (() => {
  const s: Campo[] = ["sku", "marca", "transportadora", "maquina", "turno", "cd", "lote"];
  const pares: Campo[][] = [["sku", "lote"], ["sku", "transportadora"], ["marca", "transportadora"],
    ["transportadora", "regiao"], ["cd", "turno"], ["turno", "brinde"], ["cd", "brinde"], ["maquina", "turno"], ["marca", "lote"]];
  return [...s.map((c) => [c]), ...pares, ["cd", "turno", "brinde"]];
})();

const MIN_CASOS = 12, MIN_Z = 6, MIN_LIFT = 2.5, MAX_POR_TIPO = 3;
const chave = (p: Pedido, campos: Campo[]) => {
  const v = campos.map((c) => LER[c](p));
  return v.includes(null) ? null : v.join("\u0001");
};

/**
 * Procura concentrações anormais: para cada tipo de exceção, compara a participação do tipo dentro
 * de um grupo (máquina, lote, rota…) com a participação fora dele. Fica com o grupo de maior desvio
 * padronizado, retira esses pedidos e repete. Nenhum nome de máquina, lote ou transportadora está
 * escrito no código: os achados saem dos dados carregados.
 */
export function detectarCausas(pedidos: Pedido[], P: Parametros): Causa[] {
  const causas: Causa[] = [];
  for (const tipo of TIPOS) {
    const doTipo = (p: Pedido) => p.tipo_excecao === tipo && (tipo !== "atraso_entrega" || p.atrasoReal > 0);
    // Só pedidos que passam por impressora podem ter falha de personalização.
    let pop = tipo === "falha_personalizacao" ? pedidos.filter((p) => p.maquina) : pedidos;
    for (let r = 0; r < MAX_POR_TIPO; r++) {
      let melhor: (Omit<Causa, "titulo" | "acao" | "custoDireto" | "inicio" | "ultimo"> & { membros: Pedido[] }) | null = null;
      for (const campos of COMBOS) {
        const grupos = new Map<string, Pedido[]>();
        let n = 0, k = 0;
        for (const p of pop) {
          const c = chave(p, campos);
          if (c === null) continue;
          n++; if (doTipo(p)) k++;
          const g = grupos.get(c);
          if (g) g.push(p); else grupos.set(c, [p]);
        }
        for (const [c, membros] of grupos) {
          const casos = membros.filter(doTipo).length;
          if (casos < MIN_CASOS || n === membros.length) continue;
          const taxa = casos / membros.length;
          const taxaFora = Math.max((k - casos) / (n - membros.length), 1 / n);
          const geral = k / n;
          const z = (casos - membros.length * geral) / Math.sqrt(membros.length * geral * (1 - geral) || 1);
          const lift = taxa / taxaFora;
          // Um recorte mais específico só vence se for claramente melhor (3% por dimensão extra).
          const nota = z / 1.03 ** (campos.length - 1);
          const atual = melhor ? melhor.z / 1.03 ** (melhor.dims.length - 1) : -1;
          if (z < MIN_Z || lift < MIN_LIFT || nota <= atual) continue;
          const vals = c.split("\u0001");
          melhor = {
            id: `${tipo}-${vals.join("-")}`.replace(/\s+/g, "_"), tipo,
            dims: campos.map((campo, i) => ({ campo, valor: vals[i] })),
            casos, total: membros.length, taxa, taxaFora, lift, z, excesso: casos - membros.length * taxaFora, membros,
          };
        }
      }
      if (!melhor) break;
      const { membros, ...m } = melhor;
      const afetados = membros.filter(doTipo);
      causas.push({
        ...m, titulo: titulo(tipo, m.dims), acao: acaoEstrutural(tipo, m.dims.map((d) => d.campo)),
        custoDireto: afetados.reduce((s, p) => s + custoDiretoTipo(p, P), 0), inicio: inicioDaMudanca(membros, doTipo),
        ultimo: Math.max(...afetados.map((p) => p.data_pedido)),
      });
      const fora = new Set(membros.map((p) => p.order_id));
      pop = pop.filter((p) => !fora.has(p.order_id));
    }
  }
  return causas.sort((a, b) => b.excesso - a.excesso);
}

export const REFAZ: TipoExcecao[] = ["extravio", "avaria_transporte", "vazamento_produto", "item_faltante", "falha_personalizacao"];
export const custoDiretoTipo = (p: Pedido, P: Parametros) =>
  (REFAZ.includes(p.tipo_excecao) ? custoReenvio(p.valor, p.frete, P) : 0) + P.custoContato;

/** Data que melhor separa "antes" e "depois" no grupo; só é reportada quando a taxa sobe ao menos 50%. */
function inicioDaMudanca(membros: Pedido[], doTipo: (p: Pedido) => boolean): Causa["inicio"] {
  const ord = [...membros].sort((a, b) => a.data_pedido - b.data_pedido);
  const total = ord.filter(doTipo).length, n = ord.length;
  let k = 0, melhor: Causa["inicio"] = null, zm = 4;
  ord.forEach((p, i) => {
    if (i >= 15 && n - i >= 15 && p.data_pedido !== ord[i - 1].data_pedido) {
      const antes = k / i, depois = (total - k) / (n - i), geral = total / n;
      const z = (depois - antes) / Math.sqrt(geral * (1 - geral) * (1 / i + 1 / (n - i)) || 1);
      if (z > zm && depois >= 1.5 * antes) { zm = z; melhor = { dia: p.data_pedido, antes, depois }; }
    }
    if (doTipo(p)) k++;
  });
  return melhor;
}

export const pertence = (p: Pedido, c: Causa) => c.dims.every((d) => LER[d.campo](p) === d.valor);
export const causasDoPedido = (p: Pedido, causas: Causa[]) => causas.filter((c) => c.tipo === p.tipo_excecao && pertence(p, c));

const NOME: Record<Campo, (v: string) => string> = {
  sku: (v) => `SKU ${v}`, lote: (v) => `lote ${v}`, marca: (v) => v, transportadora: (v) => v,
  regiao: (v) => `região ${v}`, maquina: (v) => `impressora ${v}`, turno: (v) => `turno da ${v}`, cd: (v) => v,
  brinde: (v) => `pedidos ${v}`,
};
const titulo = (t: TipoExcecao, dims: Causa["dims"]) =>
  `${ROTULO_TIPO[t]}: ${dims.map((d) => NOME[d.campo](d.valor)).join(" · ")}`;

function acaoEstrutural(t: TipoExcecao, c: Campo[]): string {
  if (t === "vazamento_produto") return c.includes("lote")
    ? "Bloquear o saldo do lote nos centros de distribuição, abrir chamado com o fabricante e reenviar somente de outro lote."
    : "Revisar vedação e embalagem do produto antes da expedição.";
  if (t === "falha_personalizacao" && !c.includes("maquina")) return "Revisar calibração, conferência de arte e treinamento nesse grupo antes de liberar a produção.";
  if (t === "falha_personalizacao") return "Parar a impressora para manutenção e calibração, e redistribuir a produção entre as demais do mesmo centro.";
  if (t === "item_faltante") return c.includes("brinde") || c.includes("turno") || c.includes("cd")
    ? "Incluir conferência por peso ou bipagem de todos os itens, inclusive o brinde, no fechamento da caixa nesse turno e centro."
    : "Revisar o processo de separação para esse grupo.";
  if (t === "atraso_entrega" || t === "rastreio_parado") return "Cobrar plano de ação da transportadora pelo SLA contratado e desviar parte do volume da rota enquanto o prazo não normaliza.";
  if (t === "avaria_transporte") return c.includes("transportadora") && !c.includes("marca")
    ? "Auditar o manuseio da transportadora, acionar ressarcimento contratual e desviar os itens frágeis."
    : "Reforçar a embalagem desses produtos e evitar transportadoras com índice alto de avaria.";
  if (t === "extravio" || t === "devolvido_transportadora") return "Pedir à transportadora a apuração das ocorrências e redirecionar parte do volume até a resposta.";
  if (t === "endereco_divergente") return "Validar o CEP e o número no checkout desses pedidos, antes da confirmação da compra.";
  if (t === "ruptura_pos_venda") return "Revisar a sincronização de estoque desses itens e criar estoque de segurança antes de vender.";
  return "Investigar a origem com a área responsável.";
}

/** Verifica se a data prometida do sistema foi calculada em dias corridos em vez de úteis. */
export function diagnosticoPrazo(pedidos: Pedido[], P: Parametros) {
  const corridos = pedidos.filter((p) => p.data_prometida === p.data_pedido + P.diasSeparacao + p.slaDiasUteis).length;
  const atrasos = pedidos.filter((p) => p.tipo_excecao === "atraso_entrega");
  return {
    total: pedidos.length, corridos,
    emDiaNaoUtil: pedidos.filter((p) => !calendarioDe(P).util(p.data_prometida)).length,
    atrasosRegistrados: atrasos.length,
    falsosAtrasos: atrasos.filter((p) => p.atrasoReal === 0).length,
    atrasosEntregues: atrasos.filter((p) => p.data_entrega !== null).length,
    diferencaMedia: pedidos.reduce((s, p) => s + (p.prazoReal - p.data_prometida), 0) / Math.max(1, pedidos.length),
  };
}

/** Separa, por tipo, o que está concentrado em uma causa (mudar processo) do que está espalhado (caso a caso). */
export function estruturalPorTipo(pedidos: Pedido[], causas: Causa[]) {
  return TIPOS.map((tipo) => {
    const l = pedidos.filter((p) => p.tipo_excecao === tipo);
    const emCausa = l.filter((p) => (tipo !== "atraso_entrega" || p.atrasoReal > 0) && causasDoPedido(p, causas).length > 0).length;
    const falsos = tipo === "atraso_entrega" ? l.filter((p) => p.atrasoReal === 0).length : 0;
    return { tipo, total: l.length, emCausa, falsos, espalhados: l.length - emCausa - falsos };
  }).sort((a, b) => b.total - a.total);
}
