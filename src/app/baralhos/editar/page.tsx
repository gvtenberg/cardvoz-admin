"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, getSharedDeck, saveSharedDeck, type CardInput } from "@/lib/api";
import { guardarAviso } from "@/lib/aviso";
import { colarFichas } from "@/lib/colarFichas.mjs";
import { mensagemDeErro, plural } from "@/lib/texto";
import { ErroCarregar } from "../../ErroCarregar";
import { useConfirmar } from "../../Confirmar";
import { useSession } from "../../Painel";

const EMPTY: CardInput = { question: "", answer: "" };
// Mesmos limites da API (SharedDeckDto e SharedCardDto): conferidos aqui para o erro
// apontar a ficha, em vez de um 400 que não diz qual das fichas passou
const MAX_FICHAS = 1000;
const MAX_TEXTO = 5000;

interface Conteudo {
  title: string;
  description: string;
  questionLanguage: string;
  answerLanguage: string;
  cards: CardInput[];
}

function Voltar({ onClick }: { onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Link href="/baralhos/" className="voltar" onClick={onClick}>
      <span aria-hidden="true">←</span> Baralhos compartilhados
    </Link>
  );
}

// Mesmo esqueleto no Suspense e enquanto o baralho carrega
function EditarLoading({ onVoltar }: { onVoltar?: (e: React.MouseEvent) => void }) {
  return (
    <main id="conteudo">
      <Voltar onClick={onVoltar} />
      <p role="status" className="sr-only">
        Carregando baralho...
      </p>
      <div aria-hidden="true" className="cartao">
        <span className="esqueleto" style={{ width: "50%", height: "2rem" }} />
        <span className="esqueleto" style={{ width: "100%", height: "3rem" }} />
        <span className="esqueleto" style={{ width: "100%", height: "5rem" }} />
      </div>
    </main>
  );
}

/** Erro mostrado junto do campo, que também recebe o foco. */
interface Problema {
  campo: string;
  mensagem: string;
}

/** Mesma lista do site (src/lib/languages.ts); "" = português, o padrão */
const IDIOMAS = [
  { value: "", label: "Português" },
  { value: "en", label: "Inglês" },
  { value: "es", label: "Espanhol" },
  { value: "fr", label: "Francês" },
  { value: "it", label: "Italiano" },
  { value: "de", label: "Alemão" },
];

