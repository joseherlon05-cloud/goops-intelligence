"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Bot, Download, Search } from "lucide-react";
import { baixarArquivo, useGoops } from "@/lib/ui/store";
import { useAgente } from "@/lib/ui/agente";
import { csvFila, nomeCsv } from "@/lib/agent/tools";
import { cabeHoje } from "@/lib/engine/priority";
import { ROTULO_ACAO, ROTULO_STATUS, ROTULO_TIPO } from "@/lib/engine/params";
import type { PedidoPriorizado } from "@/lib/engine/types";
import { brl, brl0, int, pct } from "@/lib/ui/format";
import { linkPedido } from "@/lib/ui/links";
import { Botao, Cabecalho, ROTULO_URG, SeloOk, SeloUrgencia } from "@/components/ui";

const COLS: [string, string, (p: PedidoPriorizado) => number | string, string?][] = [
  ["posicao", "Prioridade", (p) => p.posicao], ["order_id", "Pedido", (p) => p.order_id], ["marca", "Marca", (p) => p.marca, "hidden xl:table-cell"],
  ["tipo", "Exceção", (p) => ROTULO_TIPO[p.tipo_excecao]], ["valor", "Valor", (p) => p.valor], ["atraso", "Atraso", (p) => p.atrasoReal],
  ["risco", "Risco", (p) => p.fin.probCancelamento], ["expo", "Exposição", (p) => p.fin.exposicao], ["status", "Status", (p) => ROTULO_STATUS[p.status], "hidden lg:table-cell"], ["acao", "Ação recomendada", (p) => ROTULO_ACAO[p.rec.acao]],
];
const NUMERICAS = new Set(["valor", "atraso", "risco", "expo"]);
const POR_PAGINA = 25;
const ETAPA = { planejado: "Planejado", em_execucao: "Em execução", resolvido: "Resolvido" };
const VISTAS = [["hoje", "Tratar hoje"], ["humana", "Fila completa"], ["lote", "Comunicação em lote"], ["plano", "Com plano"]] as const;

