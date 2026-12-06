import { test } from "node:test";
import assert from "node:assert/strict";
import { colarFichas } from "./colarFichas.mjs";

test("separa por ponto e vírgula, TAB e barra", () => {
  const { fichas } = colarFichas("Capital da Bahia?; Salvador.\nPassado de to go?\tWent.\nQuantos lados tem um hexágono? | Seis.");
  assert.deepEqual(fichas, [
    { question: "Capital da Bahia?", answer: "Salvador." },
    { question: "Passado de to go?", answer: "Went." },
    { question: "Quantos lados tem um hexágono?", answer: "Seis." },
  ]);
});

test("ignora linhas sem as duas partes e pula linhas em branco", () => {
  const { fichas, ignoradas } = colarFichas("só pergunta\n\n; só resposta\nA?; B.\r\n   \n");
  assert.deepEqual(fichas, [{ question: "A?", answer: "B." }]);
  assert.equal(ignoradas, 2);
});

test("o resto da linha fica na resposta", () => {
  const { fichas } = colarFichas("Liste duas cores; azul; verde");
  assert.deepEqual(fichas, [{ question: "Liste duas cores", answer: "azul; verde" }]);
});

test("sem TAB, separa no primeiro ; ou | da linha", () => {
  const { fichas } = colarFichas("a | b; c\nTAB\tvem; antes");
  assert.deepEqual(fichas, [
    { question: "a", answer: "b; c" },
    { question: "TAB", answer: "vem; antes" },
  ]);
});

test("aceita o JSON exportado pelo site (objeto com fichas ou lista)", () => {
  const exportado = JSON.stringify({
    titulo: "Biologia",
    fichas: [
      { pergunta: "O que é DNA?", resposta: "Ácido\ndesoxirribonucleico", acertos: 3 },
      { pergunta: "Sem resposta" },
    ],
  });
  assert.deepEqual(colarFichas(exportado), {
    fichas: [{ question: "O que é DNA?", answer: "Ácido\ndesoxirribonucleico" }],
    ignoradas: 1,
  });
  assert.deepEqual(colarFichas('[{"question":"a","answer":"b"}]'), {
    fichas: [{ question: "a", answer: "b" }],
    ignoradas: 0,
  });
});

test("texto que começa com colchete e não é JSON segue como lista de linhas", () => {
  assert.deepEqual(colarFichas("[1] O que é DNA?; Ácido"), {
    fichas: [{ question: "[1] O que é DNA?", answer: "Ácido" }],
    ignoradas: 0,
  });
});
