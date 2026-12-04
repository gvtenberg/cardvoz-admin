/**
 * Fichas coladas de uma lista: uma por linha, "pergunta; resposta".
 * Aceita também TAB (copiar duas colunas de uma planilha) e "|". Com TAB na
 * linha, ele separa (o texto da planilha pode ter ";"); sem TAB, vale o primeiro
 * ";" ou "|" da linha. O resto fica na resposta. Linhas sem as duas partes são
 * contadas como ignoradas. Também aceita o conteúdo de um arquivo JSON exportado
 * pelo site: uma lista de fichas ou { "fichas": [...] }, com "pergunta" e "resposta".
 * @param {string} texto
 * @returns {{ fichas: { question: string, answer: string }[], ignoradas: number }}
 */
export function colarFichas(texto) {
  const doJson = fichasDoJson(texto);
  if (doJson) return doJson;
  const fichas = [];
  let ignoradas = 0;
  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim()) continue;
    const posicao = linha.includes("\t")
      ? linha.indexOf("\t")
      : Math.min(...[";", "|"].map((s) => linha.indexOf(s)).filter((i) => i >= 0), Infinity);
    const achou = Number.isFinite(posicao);
    const question = achou ? linha.slice(0, posicao).trim() : "";
    const answer = achou ? linha.slice(posicao + 1).trim() : "";
    if (question && answer) fichas.push({ question, answer });
    else ignoradas++;
  }
  return { fichas, ignoradas };
}

/** Fichas de um JSON (lista ou objeto com "fichas"); null se o texto não for JSON. */
function fichasDoJson(texto) {
  if (!/^\s*[[{]/.test(texto)) return null;
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    return null;
  }
  const lista = Array.isArray(dados) ? dados : (dados?.fichas ?? dados?.cards);
  if (!Array.isArray(lista)) return null;
  const fichas = [];
  for (const item of lista) {
    const question = String(item?.pergunta ?? item?.question ?? "").trim();
    const answer = String(item?.resposta ?? item?.answer ?? "").trim();
    if (question && answer) fichas.push({ question, answer });
  }
  return { fichas, ignoradas: lista.length - fichas.length };
}
