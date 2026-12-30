"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useGoops } from "@/lib/ui/store";
import { resumoTransportadoras } from "@/lib/agent/tools";
import { fmtDia } from "@/lib/engine/calendar";
import { ROTULO_TIPO } from "@/lib/engine/params";
import { auditar } from "@/lib/engine/quality";
import type { PedidoPriorizado } from "@/lib/engine/types";
import { brl0, int, pct } from "@/lib/ui/format";
import { linkPedido } from "@/lib/ui/links";
import { Cabecalho, Painel, Selo, Tabela } from "@/components/ui";

/** Matriz de participação de um tipo entre as exceções de cada cruzamento, em uma única cor. */
function Matriz({ itens, linha, coluna, tipo, nome }: { itens: PedidoPriorizado[]; linha(p: PedidoPriorizado): string | null; coluna(p: PedidoPriorizado): string; tipo: string; nome: string }) {
  const uso = itens.filter((p) => linha(p) !== null);
  const ls = [...new Set(uso.map((p) => linha(p)!))].sort(), ordem = ["manhã", "tarde", "noite"];
  const cs = [...new Set(uso.map(coluna))].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b));
  if (!ls.length) return <p className="text-cinza">Sem pedidos desse tipo na base.</p>;
  return (
    <table className="w-full table-fixed border-separate border-spacing-[2px] text-[13px]"><caption className="sr-only">{nome}</caption>
      <thead><tr><th className="w-[26%]"><span className="sr-only">Grupo</span></th>{cs.map((c) => <th key={c} scope="col" className="pb-1 text-[12px] font-medium text-cinza">{c}</th>)}</tr></thead>
      <tbody>{ls.map((l) => <tr key={l}><th scope="row" className="pr-2 text-left font-medium">{l}</th>{cs.map((c) => {
        const g = uso.filter((p) => linha(p) === l && coluna(p) === c), k = g.filter((p) => p.tipo_excecao === tipo).length, t = g.length ? k / g.length : 0;
        return <td key={c} title={`${k} de ${g.length} exceções`} className="num rounded p-2 text-center" style={{ background: `color-mix(in oklab, #257de0 ${Math.min(100, Math.round(t * 130))}%, #eef3fa)`, color: t > 0.62 ? "#fff" : undefined }}><strong className="font-semibold">{pct(t)}</strong><span className="block text-[11px]">{k} de {g.length}</span></td>;
      })}</tr>)}</tbody></table>
  );
}

