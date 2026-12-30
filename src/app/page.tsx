"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { useGoops } from "@/lib/ui/store";
import { causasDoPedido } from "@/lib/engine/causes";
import { diaSemana, fmtDia } from "@/lib/engine/calendar";
import { ROTULO_TIPO } from "@/lib/engine/params";
import { riscoAltoMinimo } from "@/lib/engine/priority";
import { TIPOS } from "@/lib/engine/types";
import { brl0, int, pct } from "@/lib/ui/format";
import { Barras, Indicador, LegendaNatureza, Painel, Selo } from "@/components/ui";
import { Colunas, Curva } from "@/components/Graficos";
import { LegendaRegua, Regua } from "@/components/Regua";

export default function VisaoGeral() {
  const { itens, resumo: r, sim, pre, resolvidos, planos } = useGoops();
  const [fifo, , , go] = sim.politicas;
  const ganho = go.coberturaDia1 / fifo.coberturaDia1;
  const g = useMemo(() => {
    const conta = (f: (p: (typeof itens)[number]) => string) => {
      const m = new Map<string, number>();
      for (const p of itens) m.set(f(p), (m.get(f(p)) ?? 0) + 1);
      return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
    };
    const semanas = new Map<number, number>();
    for (const p of itens) { const s = p.data_abertura_excecao - diaSemana(p.data_abertura_excecao); semanas.set(s, (semanas.get(s) ?? 0) + 1); }
    return {
      transp: conta((p) => p.transportadora), marca: conta((p) => p.marca),
      semanas: [...semanas].sort((a, b) => a[0] - b[0]).map(([d, valor]) => ({ rotulo: fmtDia(d, true), valor })),
      tipos: TIPOS.map((t) => {
        const l = itens.filter((p) => p.tipo_excecao === t);
        return { nome: ROTULO_TIPO[t], valor: l.length, destaque: l.filter((p) => (t !== "atraso_entrega" || p.atrasoReal > 0) && causasDoPedido(p, pre.causas).length).length };
      }).filter((t) => t.valor).sort((a, b) => b.valor - a.valor).map((t) => ({ ...t, titulo: `${t.nome}: ${t.destaque} em padrão recorrente, ${t.valor - t.destaque} espalhados` })),
    };
  }, [itens, pre]);

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-linha bg-white p-5 lg:p-7">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-xl">
            <h1 className="text-[15px] text-cinza">As {int(r.hoje)} tratativas de hoje podem proteger</h1>
            <p className="mt-1 text-5xl font-semibold tracking-tight">{brl0(go.coberturaDia1)}</p>
            <p className="mt-2">São {ganho.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} vezes os {brl0(fifo.coberturaDia1)} que a ordem de chegada alcança com o mesmo esforço, de uma exposição total de {brl0(r.exposicao)}.</p>
            <p className="mt-2"><Selo n="simulado" /> <span className="text-[12px] text-cinza">Risco coberto no dia 1 se cada tratativa resolver o caso. Não é dinheiro recuperado.</span></p>
          </div>
          <Link href="/fila" className="inline-flex min-h-10 items-center gap-2 rounded-md bg-azul px-4 font-medium text-white hover:bg-navy-3">Ver a fila de hoje<ArrowRight size={16} aria-hidden /></Link>
        </div>
        <div className="mt-6 grid gap-5 xl:grid-cols-2"><Regua politica={fifo} /><Regua politica={go} destaque /></div>
        <div className="mt-3 flex flex-wrap justify-between gap-2"><LegendaRegua comDesperdicio={fifo.desperdicioDia1 > 0} /><span className="text-[12px] text-cinza">Cada célula é uma tratativa de {pre.base.params.minutosPorTratativa} minutos</span></div>
      </section>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-linha bg-linha xl:grid-cols-4">
        <Indicador rotulo="Exceções" n="observado" valor={int(r.unicos)} detalhe={`${int(pre.base.pedidos.length)} linhas, ${int(pre.base.pedidos.length - r.unicos)} repetidas`} />
        <Indicador rotulo="Pendentes" n="observado" valor={int(r.unicos - resolvidos)} detalhe={`${int(planos.size)} com plano registrado aqui`} />
        <Indicador rotulo="Críticos" n="risco" tom="critico" valor={int(r.criticos)} detalhe={`Risco de ${pct(riscoAltoMinimo(pre.base.params))} ou mais e exposição de ao menos 2× a média`} />
        <Indicador rotulo="Resolvidos" n="observado" tom={resolvidos ? "ok" : undefined} valor={int(resolvidos)} detalhe="A base não traz casos resolvidos; conta os concluídos aqui" />
        <Indicador rotulo="Valor dos pedidos afetados" n="observado" valor={brl0(r.valorTotal)} detalhe={`${brl0(r.valorHumana)} exigem uma pessoa`} />
        <Indicador rotulo="Exposição financeira" n="risco" valor={brl0(r.exposicao)} detalhe={`${brl0(r.perdaCancelamento)} por cancelamento, ${brl0(r.perdaRecompra)} por recompra`} />
        <Indicador rotulo="Custo de reenvios" n="estimado" valor={brl0(r.custoReenvio)} detalhe={`${int(r.nReenvio)} pedidos com reenvio ou nova produção`} />
        <Indicador rotulo="Capacidade de hoje" n="observado" valor={`${int(r.hoje)} de ${int(r.humana)}`} detalhe={`${r.diasParaZerar} dias úteis para zerar a fila, sem novas entradas`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Painel titulo="Exceções por categoria" sub="Quanto de cada tipo está concentrado em um padrão recorrente" acao={
          <ul className="flex gap-4 text-[12px] text-cinza"><li className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-navy" />Em padrão recorrente</li><li className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-[#8dbcf2]" />Demais</li></ul>}>
          <Barras itens={g.tipos} formato={int} />
        </Painel>
        <Painel titulo="Principais causas de problemas" sub="Casos acima do que se esperaria no grupo" acao={<Link href="/inteligencia" className="text-[13px] font-medium text-azul hover:underline">Ver análise</Link>}>
          <ol className="divide-y divide-linha/70">
            {pre.causas.slice(0, 6).map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-4 py-2.5 first:pt-0">
                <div><p className="font-medium">{c.titulo}</p><p className="text-[13px] text-cinza">{pct(c.taxa)} das exceções do grupo, contra {pct(c.taxaFora)} fora dele</p></div>
                <span className="num shrink-0 text-right"><strong className="font-semibold">+{int(c.excesso)}</strong><span className="block text-[12px] text-cinza">de {int(c.casos)}</span></span>
              </li>
            ))}
            {!pre.causas.length && <li className="text-cinza">Nenhuma concentração anormal nesta base.</li>}
          </ol>
        </Painel>
        <Painel titulo="Evolução das exceções" sub="Por semana de abertura. A base só traz casos em aberto: semanas antigas podem parecer menores porque parte já foi resolvida."><Colunas dados={g.semanas} nome="Exceções abertas" /></Painel>
        <Painel titulo="Velocidade de proteção" sub="Parcela da exposição coberta a cada dia de trabalho" acao={<Selo n="simulado" />}><Curva politicas={sim.politicas} total={sim.total} ids={["fifo", "inteligente"]} /></Painel>
        <Painel titulo="Exceções por transportadora"><Barras itens={g.transp} formato={int} /></Painel>
        <Painel titulo="Exceções por marca"><Barras itens={g.marca} formato={int} /></Painel>
      </div>
      <LegendaNatureza />
    </div>
  );
}
