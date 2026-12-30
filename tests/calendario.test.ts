import { describe, expect, it } from "vitest";
import { diaSemana, isoDia, parseDia } from "@/lib/engine/calendar";
import { atrasoUteis, calendarioDe, prazoContratual } from "@/lib/engine/prepare";
import { d, P } from "./fixture";

const cal = calendarioDe(P);

describe("calendário", () => {
  it("rejeita datas impossíveis", () => {
    expect(parseDia("2026-02-30")).toBeNull();
    expect(parseDia("30/06/2026")).toBeNull();
    expect(isoDia(d("2026-06-30"))).toBe("2026-06-30");
    expect(diaSemana(d("2026-06-30"))).toBe(1); // terça-feira
  });
  it("não conta fim de semana nem feriado", () => {
    expect(cal.util(d("2026-06-04"))).toBe(false);
    expect(cal.util(d("2026-06-06"))).toBe(false);
    expect(cal.uteisEntre(d("2026-06-03"), d("2026-06-05"))).toBe(1);
    expect(cal.uteisEntre(d("2026-06-05"), d("2026-06-03"))).toBe(0);
  });
  it("contagem acumulada coincide com a contagem dia a dia", () => {
    for (let a = d("2026-04-20"); a < d("2026-07-10"); a += 3)
      for (let b = a; b < a + 40; b++) {
        let n = 0;
        for (let x = a + 1; x <= b; x++) if (cal.util(x)) n++;
        expect(cal.uteisEntre(a, b)).toBe(n);
      }
  });
  it("sexta, sábado e domingo têm a segunda-feira como dia 1", () => {
    for (const s of ["2026-05-15", "2026-05-16", "2026-05-17"])
      expect(isoDia(prazoContratual(d(s), 3, P))).toBe("2026-05-21"); // seg separa + 3 úteis
  });
  it("feriado empurra o prazo", () => {
    expect(isoDia(prazoContratual(d("2026-06-03"), 3, P))).toBe("2026-06-10"); // 04/06 não conta
  });
  it("atraso para de contar na entrega", () => {
    expect(atrasoUteis(d("2026-06-10"), d("2026-06-12"), d("2026-06-30"), P)).toBe(2);
    expect(atrasoUteis(d("2026-06-10"), null, d("2026-06-12"), P)).toBe(2);
    expect(atrasoUteis(d("2026-06-10"), d("2026-06-09"), d("2026-06-30"), P)).toBe(0);
  });
});
