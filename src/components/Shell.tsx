"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, ChartNoAxesColumn, Database, FlaskConical, LayoutDashboard, ListOrdered, Upload } from "lucide-react";
import { useGoops } from "@/lib/ui/store";
import { useAgente } from "@/lib/ui/agente";
import { fmtDia } from "@/lib/engine/calendar";
import { int } from "@/lib/ui/format";
import { Botao } from "./ui";

const NAV = [
  ["/", "Visão geral", "Visão", LayoutDashboard], ["/fila", "Fila inteligente", "Fila", ListOrdered], ["/agente", "Agente de IA", "Agente", Bot],
  ["/inteligencia", "Inteligência operacional", "Causas", ChartNoAxesColumn], ["/simulacao", "Simulação e método", "Simulação", FlaskConical],
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const rota = usePathname(), { pre } = useGoops(), { ocupado } = useAgente();
  const dialogo = useRef<HTMLDialogElement>(null);
  const abrir = () => dialogo.current?.showModal();
  const ativo = (h: string) => (h === "/" ? rota === "/" : rota.startsWith(h) || (h === "/fila" && rota.startsWith("/pedido")));
  const demo = pre.base.origem === "demo";
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[236px_minmax(0,1fr)]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Ir para o conteúdo</a>
      <aside className="sticky top-0 z-20 flex items-center justify-between bg-navy px-4 py-3 text-white lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:p-4">
        <Link href="/" className="flex items-center gap-2.5 lg:px-2 lg:py-2">
          <svg viewBox="0 0 24 22" className="h-6" aria-hidden><rect y="12" width="5" height="10" rx="1.2" fill="#5ea2f0" /><rect x="8" y="7" width="5" height="15" rx="1.2" fill="#5ea2f0" /><rect x="16" width="5" height="22" rx="1.2" fill="#f47230" /></svg>
          <span className="text-[15px] leading-none font-semibold tracking-tight">GoOps <span className="font-normal text-white/75">Intelligence</span></span>
        </Link>
        <nav aria-label="Principal" className="hidden lg:mt-6 lg:block">
          <ul className="space-y-0.5">{NAV.map(([h, nome, , I]) => (
            <li key={h}><Link href={h} aria-current={ativo(h) ? "page" : undefined} className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${ativo(h) ? "bg-white/12 font-medium text-white" : "text-white/75 hover:bg-white/6 hover:text-white"}`}>
              <I size={16} aria-hidden />{nome}{h === "/agente" && ocupado && <i className="ml-auto size-2 animate-pulse rounded-full bg-laranja" title="Agente trabalhando" />}
            </Link></li>
          ))}</ul>
        </nav>
        <button type="button" onClick={abrir} className="flex items-center gap-2 rounded-md text-left text-[12px] text-white/80 hover:bg-white/6 lg:mt-auto lg:items-start lg:p-2.5">
          <Database size={15} className="mt-0.5 shrink-0" aria-hidden />
          <span><span className="block font-medium text-white">{demo ? "Dados fictícios" : "Dados do case"}</span>
            <span className="hidden lg:block">{int(pre.pedidos.length)} pedidos · ref. {fmtDia(pre.base.dataReferencia)}</span></span>
        </button>
      </aside>
      <div className="min-w-0 pb-20 lg:pb-0">
        {demo && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-linha bg-azul-claro px-4 py-2 text-[13px] lg:px-8">
            <span>Você está vendo uma <strong className="font-semibold">base fictícia</strong>. Tem os arquivos do case? Carregue-os para ver a análise real.</span>
            <Botao tipo="texto" onClick={abrir}><Upload size={14} aria-hidden />Carregar dados do case</Botao>
          </div>
        )}
        <main id="conteudo" className="mx-auto max-w-[1280px] px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid grid-cols-5">{NAV.map(([h, , curto, I]) => (
          <li key={h}><Link href={h} aria-current={ativo(h) ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${ativo(h) ? "font-semibold text-azul" : "text-cinza"}`}><I size={19} aria-hidden />{curto}</Link></li>
        ))}</ul>
      </nav>
      <DialogoDados ref={dialogo} />
    </div>
  );
}

function DialogoDados({ ref }: { ref: React.RefObject<HTMLDialogElement | null> }) {
  const { carregar, usarDemo, pre } = useGoops();
  const [erro, setErro] = useState(""), [lendo, setLendo] = useState(false), [sobre, setSobre] = useState(false);
  const receber = async (l: FileList | null) => {
    if (!l?.length) return;
    setErro(""); setLendo(true);
    try { await carregar([...l]); ref.current?.close(); } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível ler os arquivos."); } finally { setLendo(false); }
  };
  return (
    <dialog ref={ref} aria-labelledby="titulo-dados" className="m-auto w-[min(520px,calc(100vw-2rem))] rounded-xl p-6 text-tinta backdrop:bg-navy/50">
      <h2 id="titulo-dados" className="text-lg font-semibold">Dados da análise</h2>
      <p className="mt-1 text-cinza">Solte o ZIP do desafio como foi baixado, ou estes quatro arquivos juntos: pedidos_excecao.csv, clientes.csv, transportadoras.csv e parametros.md.</p>
      <label onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={(e) => { e.preventDefault(); setSobre(false); receber(e.dataTransfer.files); }}
        className={`mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors focus-within:border-serie ${sobre ? "border-serie bg-azul-claro" : "border-linha bg-fundo hover:border-serie"}`}>
        <Upload className="text-azul" aria-hidden /><span className="font-medium">{lendo ? "Lendo e validando…" : "Escolher ou soltar arquivos"}</span>
        <input type="file" multiple accept=".zip,.csv,.md" className="sr-only" onChange={(e) => { receber(e.target.files); e.target.value = ""; }} />
      </label>
      {erro && <p role="alert" className="mt-3 rounded-md bg-critico-claro p-3 text-[13px] text-critico">{erro}</p>}
      <p className="mt-4 text-[13px] text-cinza">Os arquivos são lidos no seu navegador e não são enviados. Eles e os planos registrados somem ao fechar a aba. A exceção é o agente com modelo de linguagem: ele envia ao provedor os dados do pedido investigado, como marca, produto, valor, UF e transportadora, com os IDs trocados e sem a cidade. Não digite dados pessoais na conversa.</p>
      <div className="mt-5 flex justify-end gap-2">
        {pre.base.origem !== "demo" && <Botao onClick={() => { usarDemo(); ref.current?.close(); }}>Voltar à base fictícia</Botao>}
        <Botao onClick={() => ref.current?.close()}>Fechar</Botao>
      </div>
    </dialog>
  );
}
