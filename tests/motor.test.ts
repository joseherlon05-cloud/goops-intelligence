import { describe, expect, it } from "vitest";
import { fila, preparar, resumo } from "@/lib/engine";
import { custoReenvio, probCancelamento, probRecompra } from "@/lib/engine/finance";
import { PESOS_PADRAO } from "@/lib/engine/params";
import { simular } from "@/lib/engine/simulation";
import { gerarDemo } from "@/lib/demo/generate";
import { base, cliente, d, P, pedido } from "./fixture";

const um = (o: Parameters<typeof pedido>[0], c = cliente()) => fila(preparar(base([pedido(o)], [c])))[0];

describe("parâmetros de negócio", () => {
  it("faixas de cancelamento, inclusive nas bordas", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 11, 12, 60].map((n) => probCancelamento(n, P))).toEqual([0, 0, 0.1, 0.1, 0.2, 0.2, 0.3, 0.3, 0.5, 0.5]);
  });
  it("custos e recompra", () => {
    expect(custoReenvio(100, 20, P)).toBeCloseTo(45);
    expect(probRecompra(1000, P)).toBe(0.2); // "acima de" não inclui o próprio limite
    expect(probRecompra(1000.01, P)).toBe(0.6);
  });
  it("a capacidade e os custos vêm da base, não do código", () => {
    const b = base([pedido(), pedido({ order_id: "P2" })]);
    expect(fila(preparar({ ...b, params: { ...P, capacidadeDiaria: 1 } })).map((p) => p.hoje)).toEqual([true, false]);
    expect(fila(preparar({ ...b, params: { ...P, cmv: 0.5 } }))[0].fin.custoReenvio).toBeCloseTo(70);
  });
});

describe("financeiro por pedido", () => {
  it("calcula cancelamento e recompra", () => {
    const p = um({});
    expect(p.atrasoReal).toBeGreaterThan(12);
    expect(p.fin.perdaCancelamento).toBeCloseTo(50);
    expect(p.fin.perdaRecompra).toBeCloseTo(0.2 * 0.4 * 100 * 0.75);
    expect(p.fin.agravamento).toBe(0); // já está na faixa máxima
    expect(p.fin.exposicao).toBeCloseTo(56);
  });
  it("mede o agravamento de quem está prestes a mudar de faixa", () => {
    const p = um({ data_pedido: d("2026-06-19") }); // prazo 24/06: 4 dias úteis hoje, 9 em uma semana
    expect(p.atrasoReal).toBe(4);
    expect(p.fin.agravamento).toBeCloseTo((0.3 - 0.2) * 100);
  });
  it("pagamento pendente perde margem, não reembolso", () => {
    const p = um({ tipo_excecao: "pagamento_pendente" });
    expect(p.fin.perdaCancelamento).toBeCloseTo(0.5 * 75);
    expect(p.fin.custoReembolso).toBe(0);
    expect(p.rec.permitidas).not.toContain("recomendar_reembolso");
  });
  it("não conta a recompra do mesmo cliente duas vezes", () => {
    const f = fila(preparar(base([pedido(), pedido({ order_id: "P2" })])));
    expect(f.reduce((s, p) => s + p.fin.perdaRecompra, 0)).toBeCloseTo(6);
  });
});

describe("triagem", () => {
  it("atraso já entregue e falso atraso não consomem tratativa", () => {
    expect(um({ tipo_excecao: "atraso_entrega", data_entrega: d("2026-05-20") })).toMatchObject({ via: "lote", rec: { acao: "comunicar_cliente" } });
    // sexta 26/06, SLA 2: sistema diz 29/06, contrato diz 01/07
    expect(um({ tipo_excecao: "atraso_entrega", data_pedido: d("2026-06-26"), data_prometida: d("2026-06-29") }))
      .toMatchObject({ via: "lote", atrasoReal: 0, atrasoSistema: 1, rec: { acao: "monitorar_prazo" } });
  });
  it("junta duplicatas e registra o conflito de status", () => {
    const pre = preparar(base([pedido(), pedido({ status: "em_analise" })]));
    expect(pre.pedidos).toHaveLength(1);
    expect(pre.pedidos[0]).toMatchObject({ linhasDuplicadas: 1, status: "em_analise" });
    expect(pre.pedidos[0].statusConflitantes).toHaveLength(2);
  });
});

