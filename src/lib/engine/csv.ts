/** Leitor de CSV (RFC 4180): aspas, vírgulas e quebras de linha dentro de campos, BOM e CRLF. */
export function lerCsv(texto: string): Record<string, string>[] {
  const linhas: string[][] = [];
  let campo = "", linha: string[] = [], aspas = false;
  const t = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo); linhas.push(linha); campo = ""; linha = []; }
    else if (c !== "\r") campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...resto] = linhas;
  if (!cab) return [];
  const nomes = cab.map((c) => c.trim());
  return resto
    .filter((l) => l.some((c) => c.trim() !== ""))
    .map((l) => Object.fromEntries(nomes.map((n, i) => [n, (l[i] ?? "").trim()])));
}

/** Gera CSV para exportação, neutralizando fórmulas (células iniciadas por = + - @). */
export function gerarCsv(linhas: Record<string, string | number>[]) {
  if (!linhas.length) return "";
  const cel = (v: string | number) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cab = Object.keys(linhas[0]);
  return "\uFEFF" + [cab.join(","), ...linhas.map((l) => cab.map((c) => cel(l[c])).join(","))].join("\r\n");
}
