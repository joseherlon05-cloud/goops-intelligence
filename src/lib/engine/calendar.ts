import type { Dia } from "./types";

const MS = 86_400_000;

/** Converte AAAA-MM-DD em número de dias; devolve null se a data não existir. */
export function parseDia(s: string): Dia | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t / MS : null;
}
export const isoDia = (d: Dia) => new Date(d * MS).toISOString().slice(0, 10);
export function fmtDia(d: Dia | null, curto = false) {
  if (d === null) return "—";
  const [a, m, dd] = isoDia(d).split("-");
  return curto ? `${dd}/${m}` : `${dd}/${m}/${a}`;
}
/** 0 = segunda … 6 = domingo (1970-01-01 foi quinta-feira). */
export const diaSemana = (d: Dia) => (((d + 3) % 7) + 7) % 7;

export class Calendario {
  private feriados: Dia[];
  constructor(feriados: readonly Dia[]) {
    this.feriados = feriados.filter((f) => diaSemana(f) < 5).sort((a, b) => a - b);
  }
  util(d: Dia) {
    return diaSemana(d) < 5 && !this.feriados.includes(d);
  }
  /** Quantidade acumulada de dias úteis até `d`, inclusive. */
  private indice(d: Dia) {
    const n = Math.floor((d + 3) / 7) * 5 + Math.min(diaSemana(d) + 1, 5);
    return n - this.feriados.filter((f) => f <= d).length;
  }
  /** Dias úteis no intervalo (de, ate]. Zero se `ate` não for posterior. */
  uteisEntre(de: Dia, ate: Dia) {
    return ate > de ? this.indice(ate) - this.indice(de) : 0;
  }
  /** O n-ésimo dia útil depois de `d`. */
  somarUteis(d: Dia, n: number) {
    let r = d;
    for (let k = 0; k < n; ) if (this.util(++r)) k++;
    return r;
  }
}
