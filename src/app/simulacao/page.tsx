"use client";
import { useMemo } from "react";
import { useGoops } from "@/lib/ui/store";
import { PESOS_PADRAO } from "@/lib/engine/params";
import { sensibilidadeAjustes } from "@/lib/engine/simulation";
import type { Pesos } from "@/lib/engine/types";
import { brl, brl0, int, pct } from "@/lib/ui/format";
import { Botao, Cabecalho, LegendaNatureza, Painel, Selo, Tabela, type Natureza } from "@/components/ui";
import { Curva } from "@/components/Graficos";

const PESOS: [keyof Pesos, string, string, number, number, number][] = [
  ["cancelamento", "Risco de cancelamento", "Probabilidade pelo atraso × valor em jogo", 0, 3, 0.25], ["agravamento", "Custo de esperar", "Risco que surge até o horizonte", 0, 3, 0.25],
  ["recompra", "Recompra do cliente", "Valor futuro perdido com a experiência ruim", 0, 3, 0.25], ["severidade", "Cliente sem produto utilizável", "Acréscimo para extravio, avaria, vazamento, falha e ruptura", 0, 0.5, 0.05],
  ["bloqueio", "Depende de terceiros", "Desconto quando aguarda cliente ou transportadora", 0, 0.5, 0.05], ["horizonte", "Horizonte de espera", "Dias úteis à frente", 1, 15, 1],
];

