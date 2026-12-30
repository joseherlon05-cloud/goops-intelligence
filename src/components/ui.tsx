import type { ReactNode } from "react";
import { AlertTriangle, ChevronDown, CircleCheck, Clock, Flame } from "lucide-react";
import type { Urgencia } from "@/lib/engine/types";

export function Painel({ titulo, sub, acao, children, className = "" }: { titulo?: ReactNode; sub?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-lg border border-linha bg-white p-5 ${className}`}>
      {titulo && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0"><h2 className="text-[15px] font-semibold">{titulo}</h2>{sub && <p className="mt-0.5 max-w-[70ch] text-[13px] text-cinza">{sub}</p>}</div>
          {acao}
        </header>
      )}
      {children}
    </section>
  );
}
export function Cabecalho({ titulo, children, acao }: { titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>{children && <p className="mt-1 max-w-[72ch] text-cinza">{children}</p>}</div>
      {acao}
    </header>
  );
}

/** Natureza de um número. Aparece junto de todo valor financeiro, para não confundir dado com estimativa. */
const NATUREZA = {
  observado: ["Observado", "Lido diretamente dos dados"],
  estimado: ["Estimado", "Custo calculado com os parâmetros de negócio"],
  risco: ["Risco", "Probabilidade × valor: pode não acontecer"],
  simulado: ["Simulado", "Resultado de cenário, não de operação real"],
} as const;
export type Natureza = keyof typeof NATUREZA;
export const Selo = ({ n }: { n: Natureza }) => (
  <span title={NATUREZA[n][1]} className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-cinza">
    <i aria-hidden className={`size-1.5 rounded-full ${{ observado: "bg-navy", estimado: "bg-serie", risco: "bg-laranja", simulado: "border border-cinza" }[n]}`} />{NATUREZA[n][0]}
  </span>
);
export const LegendaNatureza = () => (
  <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-cinza">
    {(Object.keys(NATUREZA) as Natureza[]).map((n) => <div key={n} className="flex gap-1.5"><dt><Selo n={n} /></dt><dd>{NATUREZA[n][1]}</dd></div>)}
  </dl>
);

export function Indicador({ rotulo, valor, detalhe, n, tom }: { rotulo: string; valor: string; detalhe?: ReactNode; n: Natureza; tom?: "critico" | "ok" }) {
  return (
    <div className="flex min-w-0 flex-col bg-white p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-2"><span className="text-[13px] text-cinza">{rotulo}</span><Selo n={n} /></div>
      <strong className={`mt-1.5 text-[22px] leading-tight font-semibold ${tom === "critico" ? "text-critico" : tom === "ok" ? "text-ok" : ""}`}>{valor}</strong>
      {detalhe && <span className="mt-1 text-[12px] text-cinza">{detalhe}</span>}
    </div>
  );
}

const URG = {
  critica: ["Crítica", Flame, "bg-critico-claro text-critico"], alta: ["Alta", AlertTriangle, "bg-alerta-claro text-alerta"],
  media: ["Média", Clock, "bg-azul-claro text-azul"], baixa: ["Baixa", Clock, "bg-fundo text-cinza"],
} as const;
export const ROTULO_URG = { critica: "Crítica", alta: "Alta", media: "Média", baixa: "Baixa" } satisfies Record<Urgencia, string>;
export function SeloUrgencia({ u }: { u: Urgencia }) {
  const [t, I, c] = URG[u];
  return <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${c}`}><I size={12} aria-hidden />{t}</span>;
}
export const SeloOk = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded bg-ok-claro px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap text-ok"><CircleCheck size={12} aria-hidden />{children}</span>
);

const BOTAO = {
  primario: "bg-azul text-white hover:bg-navy-3 disabled:bg-cinza/50", neutro: "border border-linha bg-white hover:bg-fundo disabled:text-cinza/60",
  escuro: "bg-white/10 text-white hover:bg-white/20", texto: "text-azul hover:underline px-0!",
};
export function Botao({ tipo = "neutro", className = "", ...p }: { tipo?: keyof typeof BOTAO } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors ${BOTAO[tipo]} ${className}`} />;
}

/** Barras horizontais ordenadas, com o valor sempre escrito: dispensa eixo e tabela auxiliar. */
export function Barras({ itens, formato, max }: { itens: { nome: string; valor: number; destaque?: number; titulo?: string }[]; formato(v: number): string; max?: number }) {
  const m = max ?? Math.max(...itens.map((i) => i.valor), 1);
  return (
    <ul className="space-y-2.5">
      {itens.map((i) => (
        <li key={i.nome} title={i.titulo} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[13px]">
          <span className="truncate">{i.nome}</span><span className="num font-medium">{formato(i.valor)}</span>
          <span className="col-span-2 mt-1 flex h-2 gap-0.5" aria-hidden>
            {i.destaque !== undefined ? <>
              {i.destaque > 0 && <i className={`h-full bg-navy ${i.destaque >= i.valor ? "rounded-r" : ""}`} style={{ width: `${(100 * i.destaque) / m}%` }} />}
              {i.valor > i.destaque && <i className="h-full rounded-r bg-[#8dbcf2]" style={{ width: `${(100 * (i.valor - i.destaque)) / m}%` }} />}
            </> : <i className="h-full rounded-r bg-serie" style={{ width: `${(100 * i.valor) / m}%` }} />}
          </span>
        </li>
      ))}
    </ul>
  );
}
export function Tabela({ cab, linhas, legenda }: { cab: string[]; linhas: ReactNode[][]; legenda: string }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full text-[13px]">
        <caption className="sr-only">{legenda}</caption>
        <thead><tr className="border-b border-linha text-left text-[12px] text-cinza">{cab.map((c, i) => <th key={c} scope="col" className={`py-2 pr-4 font-medium last:pr-0 ${i ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
        <tbody>{linhas.map((l, i) => <tr key={i} className="border-b border-linha/70 last:border-0">{l.map((c, j) => <td key={j} className={`py-2 pr-4 align-top last:pr-0 ${j ? "num text-right whitespace-nowrap" : "min-w-40"}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export const VerTabela = ({ children }: { children: ReactNode }) => (
  <details className="group mt-3 text-[13px]"><summary className="inline-flex list-none items-center gap-1 text-azul"><ChevronDown size={14} className="transition-transform group-open:rotate-180" />Ver tabela</summary><div className="mt-2">{children}</div></details>
);

/** Markdown mínimo (negrito, listas, parágrafos), montado como elementos React: nenhum HTML do modelo é injetado. */
export function Texto({ children }: { children: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((t, i) =>
    t.startsWith("**") ? <strong key={i}>{t.slice(2, -2)}</strong> : t.startsWith("`") && t.length > 2 ? <code key={i} className="rounded bg-fundo px-1 text-[0.95em]">{t.slice(1, -1)}</code> : t);
  const blocos: ReactNode[] = [];
  let lista: string[] = [];
  const fechar = () => { if (lista.length) { const l = lista; blocos.push(<ul key={blocos.length} className="list-disc space-y-1 pl-5">{l.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); lista = []; } };
  for (const l of children.split("\n")) {
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(l);
    if (item) { lista.push(item[1]); continue; }
    fechar();
    const t = l.replace(/^#+\s*/, "").trim();
    if (t) blocos.push(<p key={blocos.length} className={l.startsWith("#") ? "font-semibold" : ""}>{inline(t)}</p>);
  }
  fechar();
  return <div className="space-y-2">{blocos}</div>;
}