export default function Fila() {
  const { itens, planos, resumo, registrarLote, pre } = useGoops();
  const P = pre.base.params;
  const { tratarFila, ocupado } = useAgente();
  const router = useRouter();
  const [vista, setVista] = useState<(typeof VISTAS)[number][0]>("hoje");
  const [busca, setBusca] = useState(""), [f, setF] = useState({ tipo: "", marca: "", transportadora: "", status: "", urgencia: "" });
  const [ordem, setOrdem] = useState({ col: "posicao", desc: false }), [pag, setPag] = useState(0), [n, setN] = useState(3), [aviso, setAviso] = useState("");
  const q = useDeferredValue(busca.trim().toLowerCase());

  const naVista = (p: PedidoPriorizado, v: string) => v === "hoje" ? cabeHoje(p) : v === "plano" ? planos.has(p.order_id) : p.via === v;
  const lista = useMemo(() => {
    const l = itens.filter((p) => naVista(p, vista) && (!f.tipo || p.tipo_excecao === f.tipo) && (!f.marca || p.marca === f.marca) && (!f.transportadora || p.transportadora === f.transportadora)
      && (!f.status || p.status === f.status) && (!f.urgencia || p.urgencia === f.urgencia)
      && (!q || [p.order_id, p.customer_id, p.sku, p.descricao_produto, p.uf, p.lote_produto, p.maquina ?? ""].some((x) => x.toLowerCase().includes(q))));
    const val = COLS.find((c) => c[0] === ordem.col)![2];
    return l.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === "number" ? x - (y as number) : x.localeCompare(y as string, "pt-BR")) * (ordem.desc ? -1 : 1) || a.posicao - b.posicao; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, planos, vista, f, q, ordem]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA)), atual = Math.min(pag, paginas - 1), visiveis = lista.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA);
  const op = (k: "marca" | "transportadora") => [...new Set(itens.map((p) => p[k]))].sort().map((v) => [v, v]);
  const filtros: [keyof typeof f, string, string[][]][] = [
    ["tipo", "Exceção", Object.entries(ROTULO_TIPO)], ["marca", "Marca", op("marca")], ["transportadora", "Transportadora", op("transportadora")],
    ["status", "Status", Object.entries(ROTULO_STATUS)], ["urgencia", "Urgência", Object.entries(ROTULO_URG)],
  ];
  const filtrando = !!q || Object.values(f).some(Boolean);

  return (
    <>
      <Cabecalho titulo="Fila inteligente" acao={
        <div className="flex flex-wrap items-center gap-2">
          <Botao onClick={() => baixarArquivo(nomeCsv(pre.base), csvFila(lista, (id) => planos.get(id)))} disabled={!lista.length}><Download size={15} aria-hidden />Exportar CSV</Botao>
          <div className="flex">
            <select aria-label="Quantos pedidos o agente deve tratar" value={n} onChange={(e) => setN(+e.target.value)} className="min-h-9 rounded-l-md border border-r-0 border-linha bg-white px-2 text-[13px]">{[1, 3, 5, 10].map((x) => <option key={x} value={x}>Próximos {x}</option>)}</select>
            <Botao tipo="primario" className="rounded-l-none" disabled={ocupado} onClick={() => { tratarFila(n); router.push("/agente"); }}><Bot size={15} aria-hidden />Tratar com o agente</Botao>
          </div>
        </div>}>
        Ordenada pelos reais que cada tratativa de {P.minutosPorTratativa} minutos protege: a exposição de hoje mais o risco que surge se esperar. As primeiras {P.capacidadeDiaria} cabem no dia.
      </Cabecalho>

      <div role="tablist" aria-label="Recorte da fila" className="mb-3 flex gap-1 overflow-x-auto border-b border-linha">
        {VISTAS.map(([v, nome]) => <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => { setVista(v); setPag(0); }}
          className={`-mb-px border-b-2 px-3 py-2 text-[13px] whitespace-nowrap ${vista === v ? "border-azul font-semibold text-azul" : "border-transparent text-cinza hover:text-tinta"}`}>{nome} <span className="num font-normal">{int(itens.filter((p) => naVista(p, v)).length)}</span></button>)}
      </div>

      {vista === "lote" && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-azul-claro p-4">
          <p className="max-w-[75ch]">Estes {int(resumo.lote)} atrasos já foram entregues ou ainda estão no prazo em dias úteis. Uma mensagem automática resolve, sem gastar {int((resumo.lote * P.minutosPorTratativa) / 60)} horas da equipe.</p>
          <Botao tipo="primario" onClick={() => { const k = registrarLote(); setAviso(k ? `${int(k)} comunicações registradas como simulação.` : "Todos já têm plano registrado."); }}>Registrar comunicação em lote</Botao>
          {aviso && <p role="status" className="w-full text-[13px] font-medium text-ok">{aviso}</p>}
        </div>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[minmax(200px,1.4fr)_repeat(5,minmax(0,1fr))_auto]">
        <label className="relative col-span-2 sm:col-span-3 lg:col-span-1"><span className="sr-only">Buscar</span><Search size={15} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-cinza" aria-hidden />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setPag(0); }} placeholder="Pedido, cliente, SKU, lote, UF" className="min-h-9 w-full rounded-md border border-linha bg-white pr-2 pl-8 text-[13px]" /></label>
        {filtros.map(([k, nome, ops]) => (
          <select key={k} aria-label={nome} value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setPag(0); }} className={`min-h-9 min-w-0 rounded-md border bg-white px-2 text-[13px] ${f[k] ? "border-serie font-medium" : "border-linha text-cinza"}`}>
            <option value="">{nome}: todas</option>{ops.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        ))}
        {filtrando && <Botao tipo="texto" onClick={() => { setBusca(""); setF({ tipo: "", marca: "", transportadora: "", status: "", urgencia: "" }); }}>Limpar</Botao>}
      </div>
      <p className="mb-2 text-[13px] text-cinza" role="status">{int(lista.length)} pedidos, {brl0(lista.reduce((s, p) => s + p.fin.exposicao, 0))} de exposição estimada</p>

      {!lista.length ? <p className="rounded-lg border border-linha bg-white p-10 text-center text-cinza">{filtrando ? "Nenhum pedido com esses filtros." : vista === "plano" ? "Nenhum plano registrado ainda. Abra um pedido ou peça ao agente." : "Nada nesta vista."}</p> : (
        <div className="overflow-hidden rounded-lg border border-linha bg-white">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-[13px]">
              <thead className="border-b border-linha bg-fundo/60 text-left text-[12px] text-cinza"><tr>
                {COLS.map(([k, nome, , cls = ""]) => (
                  <th key={k} scope="col" aria-sort={ordem.col === k ? (ordem.desc ? "descending" : "ascending") : "none"} className={`px-3 py-2 font-medium whitespace-nowrap ${NUMERICAS.has(k) ? "text-right" : ""} ${cls}`}>
                    <button type="button" className="inline-flex items-center gap-1 hover:text-tinta" onClick={() => setOrdem({ col: k, desc: ordem.col === k ? !ordem.desc : NUMERICAS.has(k) })}>{nome}{ordem.col === k && (ordem.desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}</button>
                  </th>))}
              </tr></thead>
              <tbody>{visiveis.map((p) => {
                const pl = planos.get(p.order_id);
                return (
                  <tr key={p.order_id} onClick={() => router.push(linkPedido(p.order_id))} className="cursor-pointer border-b border-linha/70 last:border-0 hover:bg-azul-claro/50">
                    <td className={`border-l-4 px-3 py-2 ${p.urgencia === "critica" ? "border-critico" : "border-transparent"}`} title={p.motivosPosicao.join("; ")}>
                      <span className="flex items-center gap-2"><span className="num w-8 font-semibold">{p.via === "lote" ? "—" : p.posicao}</span><SeloUrgencia u={p.urgencia} /></span></td>
                    <td className="px-3 py-2"><Link href={linkPedido(p.order_id)} onClick={(e) => e.stopPropagation()} className="num font-medium text-azul hover:underline">{p.order_id}</Link><span className="num block text-[12px] text-cinza">{p.customer_id}</span></td>
                    <td className="hidden px-3 py-2 xl:table-cell">{p.marca}</td>
                    <td className="px-3 py-2">{ROTULO_TIPO[p.tipo_excecao]}<span className="block text-[12px] text-cinza">{p.transportadora}, {p.uf}</span></td>
                    <td className="num px-3 py-2 text-right whitespace-nowrap">{brl(p.valor)}</td>
                    <td className="num px-3 py-2 text-right whitespace-nowrap">{p.atrasoReal ? `${p.atrasoReal} d.u.` : "—"}</td>
                    <td className="num px-3 py-2 text-right">{pct(p.fin.probCancelamento)}</td>
                    <td className="num px-3 py-2 text-right font-medium whitespace-nowrap">{brl(p.fin.exposicao)}{p.fin.agravamento > 0 && <span className="block text-[12px] font-normal text-alerta" title="Risco adicional se esperar cinco dias úteis">+{brl(p.fin.agravamento)} se esperar</span>}</td>
                    <td className="hidden px-3 py-2 lg:table-cell">{ROTULO_STATUS[p.status]}</td>
                    <td className="px-3 py-2">{ROTULO_ACAO[pl?.decisao ?? p.rec.acao]}{pl && <span className="mt-0.5 block">{pl.etapa === "resolvido" ? <SeloOk>Resolvido</SeloOk> : <span className="text-[12px] font-medium text-azul">{ETAPA[pl.etapa]}</span>}</span>}</td>
                  </tr>);
              })}</tbody>
            </table>
          </div>
          <ul className="divide-y divide-linha md:hidden">{visiveis.map((p) => {
            const pl = planos.get(p.order_id);
            return (
              <li key={p.order_id}><Link href={linkPedido(p.order_id)} className={`block border-l-4 p-3.5 ${p.urgencia === "critica" ? "border-critico" : "border-transparent"}`}>
                <span className="flex items-center gap-2"><strong className="num font-semibold">{p.via === "lote" ? "" : `${p.posicao}º`}</strong><span className="num font-medium text-azul">{p.order_id}</span><span className="ml-auto"><SeloUrgencia u={p.urgencia} /></span></span>
                <span className="mt-1 block">{ROTULO_TIPO[p.tipo_excecao]}, {brl(p.valor)}</span>
                <span className="block text-[13px] text-cinza">{p.atrasoReal ? `${p.atrasoReal} dias úteis de atraso, ` : ""}{pct(p.fin.probCancelamento)} de risco, {brl(p.fin.exposicao)} de exposição{p.fin.agravamento > 0 && `, +${brl(p.fin.agravamento)} se esperar`}</span>
                <span className="mt-1 block text-[13px] font-medium">{ROTULO_ACAO[pl?.decisao ?? p.rec.acao]}{pl && <span className="text-azul"> · {ETAPA[pl.etapa]}</span>}</span>
              </Link></li>);
          })}</ul>
        </div>
      )}
      {paginas > 1 && <nav aria-label="Páginas" className="mt-3 flex items-center justify-end gap-3 text-[13px]"><span className="text-cinza">Página {atual + 1} de {paginas}</span><Botao disabled={!atual} onClick={() => setPag(atual - 1)}>Anterior</Botao><Botao disabled={atual >= paginas - 1} onClick={() => setPag(atual + 1)}>Próxima</Botao></nav>}
    </>
  );
}
