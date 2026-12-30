import { describe, expect, it } from "vitest";
import { ErroModelo, executarAgente, type Evento, type Mensagem } from "@/lib/agent/loop";
import { Pseudonimos } from "@/lib/agent/pseudonyms";
import { FERRAMENTAS } from "@/lib/agent/schemas";
import { executarRoteiro } from "@/lib/agent/scripted";
import { executarFerramenta, type AmbienteAgente, type Plano } from "@/lib/agent/tools";
import { fila, preparar, resumo } from "@/lib/engine";
import { simular } from "@/lib/engine/simulation";
import { gerarDemo } from "@/lib/demo/generate";

const base = gerarDemo(), pre = preparar(base), itens = fila(pre);
function ambiente() {
  const planos = new Map<string, Plano>(), baixados: string[] = [];
  const amb: AmbienteAgente = {
    itens, porId: new Map(itens.map((p) => [p.order_id, p])), pre, resumo: resumo(itens, base.params), simulacao: simular(base, pre.pedidos), autor: "agente",
    plano: (id) => planos.get(id), registrar: (p) => void planos.set(p.order_id, { ...p, etapa: "planejado", historico: [] }),
    registrarLote: () => itens.filter((p) => p.via === "lote").length, baixar: (n) => void baixados.push(n),
  };
  return { amb, planos, baixados };
}
const nomes = new Pseudonimos(pre.pedidos);
const chamada = (name: string, args: object, id = name): Extract<Mensagem, { role: "assistant" }> =>
  ({ role: "assistant", content: null, tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

describe("ferramentas", () => {
  it("toda ferramenta anunciada ao modelo existe", () => {
    const { amb } = ambiente();
    for (const f of FERRAMENTAS.filter((x) => x.function.name !== "investigar_pedido"))
      expect(String(executarFerramenta(f.function.name, {}, amb).erro ?? "")).not.toMatch(/não existe/);
    expect(executarFerramenta("constructor", {}, amb).erro).toMatch(/não existe/);
  });
  it("recusa decisão que viola regra de negócio", () => {
    const { amb, planos } = ambiente(), p = itens.find((x) => x.tipo_excecao === "pagamento_pendente")!;
    const plano = { order_id: p.order_id, justificativa: "Justificativa com tamanho suficiente.", mensagem: `Olá, sobre o pedido ${p.order_id}: estamos verificando.` };
    expect(executarFerramenta("registrar_plano_de_tratamento", { ...plano, decisao: "recomendar_reembolso" }, amb).erro).toMatch(/não é permitida/);
    expect(planos.size).toBe(0);
    expect(executarFerramenta("registrar_plano_de_tratamento", { ...plano, decisao: "investigar_pagamento" }, amb).registrado).toBe(true);
    expect(planos.get(p.order_id)?.decisao).toBe("investigar_pagamento");
  });
  it("recusa mensagem com termo interno ou sem o ID, e não afirma envio", () => {
    const { amb, planos } = ambiente(), p = itens[0];
    const reg = (mensagem: string) => executarFerramenta("registrar_plano_de_tratamento", { order_id: p.order_id, decisao: p.rec.acao, justificativa: "Justificativa com tamanho suficiente.", mensagem }, amb);
    expect(reg(`Seu pedido ${p.order_id} sofreu uma ruptura pós-venda.`).erro).toMatch(/ruptura/i);
    expect(reg("Seu pedido está em análise.").erro).toMatch(/ID do pedido/);
    expect(planos.size).toBe(0);
    expect(reg(`Seu pedido ${p.order_id} está em análise.`).mensagem_enviada).toBe(false);
  });
  it("o CSV da demonstração avisa no nome que os dados são fictícios", () => {
    const { amb, baixados } = ambiente();
    executarFerramenta("exportar_fila_priorizada", {}, amb);
    expect(baixados[0]).toMatch(/ficticios/);
  });
  it("retira a cidade digitada na pergunta", () => {
    expect(nomes.ocultarPergunta(`Pedido ${itens[0].order_id} em Cidade 03, contagem 030`)).toMatch(/^Pedido PED-\d+ em \[cidade\], contagem 030$/);
  });
  it("não expõe cidade", () => {
    const { amb } = ambiente();
    expect(JSON.stringify(executarFerramenta("consultar_detalhes_pedido", { order_id: itens[0].order_id }, amb))).not.toContain(itens[0].cidade);
  });
});

describe("ciclo do agente", () => {
  const p = itens[0];
  it("investiga, corrige uma decisão recusada, registra o plano e responde, sem vazar IDs", async () => {
    const { amb, planos } = ambiente(), eventos: Evento[] = [], enviados: string[] = [];
    const apelido = nomes.ocultar(p.order_id), plano = { order_id: apelido, justificativa: `Exposição alta no pedido ${apelido}, com números.`, mensagem: `Olá, sobre o ${apelido}` };
    const roteiro = [chamada("investigar_pedido", { order_id: apelido }), chamada("registrar_plano_de_tratamento", { ...plano, decisao: "monitorar_prazo" }, "a"),
      chamada("registrar_plano_de_tratamento", { ...plano, decisao: p.rec.acao }, "b"), { role: "assistant" as const, content: `Plano do ${apelido} registrado.` }];
    await executarAgente({ pergunta: `Investigue ${p.order_id}`, historico: [], amb, nomes, aoEvento: (e) => eventos.push(e),
      chamar: async (m) => { enviados.push(JSON.stringify(m)); return roteiro[enviados.length - 1]; } });
    expect(eventos.filter((e) => e.tipo === "ferramenta")).toHaveLength(9);
    expect(planos.get(p.order_id)?.mensagem).toContain(p.order_id);
    expect(eventos.at(-1)).toEqual({ tipo: "resposta", texto: `Plano do ${p.order_id} registrado.` });
    for (const e of enviados) { expect(e).not.toContain(p.order_id); expect(e).not.toContain(p.customer_id); }
  });
  it("aguarda o limite do provedor e retoma", async () => {
    const { amb } = ambiente(), eventos: Evento[] = []; let n = 0;
    await executarAgente({ pergunta: "oi", historico: [], amb, nomes, aoEvento: (e) => eventos.push(e),
      chamar: async () => { if (n++ === 0) throw new ErroModelo("limite", "limite", 0.01); return { role: "assistant", content: "pronto" }; } });
    expect(eventos.map((e) => e.tipo)).toEqual(["aviso", "resposta"]);
  });
  it("espera mais de uma vez, mas desiste quando a espera total passa do limite", async () => {
    const rodar = async (esperas: number[]) => { const ev: Evento[] = []; let n = 0;
      await executarAgente({ pergunta: "oi", historico: [], amb: ambiente().amb, nomes, aoEvento: (e) => ev.push(e),
        chamar: async () => { if (n < esperas.length) throw new ErroModelo("limite", "limite", esperas[n++]); return { role: "assistant", content: "pronto" }; } }); return ev; };
    expect((await rodar([0.01, 0.01])).map((e) => e.tipo)).toEqual(["aviso", "aviso", "resposta"]);
    await expect(rodar([91])).rejects.toBeInstanceOf(ErroModelo);
  });
  it("para quando o modelo entra em repetição e tolera JSON inválido", async () => {
    const { amb } = ambiente(), eventos: Evento[] = [];
    await executarAgente({ pergunta: "x", historico: [], amb, nomes, aoEvento: (e) => eventos.push(e),
      chamar: async () => ({ role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name: "listar_fila", arguments: "{ruim" } }] }) });
    expect(eventos.at(-1)?.tipo).toBe("aviso");
  });
});

describe("roteiro sem modelo", () => {
  const rodar = (q: string) => { const x = ambiente(), ev: Evento[] = []; executarRoteiro(q, x.amb, (e) => ev.push(e)); return { ...x, ev, fim: ev.at(-1) as { tipo: string; texto: string } }; };
  it("registra plano para o pedido citado", () => expect(rodar(`Investigue o ${itens[3].order_id} agora.`).planos.has(itens[3].order_id)).toBe(true));
  it.each([["Quais pedidos apresentam maior risco financeiro?", "listar_fila"], ["Identifique padrões nas falhas de personalização.", "analisar_padroes"],
    ["Quais transportadoras concentram mais exceções?", "comparar_transportadoras"], ["Compare com o FIFO", "resumo_operacao"], ["Exporte a fila de hoje em CSV", "exportar_fila_priorizada"]])(
    "%s", (q, ferramenta) => { const { ev } = rodar(q); expect(ev[0]).toMatchObject({ tipo: "ferramenta", nome: ferramenta }); });
  it("filtra o tipo citado", () => expect(rodar("Identifique padrões nas falhas de personalização.").ev[0]).toMatchObject({ args: { tipo_excecao: "falha_personalizacao" } }));
});
