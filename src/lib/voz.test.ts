import { describe, expect, it } from "vitest";
import { juntarTranscricao, mensagemErroVoz, vozDisponivel } from "@/lib/voz";

describe("juntarTranscricao", () => {
  it("acrescenta o trecho com um espaço", () => {
    expect(juntarTranscricao("Eu usaria flexbox", " porque é simples ", 4000)).toBe(
      "Eu usaria flexbox porque é simples",
    );
  });

  it("não duplica espaço nem adiciona no começo", () => {
    expect(juntarTranscricao("", "Olá", 4000)).toBe("Olá");
    expect(juntarTranscricao("Olá ", "mundo", 4000)).toBe("Olá mundo");
  });

  it("ignora trecho vazio", () => {
    expect(juntarTranscricao("Texto", "   ", 4000)).toBe("Texto");
  });

  it("respeita o limite de caracteres da resposta", () => {
    expect(juntarTranscricao("abc", "defgh", 6)).toBe("abc de");
  });
});

describe("mensagemErroVoz", () => {
  it.each([
    ["not-allowed", /Permita o uso do microfone/],
    ["service-not-allowed", /Permita o uso do microfone/],
    ["no-speech", /Não ouvi nada/],
    ["audio-capture", /Nenhum microfone encontrado/],
    ["network", /Sem conexão/],
    ["qualquer-outro", /Não foi possível usar o microfone/],
  ])("traduz %s", (codigo, esperado) => {
    expect(mensagemErroVoz(codigo)).toMatch(esperado);
  });

  it("não mostra nada quando o reconhecimento foi cancelado pelo app", () => {
    expect(mensagemErroVoz("aborted")).toBe("");
  });
});

describe("vozDisponivel", () => {
  it("é falso fora do navegador", () => {
    expect(vozDisponivel()).toBe(false);
  });
});
