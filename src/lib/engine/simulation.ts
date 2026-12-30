import { baseCancelamento, calcularFinanceiro, probEm } from "./finance";
import { PESOS_PADRAO } from "./params";
import { calendarioDe } from "./prepare";
import { abertasPorCliente, valorPrioridade } from "./priority";
import type { BaseDados, Parametros, Pedido, Pesos } from "./types";

export interface ResultadoPolitica {
  id: "fifo" | "fifo_limpo" | "valor" | "inteligente"; nome: string; descricao: string;
  /** Exposição de hoje coberta pelas tratativas do dia 1. */
  coberturaDia1: number;
  /** Exposição acumulada coberta ao fim de cada dia útil. */
  curva: number[];
  /** Risco extra de cancelamento criado pela espera até o pedido ser tratado. */
  agravamento: number;
  dias: number;
  /** Tratativas do dia 1 gastas com linha duplicada, atraso já entregue ou atraso inexistente. */
  desperdicioDia1: number;
  /** Pedidos atendidos no dia 1, na ordem. */
  dia1: { id: string; exposicao: number; desperdicio: boolean }[];
}

/**
 * Compara políticas de fila sobre a mesma base, a mesma capacidade e a mesma medida de risco.
 * Premissas: nenhuma exceção nova entra, cada tratativa conclui o caso e o atraso segue contando até o dia do atendimento.
 */
export function simular(base: BaseDados, pedidos: Pedido[], pesos: Pesos = PESOS_PADRAO, capacidade: number = base.params.capacidadeDiaria) {
  const P = base.params, calendario = calendarioDe(P);
  const hoje = base.dataReferencia;
  const abertas = abertasPorCliente(pedidos);
  const n = (p: Pedido) => abertas.get(p.customer_id) ?? 1;
  const porId = new Map(pedidos.map((p) => [p.order_id, p]));
  const expo = new Map(pedidos.map((p) => [p.order_id, p.via === "lote" ? 0 : calcularFinanceiro(p, hoje, pesos.horizonte, n(p), P).exposicao]));
  const total = [...expo.values()].reduce((a, b) => a + b, 0);
  const humanos = pedidos.filter((p) => p.via === "humana");
  const dia = (k: number) => (k === 0 ? hoje : calendario.somarUteis(hoje, k));

  const linhas = base.pedidos.map((p, i) => ({ id: p.order_id, ab: p.data_abertura_excecao, i }))
    .sort((a, b) => a.ab - b.ab || a.i - b.i).map((l) => l.id);
  const fixo = (ids: string[]) => {
    const dias: string[][] = [];
    for (let i = 0; i < ids.length; i += capacidade) dias.push(ids.slice(i, i + capacidade));
    return dias;
  };
  /** A fila inteligente é recalculada a cada manhã, com o atraso daquele dia. */
  const dinamico = () => {
    const dias: string[][] = [];
    let resta = humanos;
    while (resta.length) {
      const d = dia(dias.length);
      const ord = resta.map((p) => ({ p, v: valorPrioridade(p, calcularFinanceiro(p, d, pesos.horizonte, n(p), P), pesos) }))
        .sort((a, b) => b.v - a.v || a.p.ordemChegada - b.p.ordemChegada).map((x) => x.p);
      dias.push(ord.slice(0, capacidade).map((p) => p.order_id));
      resta = ord.slice(capacidade);
    }
    return dias;
  };

  const avaliar = (id: ResultadoPolitica["id"], nome: string, descricao: string, dias: string[][]): ResultadoPolitica => {
    const vistos = new Set<string>();
    let acum = 0, agravamento = 0;
    const dia1: ResultadoPolitica["dia1"] = [];
    const curva = dias.map((ids, k) => {
      for (const oid of ids) {
        const p = porId.get(oid)!;
        if (k === 0) {
          const desperdicio = vistos.has(oid) || p.via === "lote";
          dia1.push({ id: oid, exposicao: desperdicio ? 0 : expo.get(oid)!, desperdicio });
        }
        if (vistos.has(oid)) continue;
        vistos.add(oid);
        acum += expo.get(oid)!;
        if (p.via === "humana") agravamento += (probEm(p, dia(k), P) - probEm(p, hoje, P)) * baseCancelamento(p, P);
      }
      return acum;
    });
    return { id, nome, descricao, coberturaDia1: curva[0] ?? 0, curva, agravamento, dias: dias.length, dia1, desperdicioDia1: dia1.filter((x) => x.desperdicio).length };
  };

  const politicas = [
    avaliar("fifo", "FIFO atual", "Ordem de chegada, com duplicatas e falsos atrasos na fila", fixo(linhas)),
    avaliar("fifo_limpo", "FIFO com a fila limpa", "Ordem de chegada, só com o que exige uma pessoa",
      fixo([...humanos].sort((a, b) => a.ordemChegada - b.ordemChegada).map((p) => p.order_id))),
    avaliar("valor", "Maior valor primeiro", "Ordena só pelo valor do pedido",
      fixo([...humanos].sort((a, b) => b.valor - a.valor || a.ordemChegada - b.ordemChegada).map((p) => p.order_id))),
    avaliar("inteligente", "GoOps", "Risco em R$ por tratativa, recalculado a cada dia", dinamico()),
  ];
  return { total, politicas, capacidade };
}

/** Quanto a fila do dia muda quando os ajustes de política (severidade e bloqueio) são zerados. */
export function sensibilidadeAjustes(pedidos: Pedido[], hoje: number, pesos: Pesos, P: Parametros) {
  const abertas = abertasPorCliente(pedidos);
  const topo = (w: Pesos) => new Set(
    pedidos.filter((p) => p.via === "humana")
      .map((p) => ({ id: p.order_id, v: valorPrioridade(p, calcularFinanceiro(p, hoje, w.horizonte, abertas.get(p.customer_id) ?? 1, P), w) }))
      .sort((a, b) => b.v - a.v).slice(0, P.capacidadeDiaria).map((x) => x.id));
  const a = topo(pesos), b = topo({ ...pesos, severidade: 0, bloqueio: 0 });
  return [...a].filter((x) => b.has(x)).length;
}
