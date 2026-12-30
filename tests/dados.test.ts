import { describe, expect, it } from "vitest";
import { parseDia } from "@/lib/engine/calendar";
import { gerarCsv, lerCsv } from "@/lib/engine/csv";
import { montarBase } from "@/lib/engine/dataset";

const P = "order_id,customer_id,marca,data_pedido,valor,sku,descricao_produto,qtd_itens,brinde_no_pedido,tipo_excecao,status,transportadora,uf,cidade,data_prometida,data_entrega,maquina,turno,cd,lote_produto,data_abertura_excecao";
const ok = "P1,C1,M,2026-08-03,100.5,S1,Produto,1,True,extravio,aberta,T1,SP,X,2026-08-07,,,noite,Centro 1,L1,2026-08-10";
const C = "customer_id,n_pedidos,receita_acumulada,data_primeiro_pedido,n_contatos_atendimento\nC1,1,100,2025-01-01,0";
const T = "transportadora,uf_atendida,sla_contratado_dias_uteis,custo_medio_frete\nT1,SP,2,20.5";
/** Valores inventados, no formato de texto que o leitor reconhece. */
const M = `Data de referência: 15/09/2026.
- 80 tratativas por dia. Cada uma leva 9 minutos.
| Mercadoria (CMV) | 31% |
| Um contato | R$ 4,50 |
| 1 a 3 | 6% |
| 4 a 9 | 17,5% |
| Mais de 9 | 45% |
- Receita acima de R$ 2.300,50: 65% voltam.
- Os demais: 25%.
- Exceção mal resolvida deixa a recompra reduzida em 30%.
- 2 dias úteis de separação.
- Feriados: 01/05/2026 e 04/06/2026.`;
const m = (linha: string, cab = P, parametros = M) => montarBase({ pedidos: `${cab}\n${linha}`, clientes: C, transportadoras: T, parametros }, "arquivo", "t");

describe("leitura e validação", () => {
  it("lê aspas, vírgulas, BOM e CRLF", () => {
    expect(lerCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n')).toEqual([{ a: 'x, "y"', b: "2" }]);
  });
  it("aceita linha válida e lê a data de referência", () => {
    const b = m(ok);
    expect(b.pedidos[0]).toMatchObject({ valor: 100.5, brinde_no_pedido: true, data_entrega: null, maquina: null });
    expect(b.dataReferencia - b.pedidos[0].data_pedido).toBe(43);
  });
  it.each([
    [ok.replace("extravio", "sumiu"), /tipo desconhecido/], [ok.replace("100.5", "abc"), /número inválido/],
    [ok.replace("2026-08-03", "2026-13-03"), /data inválida/], [ok.replace("C1", "C9"), /cliente sem cadastro/],
    [ok.replace(",SP,", ",RJ,"), /sem SLA/],
  ])("recusa linha inválida", (linha, msg) => expect(() => m(linha)).toThrow(msg));
  it("recusa coluna ausente", () => expect(() => m(ok, P.replace(",uf,", ",estado,"))).toThrow(/colunas ausentes \(uf\)/));
  it("lê os parâmetros do arquivo", () => {
    expect(m(ok).params).toEqual({
      capacidadeDiaria: 80, minutosPorTratativa: 9, cmv: 0.31, custoContato: 4.5, limiteAltoValor: 2300.5, recompraAltoValor: 0.65, recompraDemais: 0.25,
      perdaRecompraMalResolvida: 0.3, diasSeparacao: 2, feriados: [parseDia("2026-05-01"), parseDia("2026-06-04")], faixasCancelamento: [[10, 0.45], [4, 0.175], [1, 0.06]],
    });
  });
  it("recusa parâmetros incompletos em vez de inventar um valor", () => {
    expect(() => m(ok, P, M.replace("(CMV)", ""))).toThrow(/não encontrei CMV/);
    expect(() => m(ok, P, "")).toThrow(/data de referência/);
  });
  it("neutraliza fórmula na exportação", () => expect(gerarCsv([{ a: "=1+1", b: -5 }])).toContain("'=1+1,-5"));
});
