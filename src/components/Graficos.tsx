"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ResultadoPolitica } from "@/lib/engine/simulation";
import { brl0, int, pct } from "@/lib/ui/format";
import { Tabela, VerTabela } from "./ui";

const EIXO = { fontSize: 12, fill: "#566379" };
const DICA = { borderRadius: 8, border: "1px solid #e1e6ee", fontSize: 13, boxShadow: "0 4px 16px rgb(12 29 58 / .08)" };

export function Colunas({ dados, nome }: { dados: { rotulo: string; valor: number }[]; nome: string }) {
  return (
    <>
      <div className="h-56" role="img" aria-label={`${nome} por semana`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} margin={{ top: 8, right: 0, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="#e1e6ee" />
            <XAxis dataKey="rotulo" tick={EIXO} tickLine={false} axisLine={{ stroke: "#e1e6ee" }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={EIXO} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={int} />
            <Tooltip cursor={{ fill: "#f4f6f9" }} contentStyle={DICA} formatter={(v) => [int(Number(v)), nome]} labelFormatter={(l) => `Semana de ${l}`} />
            <Bar dataKey="valor" fill="#257de0" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <VerTabela><Tabela legenda={nome} cab={["Semana de", nome]} linhas={dados.map((d) => [d.rotulo, int(d.valor)])} /></VerTabela>
    </>
  );
}

const COR: Record<ResultadoPolitica["id"], string> = { fifo: "#6b778a", fifo_limpo: "#6b778a", valor: "#c77700", inteligente: "#257de0" };
export function Curva({ politicas, total, ids }: { politicas: ResultadoPolitica[]; total: number; ids: ResultadoPolitica["id"][] }) {
  const l = politicas.filter((p) => ids.includes(p.id));
  const n = Math.max(...l.map((p) => p.dias));
  const dados = Array.from({ length: n + 1 }, (_, i) => ({ dia: i, ...Object.fromEntries(l.map((p) => [p.id, i === 0 ? 0 : (p.curva[Math.min(i, p.dias) - 1] ?? 0) / total])) }));
  return (
    <>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px]">{l.map((p) => <li key={p.id} className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded" style={{ background: p.id === "fifo_limpo" ? `repeating-linear-gradient(90deg, ${COR[p.id]} 0 5px, transparent 5px 8px)` : COR[p.id] }} />{p.nome}</li>)}</ul>
      <div className="h-64" role="img" aria-label="Exposição acumulada coberta por dia útil em cada política de fila">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 8, right: 8, bottom: 16, left: -8 }}>
            <CartesianGrid vertical={false} stroke="#e1e6ee" />
            <XAxis dataKey="dia" type="number" domain={[0, n]} tickCount={n + 1} tick={EIXO} tickLine={false} axisLine={{ stroke: "#e1e6ee" }} label={{ value: "Dias úteis de trabalho", position: "insideBottom", offset: -10, ...EIXO }} />
            <YAxis tick={EIXO} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
            <Tooltip contentStyle={DICA} labelFormatter={(d) => `Ao fim do dia ${d}`} formatter={(v, k) => [`${pct(Number(v))} (${brl0(Number(v) * total)})`, l.find((p) => p.id === k)?.nome]} />
            {l.map((p) => <Line key={p.id} dataKey={p.id} stroke={COR[p.id]} strokeDasharray={p.id === "fifo_limpo" ? "5 4" : undefined} strokeWidth={p.id === "inteligente" ? 2.5 : 2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <VerTabela><Tabela legenda="Exposição acumulada coberta" cab={["Dia", ...l.map((p) => p.nome)]} linhas={dados.slice(1).map((d) => [`Dia ${d.dia}`, ...l.map((p) => pct((d as unknown as Record<string, number>)[p.id]))])} /></VerTabela>
    </>
  );
}