function EditarContent() {
  const router = useRouter();
  const id = useSearchParams().get("id");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // Idioma das fichas: o leitor de tela de quem copiar o baralho pronuncia nesse idioma ("" = português)
  const [questionLanguage, setQuestionLanguage] = useState("");
  const [answerLanguage, setAnswerLanguage] = useState("");
  const [cards, setCards] = useState<CardInput[]>([{ ...EMPTY }]);
  const [loading, setLoading] = useState(Boolean(id));
  const [loadError, setLoadError] = useState("");
  // 404: o baralho foi excluído ou o link é antigo (tentar de novo não resolve)
  const [notFound, setNotFound] = useState(false);
  const { registrarSaida } = useSession();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [problema, setProblema] = useState<Problema | null>(null);
  const [status, setStatus] = useState("");
  const [colado, setColado] = useState("");
  const colarRef = useRef<HTMLDialogElement>(null);
  const [confirmar, dialogo] = useConfirmar();
  // Campo que recebe o foco depois que a lista de fichas mudar (adicionar, remover, colar)
  const focusAfterRender = useRef<string | null>(null);
  // Conteúdo salvo, para saber se há mudanças sem salvar
  const salvo = useRef(
    JSON.stringify({ title: "", description: "", questionLanguage: "", answerLanguage: "", cards: [EMPTY] })
  );

  // Mudanças sem salvar ficam guardadas nesta aba e voltam se a pessoa sair sem querer
  // (Voltar do navegador, sessão que terminou, sair em outra aba, recarregar)
  const chaveRascunho = `cardvoz-admin.rascunho.${id ?? "novo"}`;
  const limparRascunho = useCallback(() => {
    try {
      sessionStorage.removeItem(chaveRascunho);
    } catch {}
  }, [chaveRascunho]);
  const recuperarRascunho = useCallback(() => {
    try {
      const guardado = sessionStorage.getItem(chaveRascunho);
      if (!guardado || guardado === salvo.current) return;
      const rascunho: Conteudo = JSON.parse(guardado);
      if (!Array.isArray(rascunho.cards) || rascunho.cards.length === 0) return;
      setTitle(rascunho.title ?? "");
      setDescription(rascunho.description ?? "");
      setQuestionLanguage(rascunho.questionLanguage ?? "");
      setAnswerLanguage(rascunho.answerLanguage ?? "");
      setCards(rascunho.cards);
      setStatus("Recuperamos o que você tinha escrito e não salvou. Para descartar, use Cancelar.");
    } catch {
      // armazenamento bloqueado ou rascunho ilegível: abre sem ele
    }
  }, [chaveRascunho]);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    getSharedDeck(id)
      .then((deck) => {
        const loaded = {
          title: deck.title,
          description: deck.description ?? "",
          questionLanguage: deck.questionLanguage ?? "",
          answerLanguage: deck.answerLanguage ?? "",
          cards: deck.cards.map(({ question, answer }) => ({ question, answer })),
        };
        salvo.current = JSON.stringify(loaded);
        setTitle(loaded.title);
        setDescription(loaded.description);
        setQuestionLanguage(loaded.questionLanguage);
        setAnswerLanguage(loaded.answerLanguage);
        setCards(loaded.cards);
        recuperarRascunho();
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setNotFound(true);
        else setLoadError(mensagemDeErro(e, "Não foi possível carregar o baralho."));
      })
      .finally(() => setLoading(false));
  }, [id, recuperarRascunho]);

  useEffect(load, [load]);

  // Baralho novo não carrega nada: só confere se ficou um rascunho
  useEffect(() => {
    if (!id) recuperarRascunho();
  }, [id, recuperarRascunho]);

  useEffect(() => {
    if (focusAfterRender.current) {
      document.getElementById(focusAfterRender.current)?.focus();
      focusAfterRender.current = null;
    }
  }, [cards]);

  const atual = JSON.stringify({ title, description, questionLanguage, answerLanguage, cards } satisfies Conteudo);
  const dirty = !loading && atual !== salvo.current;

  // Depois do efeito acima: no baralho novo, o rascunho é lido antes de ser regravado
  useEffect(() => {
    if (loading) return;
    try {
      if (dirty) sessionStorage.setItem(chaveRascunho, atual);
      else sessionStorage.removeItem(chaveRascunho);
    } catch {
      // armazenamento cheio ou bloqueado: segue sem rascunho
    }
  }, [loading, dirty, atual, chaveRascunho]);

  // Fechar a aba ou recarregar com mudanças: o navegador pergunta antes
  useEffect(() => {
    if (!dirty) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [dirty]);

  const podeSair = useCallback(async () => {
    if (!dirty) return true;
    const sai = await confirmar({
      titulo: "Sair sem salvar?",
      mensagem: "As mudanças neste baralho serão perdidas.",
      confirmar: "Sair sem salvar",
      cancelar: "Continuar editando",
      perigo: true,
    });
    if (sai) limparRascunho();
    return sai;
  }, [dirty, confirmar, limparRascunho]);

  // O menu lateral também pergunta antes de sair com mudanças
  useEffect(() => {
    registrarSaida(dirty ? podeSair : null);
    return () => registrarSaida(null);
  }, [dirty, podeSair, registrarSaida]);

  const sair = async (e?: React.MouseEvent) => {
    // Ctrl/Cmd/Shift+clique abre a lista em outra aba: esta continua no editor
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey)) return;
    e?.preventDefault();
    if (await podeSair()) router.push("/baralhos/");
  };

  const updateCard = (index: number, field: keyof CardInput, value: string) => {
    if (problema) setProblema(null);
    setCards((current) => current.map((card, i) => (i === index ? { ...card, [field]: value } : card)));
  };

  const addCard = () => {
    focusAfterRender.current = `ficha-${cards.length}-pergunta`;
    setCards((current) => [...current, { ...EMPTY }]);
  };

  // O botão some junto com a ficha: o foco vai para a ficha que ficou no lugar (ou a anterior)
  const removeCard = async (index: number) => {
    const { question, answer } = cards[index];
    // Ficha com texto não tem como desfazer: pergunta antes
    if (
      (question.trim() || answer.trim()) &&
      !(await confirmar({
        titulo: `Remover a ficha ${index + 1}?`,
        mensagem: "A pergunta e a resposta desta ficha serão apagadas.",
        confirmar: "Remover ficha",
        cancelar: "Cancelar",
        perigo: true,
      }))
    )
      return;
    setProblema(null);
    focusAfterRender.current = `ficha-${Math.min(index, cards.length - 2)}-pergunta`;
    setCards((current) => current.filter((_, i) => i !== index));
  };

  const lidas = colarFichas(colado);

  const adicionarColadas = () => {
    if (lidas.fichas.length === 0) return;
    // Só uma ficha vazia (baralho novo): as coladas entram no lugar dela
    const base = cards.length === 1 && !cards[0].question.trim() && !cards[0].answer.trim() ? [] : cards;
    focusAfterRender.current = `ficha-${base.length}-pergunta`;
    setCards([...base, ...lidas.fichas]);
    setStatus(`${plural(lidas.fichas.length, "ficha adicionada", "fichas adicionadas")}.`);
    setColado("");
    colarRef.current?.close();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError("");
    // Fichas totalmente vazias são ignoradas; meio preenchidas são erro
    const filled = cards.filter((c) => c.question.trim() || c.answer.trim());
    const incomplete = cards.findIndex(
      (c) => (c.question.trim() || c.answer.trim()) && !(c.question.trim() && c.answer.trim())
    );
    let found: Problema | null = null;
    if (!title.trim()) found = { campo: "titulo", mensagem: "Escreva um título para o baralho." };
    else if (filled.length === 0)
      found = { campo: "ficha-0-pergunta", mensagem: "Escreva pelo menos uma ficha, com pergunta e resposta." };
    else if (incomplete >= 0) {
      const falta = cards[incomplete].question.trim() ? "resposta" : "pergunta";
      found = { campo: `ficha-${incomplete}-${falta}`, mensagem: `Escreva a ${falta} da ficha ${incomplete + 1}.` };
    }
    const longa = cards.findIndex((c) => c.question.length > MAX_TEXTO || c.answer.length > MAX_TEXTO);
    if (!found && longa >= 0) {
      const parte = cards[longa].question.length > MAX_TEXTO ? "pergunta" : "resposta";
      found = {
        campo: `ficha-${longa}-${parte}`,
        mensagem: `A ${parte} da ficha ${longa + 1} passou de ${MAX_TEXTO} caracteres. Encurte o texto.`,
      };
    }
    if (found) {
      setProblema(found);
      document.getElementById(found.campo)?.focus();
      return;
    }
    if (filled.length > MAX_FICHAS) {
      setError(
        `Este baralho tem ${filled.length} fichas, e o máximo é ${MAX_FICHAS}. Remova ${filled.length - MAX_FICHAS} ou divida em dois baralhos.`
      );
      return;
    }

    setProblema(null);
    setSaving(true);
    try {
      await saveSharedDeck(id, {
        title: title.trim(),
        description: description.trim(),
        questionLanguage,
        answerLanguage,
        cards: filled,
      });
      salvo.current = atual;
      limparRascunho();
      guardarAviso(`“${title.trim()}” salvo, com ${plural(filled.length, "ficha", "fichas")}.`);
      router.push("/baralhos/");
    } catch (err) {
      setError(mensagemDeErro(err, "Não foi possível salvar. Tente de novo."));
      setSaving(false);
    }
  };

  // Atributos de um campo que pode estar com erro
  const erroDe = (campo: string) =>
    problema?.campo === campo ? { "aria-invalid": true, "aria-describedby": `${campo}-erro` } : {};
  const mensagemDe = (campo: string) =>
    problema?.campo === campo && (
      <span id={`${campo}-erro`} className="mensagem-campo">
        {problema.mensagem}
      </span>
    );

  const voltar = <Voltar onClick={sair} />;

  if (loading) return <EditarLoading onVoltar={sair} />;

  if (notFound) {
    return (
      <main id="conteudo">
        <Voltar />
        <h1>Baralho não encontrado</h1>
        <p>Ele pode ter sido excluído, ou o link está incompleto.</p>
        <div className="acoes">
          <Link href="/baralhos/" className="botao">
            Voltar aos baralhos compartilhados
          </Link>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main id="conteudo">
        <Voltar />
        <ErroCarregar titulo="O baralho não carregou" mensagem={loadError} onTentar={load} />
      </main>
    );
  }

  const preenchidas = cards.filter((c) => c.question.trim() && c.answer.trim()).length;

  return (
    <main id="conteudo">
      {voltar}
      <div className="cabecalho">
        <div>
          <h1>{id ? "Editar baralho compartilhado" : "Novo baralho compartilhado"}</h1>
          <p className="suave">
            {id
              ? "Salvar substitui o título e as fichas. As cópias que as pessoas já fizeram não mudam."
              : "Depois de salvo, ele aparece para todo mundo em “Baralhos prontos”."}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="erro">
          {error}
        </p>
      )}
      <p role="status" className={status ? "sucesso" : "sr-only"}>
        {status}
      </p>

      <form onSubmit={handleSubmit} noValidate className="pilha">
        <section className="cartao" aria-labelledby="info-titulo">
          <h2 id="info-titulo">Informações</h2>
          <div className="campos">
            <label className="campo campo-inteiro">
              Título
              <input
                id="titulo"
                value={title}
                maxLength={200}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (problema?.campo === "titulo") setProblema(null);
                }}
                {...erroDe("titulo")}
              />
              {mensagemDe("titulo")}
            </label>
            <label className="campo campo-inteiro">
              <span>
                Descrição <span className="dica">(opcional)</span>
              </span>
              <textarea
                rows={2}
                value={description}
                maxLength={1000}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="campo">
              Idioma das perguntas
              <select value={questionLanguage} onChange={(e) => setQuestionLanguage(e.target.value)}>
                {IDIOMAS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="campo">
              Idioma das respostas
              <select value={answerLanguage} onChange={(e) => setAnswerLanguage(e.target.value)}>
                {IDIOMAS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section aria-labelledby="fichas-titulo" className="pilha">
          <div className="cabecalho">
            <h2 id="fichas-titulo">
              Fichas<span className="contagem">{cards.length}</span>
            </h2>
            <button type="button" className="secundario" onClick={() => colarRef.current?.showModal()}>
              Colar várias fichas
            </button>
          </div>

          <ol className="cartao fichas">
            {/* Só visual: no computador, os nomes das colunas ficam no topo da lista */}
            <li className="fichas-cabeca" aria-hidden="true">
              <span>Nº</span>
              <div>
                <span>Pergunta</span>
                <span>Resposta</span>
              </div>
            </li>
            {cards.map((card, i) => (
              <li key={i} className="ficha">
                <h3 id={`ficha-${i}-titulo`} className="ficha-numero">
                  <span className="rotulo-celular">Ficha </span>
                  {i + 1}
                </h3>
                <div role="group" aria-labelledby={`ficha-${i}-titulo`} className="ficha-campos">
                  <label className="campo">
                    <span className="rotulo-celular">Pergunta</span>
                    <textarea
                      id={`ficha-${i}-pergunta`}
                      rows={2}
                      value={card.question}
                      onChange={(e) => updateCard(i, "question", e.target.value)}
                      {...erroDe(`ficha-${i}-pergunta`)}
                    />
                    {mensagemDe(`ficha-${i}-pergunta`)}
                  </label>
                  <label className="campo">
                    <span className="rotulo-celular">Resposta</span>
                    <textarea
                      id={`ficha-${i}-resposta`}
                      rows={2}
                      value={card.answer}
                      onChange={(e) => updateCard(i, "answer", e.target.value)}
                      {...erroDe(`ficha-${i}-resposta`)}
                    />
                    {mensagemDe(`ficha-${i}-resposta`)}
                  </label>
                </div>
                {cards.length > 1 && (
                  <button
                    type="button"
                    className="icone ficha-remover"
                    aria-label={`Remover ficha ${i + 1}`}
                    title={`Remover ficha ${i + 1}`}
                    onClick={() => removeCard(i)}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path
                        d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}
              </li>
            ))}
          </ol>

          {/* Depois da última ficha: quem preenche em sequência chega nele com um Tab */}
          <button type="button" className="secundario adicionar" onClick={addCard}>
            Adicionar ficha
          </button>
        </section>

        <div className="barra-salvar">
          <span className="suave">{plural(preenchidas, "ficha pronta", "fichas prontas")}</span>
          <div className="acoes">
            <button type="button" className="secundario" onClick={() => sair()}>
              Cancelar
            </button>
            <button type="submit" aria-disabled={saving || undefined}>
              {saving ? "Salvando..." : "Salvar baralho"}
            </button>
          </div>
        </div>
      </form>

      <dialog ref={colarRef} aria-labelledby="colar-titulo" onClose={() => setColado("")}>
        <div className="dialogo-conteudo">
          <h2 id="colar-titulo">Colar várias fichas</h2>
          <label className="campo">
            Lista de fichas
            <span className="dica" id="colar-dica">
              Uma ficha por linha: pergunta; resposta. Duas colunas copiadas de uma planilha também funcionam, e o
              conteúdo de um arquivo JSON exportado pelo CardVoz também.
            </span>
            <textarea
              rows={8}
              value={colado}
              aria-describedby="colar-dica colar-contagem"
              onChange={(e) => setColado(e.target.value)}
            />
          </label>
          <p id="colar-contagem" className="suave" aria-live="polite">
            {colado.trim()
              ? `${plural(lidas.fichas.length, "ficha encontrada", "fichas encontradas")}` +
                (lidas.ignoradas ? `; ${plural(lidas.ignoradas, "linha ignorada", "linhas ignoradas")} por não ter pergunta e resposta.` : ".")
              : "Nenhuma ficha ainda."}
          </p>
          <div className="dialogo-acoes">
            <button type="button" className="secundario" onClick={() => colarRef.current?.close()}>
              Cancelar
            </button>
            <button type="button" onClick={adicionarColadas} aria-disabled={lidas.fichas.length === 0 || undefined}>
              {lidas.fichas.length > 0 ? `Adicionar ${plural(lidas.fichas.length, "ficha", "fichas")}` : "Adicionar"}
            </button>
          </div>
        </div>
      </dialog>
      {dialogo}
    </main>
  );
}

// useSearchParams exige Suspense no site estático
export default function EditarPage() {
  return (
    <Suspense fallback={<EditarLoading />}>
      <EditarContent />
    </Suspense>
  );
}