export default function Simulacao() {
  const { sim, resumo: r, pesos, setPesos, pre } = useGoops();
  const P = pre.base.params;
  const [fifo, limpo, , go] = sim.politicas;
  const extra = go.coberturaDia1 - fifo.coberturaDia1, evitado = fifo.agravamento - go.agravamento;
  const mantidos = useMemo(() => sensibilidadeAjustes(pre.pedidos, pre.base.dataReferencia, pesos, P), [pre, pesos]);
  const alterado = PESOS.some(([k]) => pesos[k] !== PESOS_PADRAO[k]);
  const financeiro: [string, string, number, Natureza][] = [
    ["Valor dos pedidos afetados", `${int(r.unicos)} pedidos únicos`, r.valorTotal, "observado"],
    ["Reenvios e novas produções recomendados", `${int(r.nReenvio)} pedidos, ${pct(P.cmv)} do valor + frete`, r.custoReenvio, "estimado"],
    ["Reembolsos recomendados", `${int(r.nReembolso)} pedidos em que reenviar sai mais caro`, r.custoReembolso, "estimado"],
    ["Se tudo fosse reembolsado", "valor pago na fila humana, exceto pagamento pendente", r.custoSeTudoReembolsado, "estimado"],
    ["Atendimento", `um contato de ${brl(P.custoContato)} por pedido da fila humana (${int(r.horas)} horas de equipe)`, r.custoAtendimento, "estimado"],
    ["Risco de cancelamento hoje", "probabilidade pelo atraso × valor em jogo", r.perdaCancelamento, "risco"],
    ["Risco de perda de recompra", "chance de recompra perdida × ticket × margem", r.perdaRecompra, "risco"],
    ["Agravamento em 5 dias úteis", "se ninguém tratar a fila", r.agravamento, "risco"],
  ];
  return (
    <div className="space-y-5">
      <Cabecalho titulo="Simulação e método">Mesma base, mesma capacidade de {P.capacidadeDiaria} tratativas e mesma medida de risco para todas as ordens de atendimento.</Cabecalho>
      <Painel titulo="Priorização contra ordem de chegada" acao={<Selo n="simulado" />}>
        <Tabela legenda="Comparação de políticas" cab={["Ordem de atendimento", "Coberto no dia 1", "Da exposição", "Risco criado pela espera", "Sem efeito no dia 1", "Dias para zerar"]}
          linhas={sim.politicas.map((p) => [<span key="n"><strong className="font-semibold">{p.nome}</strong><span className="block text-[12px] text-cinza">{p.descricao}</span></span>, brl0(p.coberturaDia1), pct(p.coberturaDia1 / sim.total), brl0(p.agravamento), int(p.desperdicioDia1), int(p.dias)])} />
        <p className="mt-4 max-w-[85ch]">A fila priorizada cobre {brl0(extra)} a mais no primeiro dia e, até zerar a fila, evita {brl0(evitado)} de risco adicional de cancelamento frente ao FIFO atual. Limpar a fila, sozinho, responde por {brl0(fifo.agravamento - limpo.agravamento)} dessa diferença; a ordem de atendimento responde pelo restante.</p>
      </Painel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Painel titulo="Cobertura ao longo dos dias" sub="Todas terminam em 100%: o ganho está em chegar antes"><Curva politicas={sim.politicas} total={sim.total} ids={["fifo", "fifo_limpo", "valor", "inteligente"]} /></Painel>
        <Painel titulo="Quanto disso vira economia?" sub="A base não traz resultado de tratativas, então a efetividade é um cenário, não um dado." acao={<Selo n="simulado" />}>
          <Tabela legenda="Economia potencial por cenário" cab={["Se a tratativa evita…", "FIFO, dia 1", "GoOps, dia 1", "Diferença"]} linhas={[0.25, 0.5, 0.75, 1].map((e) => [`${pct(e)} da perda esperada`, brl0(fifo.coberturaDia1 * e), brl0(go.coberturaDia1 * e), brl0(extra * e)])} />
          <p className="mt-4 text-[13px] text-cinza">São economias potenciais. Meça a efetividade real por alguns ciclos, comparando os clientes tratados com os não tratados, antes de usar esses valores em orçamento.</p>
        </Painel>
      </div>
      <Painel titulo="Resumo financeiro" acao={<LegendaNatureza />}>
        <ul className="grid gap-x-10 md:grid-cols-2">{financeiro.map(([k, d, v, n]) => <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-linha/70 py-2.5"><span><span className="font-medium">{k}</span> <Selo n={n} /><span className="block text-[13px] text-cinza">{d}</span></span><span className="num font-semibold">{brl0(v)}</span></li>)}</ul>
        <p className="mt-3 text-[13px] text-cinza">Não some as linhas: reenvio, reembolso e risco são desfechos alternativos do mesmo pedido.</p>
      </Painel>
      <Painel titulo="Pesos da priorização" sub="O peso 1 usa os parâmetros de negócio como informados. Mudar um peso recalcula a fila, os indicadores e a simulação." acao={alterado && <Botao onClick={() => setPesos(PESOS_PADRAO)}>Restaurar padrão</Botao>}>
        <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">{PESOS.map(([k, nome, d, min, max, passo]) => (
          <label key={k} className="block"><span className="flex justify-between"><span className="font-medium">{nome}</span><output className="num font-semibold">{k === "horizonte" ? `${pesos[k]} d.u.` : max < 1 ? pct(pesos[k]) : `× ${pesos[k].toLocaleString("pt-BR")}`}</output></span><span className="text-[13px] text-cinza">{d}</span>
            <input type="range" min={min} max={max} step={passo} value={pesos[k]} onChange={(e) => setPesos({ ...pesos, [k]: +e.target.value })} className="mt-1 w-full accent-azul" /></label>
        ))}</div>
        <p className="mt-4 text-[13px] text-cinza">Os dois ajustes percentuais são política, não dado. Sem eles, {int(mantidos)} dos {int(r.hoje)} pedidos de hoje continuariam na lista.</p>
      </Painel>
      <Painel titulo="Como o cálculo funciona">
        <div className="max-w-[80ch] space-y-4">
          <p><strong className="font-semibold">Prioridade em R$ por tratativa.</strong> Como toda tratativa leva o mesmo tempo, atender primeiro quem tem mais reais em jogo protege o máximo com a capacidade do dia.</p>
          <pre className="overflow-x-auto rounded-md bg-fundo p-4 text-[13px] leading-relaxed">{`prioridade = (cancelamento + agravamento + recompra) × ajuste

cancelamento = P(cancelar | dias úteis de atraso) × valor em jogo
agravamento  = [P(daqui a ${pesos.horizonte} dias úteis) − P(hoje)] × valor em jogo
recompra     = P(recompra) × ${pct(P.perdaRecompraMalResolvida)} × ticket médio × (1 − CMV) ÷ exceções do cliente
ajuste       = 1 + ${pct(pesos.severidade)} se o cliente está sem produto − ${pct(pesos.bloqueio)} se depende de terceiros`}</pre>
          <p><strong className="font-semibold">Score.</strong> É a posição percentual na fila humana: 90 significa à frente de cerca de 90% dela.</p>
          <p><strong className="font-semibold">Premissas.</strong></p>
          <ul className="list-disc space-y-1 pl-5">
            <li>O valor em jogo é o valor pago. Em pagamento pendente é só a margem, pois não há o que devolver. Em atraso já entregue é zero.</li>
            <li>Uma recompra equivale a um ticket médio do cliente, líquido do CMV. É conservador: ignora compras seguintes.</li>
            <li>O prazo é refeito em dias úteis, com feriados. Para item entregue, o atraso para na data da entrega.</li>
            <li>A simulação não inclui exceções novas, porque a base não permite medir o ritmo de entrada.</li>
            <li>O custo de reenvio usa o CMV do pedido inteiro, inclusive em item faltante: é um teto.</li>
          </ul>
        </div>
      </Painel>
    </div>
  );
}