export default function Inteligencia() {
  const { itens, pre } = useGoops();
  const transp = useMemo(() => resumoTransportadoras(itens), [itens]);
  const achados = useMemo(() => auditar(pre), [pre]);
  const clientes = useMemo(() => {
    const m = new Map<string, PedidoPriorizado[]>();
    for (const p of itens) m.set(p.customer_id, [...(m.get(p.customer_id) ?? []), p]);
    return [...m].map(([id, l]) => ({ id, l, expo: l.reduce((s, p) => s + p.fin.exposicao, 0) }));
  }, [itens]);
  const rec = clientes.filter((c) => c.l.length > 1), topo = [...clientes].sort((a, b) => b.l.length - a.l.length || b.expo - a.expo).slice(0, 8);
  const dir = pre.causas.reduce((s, c) => s + c.custoDireto, 0);
  return (
    <div className="space-y-5">
      <Cabecalho titulo="Inteligência operacional">O que se repete, onde se concentra e o que precisa mudar no processo, em vez de ser tratado pedido a pedido.</Cabecalho>

      <Painel titulo="Causas recorrentes e mudanças recomendadas" sub="Grupos em que um tipo de exceção aparece muito mais do que no restante da base. Ordenados por casos acima do esperado." acao={<span className="text-[13px] text-cinza">{brl0(dir)} em custo direto <Selo n="estimado" /></span>}>
        <ol className="divide-y divide-linha">
          {pre.causas.map((c) => (
            <li key={c.id} className="grid gap-x-8 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_240px]">
              <div>
                <h3 className="font-semibold">{c.titulo}</h3><p className="mt-1">{c.acao}</p>
                {c.inicio && <p className="mt-1 text-[13px] text-alerta">Piorou a partir de {fmtDia(c.inicio.dia)}: de {pct(c.inicio.antes)} para {pct(c.inicio.depois)} das exceções do grupo.</p>}
              </div>
              <div className="text-[13px]">
                <div className="flex justify-between gap-2"><span className="text-cinza">No grupo</span><span className="num font-medium">{pct(c.taxa)} ({int(c.casos)} de {int(c.total)})</span></div>
                <div className="mt-1 h-2 rounded bg-fundo" aria-hidden><i className="block h-full rounded bg-navy" style={{ width: pct(c.taxa).replace(/\s/g, "") }} /></div>
                <div className="mt-1.5 flex justify-between gap-2"><span className="text-cinza">Fora dele</span><span className="num">{pct(c.taxaFora, 1)}</span></div>
                <div className="mt-1 h-2 rounded bg-fundo" aria-hidden><i className="block h-full rounded bg-[#8dbcf2]" style={{ width: pct(c.taxaFora, 1).replace(/\s/g, "").replace(",", ".") }} /></div>
                <div className="mt-1.5 flex justify-between gap-2"><span className="text-cinza">Custo direto estimado</span><span className="num">{brl0(c.custoDireto)}</span></div>
              </div>
            </li>
          ))}
          {!pre.causas.length && <li className="text-cinza">Nenhuma concentração anormal nesta base.</li>}
        </ol>
      </Painel>

      <Painel titulo="Mudar o processo ou tratar caso a caso?" sub="Tipos com a maior parte dos casos em um padrão pedem correção na origem. Os demais dependem de uma boa fila.">
        <Tabela legenda="Concentração por tipo" cab={["Tipo de exceção", "Total", "Em padrão", "Falso atraso", "Espalhados", "Caminho"]} linhas={pre.estrutural.filter((e) => e.total).map((e) => {
          const s = (e.emCausa + e.falsos) / e.total;
          return [ROTULO_TIPO[e.tipo], int(e.total), int(e.emCausa), e.falsos ? int(e.falsos) : "—", int(e.espalhados), <strong key="c" className="font-semibold">{s >= 0.6 ? "Mudar o processo" : s >= 0.3 ? "Os dois" : "Caso a caso"}</strong>];
        })} />
      </Painel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Painel titulo="Falhas de personalização" sub="Participação entre as exceções de cada impressora e turno"><Matriz nome="Falhas de personalização por impressora e turno" itens={itens} linha={(p) => p.maquina} coluna={(p) => p.turno} tipo="falha_personalizacao" /></Painel>
        <Painel titulo="Itens faltantes" sub="Participação entre as exceções de cada centro e turno"><Matriz nome="Itens faltantes por centro, brinde e turno" itens={itens} linha={(p) => `${p.cd} ${p.brinde_no_pedido ? "com brinde" : "sem brinde"}`} coluna={(p) => p.turno} tipo="item_faltante" /></Painel>
      </div>

      <Painel titulo="Transportadoras">
        <Tabela legenda="Exceções por transportadora" cab={["Transportadora", "Exceções", "Atrasos reais", "Rastreio parado", "Avarias", "Extravios", "Devoluções", "Exposição"]}
          linhas={transp.map((t) => [t.nome, int(t.excecoes), int(t.atrasosReais), int(t.rastreioParado), int(t.avarias), int(t.extravios), int(t.devolucoes), brl0(t.exposicao)])} />
        <p className="mt-3 text-[13px] text-cinza">Volume maior de exceções não significa pior desempenho: a base não informa quantos pedidos cada uma transportou.</p>
      </Painel>
      <Painel titulo="Clientes mais impactados" sub={`${int(rec.length)} de ${int(clientes.length)} clientes têm mais de uma exceção aberta.`}>
        <Tabela legenda="Clientes com mais exceções" cab={["Cliente", "Exceções", "Receita acumulada", "Contatos em 12 meses", "Exposição"]} linhas={topo.map((c) => [
          <span key="i"><span className="num font-medium">{c.id}</span><span className="block text-[12px]">{c.l.map((p, i) => <span key={p.order_id}>{i > 0 && ", "}<Link href={linkPedido(p.order_id)} className="text-azul hover:underline">{p.order_id}</Link></span>)}</span></span>,
          int(c.l.length), brl0(c.l[0].cliente.receita_acumulada), int(c.l[0].cliente.n_contatos_atendimento), brl0(c.expo)])} />
      </Painel>
      <Painel titulo="Qualidade dos dados" sub="O que foi encontrado na base e como o sistema tratou">
        <ul className="divide-y divide-linha">{achados.map((a) => <li key={a.titulo} className="grid gap-x-8 gap-y-1 py-3 first:pt-0 last:pb-0 md:grid-cols-2"><div><h3 className="font-semibold">{a.gravidade === "alta" && <i aria-hidden className="mr-2 inline-block size-2 rounded-full bg-laranja" />}{a.titulo}</h3><p className="text-cinza">{a.detalhe}</p></div><p className="md:pt-5">{a.tratamento}</p></li>)}</ul>
      </Painel>
    </div>
  );
}
