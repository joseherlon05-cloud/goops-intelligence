"use client";
import { useRouter } from "next/navigation";
import type { ResultadoPolitica } from "@/lib/engine/simulation";
import { brl, brl0 } from "@/lib/ui/format";
import { linkPedido } from "@/lib/ui/links";

const RAMPA = ["#dbe9fa", "#a9ccf5", "#6ba7ec", "#257de0", "#12427f"];
const FAIXAS = [15, 40, 80, 130];
const nivel = (v: number) => FAIXAS.filter((f) => v >= f).length;

/** As tratativas do dia, uma a uma: cada célula é um pedido; a cor é a exposição que ele protege. */
export function Regua({ politica, destaque }: { politica: ResultadoPolitica; destaque?: boolean }) {
  const router = useRouter();
  return (
    <figure>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3">
        <span className={destaque ? "font-semibold" : "text-cinza"}>{politica.nome}</span>
        <span className={`num ${destaque ? "font-semibold" : "text-cinza"}`}>{brl0(politica.coberturaDia1)}</span>
      </figcaption>
      <div className="grid grid-cols-[repeat(25,minmax(0,1fr))] gap-[2px] sm:grid-cols-[repeat(50,minmax(0,1fr))]">
        {politica.dia1.map((d, i) => (
          <button key={i} type="button" tabIndex={-1} onClick={() => router.push(linkPedido(d.id))}
            title={`${i + 1}º · ${d.id} · ${d.desperdicio ? "tratativa sem efeito (repetido, entregue ou no prazo)" : brl(d.exposicao)}`}
            className="h-3.5 rounded-[2px] hover:ring-2 hover:ring-navy sm:h-4" style={{ background: d.desperdicio ? "#f47230" : RAMPA[nivel(d.exposicao)] }} />
        ))}
      </div>
    </figure>
  );
}
export const LegendaRegua = ({ comDesperdicio }: { comDesperdicio: boolean }) => (
  <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-cinza">
    {["menos de R$ 15", "R$ 15 a 40", "R$ 40 a 80", "R$ 80 a 130", "mais de R$ 130"].map((t, i) => <li key={t} className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px]" style={{ background: RAMPA[i] }} />{t}</li>)}
    {comDesperdicio && <li className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-laranja" />tratativa sem efeito</li>}
  </ul>
);
