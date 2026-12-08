import { describe, expect, it } from "vitest";
import {
  erroDefinitivoVoz,
  juntarTranscricao,
  mensagemErroVoz,
  ordenarVozes,
  pontuarVoz,
  prazoLeituraMs,
  vozDisponivel,
} from "@/lib/voz";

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

describe("ordenarVozes", () => {
  const voz = (name: string, lang: string, localService = true) => ({ name, lang, localService });
  const vozes = [
    voz("Samantha", "en-US"),
    voz("Luciana", "pt-BR"),
    voz("Joana", "pt-PT"),
    voz("Google português do Brasil", "pt-BR", false),
    voz("Microsoft Francisca Online (Natural) - Portuguese (Brazil)", "pt-BR", false),
    voz("Luciana (Aprimorada)", "pt_BR"),
  ];

  it("deixa só português e põe as vozes neurais/naturais primeiro", () => {
    expect(ordenarVozes(vozes).map((v) => v.name)).toEqual([
      "Microsoft Francisca Online (Natural) - Portuguese (Brazil)",
      "Google português do Brasil",
      "Luciana (Aprimorada)",
      "Luciana",
      "Joana",
    ]);
  });

  it("ignora voz que não é de português", () => {
    expect(pontuarVoz(voz("Samantha", "en-US"))).toBe(-1);
  });
});

describe("prazoLeituraMs", () => {
  it("cresce com o tamanho da pergunta e tem um mínimo", () => {
    expect(prazoLeituraMs("")).toBe(4000);
    expect(prazoLeituraMs("x".repeat(100))).toBe(13000);
  });
});

describe("erroDefinitivoVoz", () => {
  it.each(["not-allowed", "service-not-allowed", "audio-capture"])(
    "%s faz o microfone parar de tentar",
    (codigo) => expect(erroDefinitivoVoz(codigo)).toBe(true),
  );

  it.each(["no-speech", "network", "aborted"])("%s deixa o microfone tentar de novo", (codigo) => {
    expect(erroDefinitivoVoz(codigo)).toBe(false);
  });
});