describe("recomendação", () => {
  it("reembolsa quando reenviar custa mais que o pedido", () => {
    expect(um({ valor: 26 }).rec.acao).toBe("recomendar_reembolso"); // 6,50 + 20 = 26,50
    expect(um({ valor: 27 }).rec.acao).toBe("solicitar_reenvio"); // 6,75 + 20 = 26,75
  });
  it("atraso recuperável investiga; atraso na faixa máxima reenvia", () => {
    expect(um({ tipo_excecao: "rastreio_parado", data_pedido: d("2026-06-19") }).rec.acao).toBe("investigar_transportadora");
    expect(um({ tipo_excecao: "rastreio_parado" }).rec.acao).toBe("solicitar_reenvio");
  });
  it("a ação recomendada é sempre uma ação permitida", () => {
    for (const p of fila(preparar(gerarDemo()))) expect(p.rec.permitidas).toContain(p.rec.acao);
  });
});

describe("fila e simulação", () => {
  const demo = gerarDemo(), pre = preparar(demo), f = fila(pre), s = simular(demo, pre.pedidos);
  const pol = Object.fromEntries(s.politicas.map((p) => [p.id, p]));
  it("ordena por valor de prioridade, com a via em lote no fim", () => {
    const h = f.filter((p) => p.via === "humana");
    expect(f.slice(0, h.length).every((p) => p.via === "humana")).toBe(true);
    for (let i = 1; i < h.length; i++) expect(h[i - 1].valorPrioridade).toBeGreaterThanOrEqual(h[i].valorPrioridade);
  });
  it("todas as políticas cobrem o mesmo total no fim", () => {
    for (const p of s.politicas) expect(p.curva.at(-1)).toBeCloseTo(s.total, 4);
    expect(s.total).toBeCloseTo(resumo(f, demo.params).exposicao, 4);
  });
  it("supera o FIFO no dia 1 e no agravamento", () => {
    expect(pol.inteligente.coberturaDia1).toBeGreaterThan(pol.fifo.coberturaDia1);
    expect(pol.inteligente.agravamento).toBeLessThan(pol.fifo.agravamento);
  });
  it("os pesos alteram a fila", () => {
    const outra = fila(pre, { ...PESOS_PADRAO, cancelamento: 0, agravamento: 0 });
    expect(outra.slice(0, 50).map((p) => p.order_id)).not.toEqual(f.slice(0, 50).map((p) => p.order_id));
  });
});

describe("detecção de causas", () => {
  const causas = preparar(gerarDemo()).causas;
  const achou = (tipo: string, ...v: string[]) => causas.some((c) => c.tipo === tipo && v.every((x) => c.dims.some((k) => k.valor === x)));
  it("encontra os problemas plantados na demonstração", () => {
    expect(achou("falha_personalizacao", "tarde")).toBe(true);
    expect(achou("extravio", "Beta Log", "Norte")).toBe(true);
    expect(achou("avaria_transporte", "CRI-007")).toBe(true);
    expect(achou("item_faltante", "BRI-003")).toBe(true);
    expect(achou("devolvido_transportadora", "Sigma Entregas")).toBe(true);
    expect(achou("endereco_divergente", "Marca Duna")).toBe(true);
  });
  it("não inventa causa em tipo distribuído ao acaso", () => {
    for (const t of ["pagamento_pendente", "atraso_entrega", "rastreio_parado", "vazamento_produto", "ruptura_pos_venda"]) expect(causas.some((c) => c.tipo === t)).toBe(false);
  });
});
