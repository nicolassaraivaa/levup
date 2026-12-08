import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Rotas que dependem do JSON da IA: confirma que elas passam a validação ao
// gerarJson (resposta incompleta gera nova tentativa) e que devolvem listas
// vazias no lugar das ausentes.

const create = vi.hoisted(() => vi.fn());

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { create } };
  },
}));

vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => ({ user: { id: "usuario-teste" }, erro: null }),
}));

import { POST as postAuditoria } from "@/app/api/auditoria/linkedin/route";
import { POST as postCv } from "@/app/api/cv/route";

function resposta(json: unknown) {
  return {
    content: [{ type: "text", text: JSON.stringify(json) }],
    stop_reason: "end_turn",
  };
}

function requisicao(rota: string, corpo: unknown) {
  return new NextRequest(`http://localhost${rota}`, {
    method: "POST",
    body: JSON.stringify(corpo),
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  create.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/auditoria/linkedin", () => {
  const corpo = { objetivo: "primeiro_emprego", modo: "texto", texto: "Perfil" };
  const secao = { score: 60, analise: "ok" };

  it("pede de novo quando falta campo obrigatório e completa as listas ausentes", async () => {
    create
      .mockResolvedValueOnce(resposta({ score: 70, resumo: "sem seções" }))
      .mockResolvedValueOnce(
        resposta({
          score: 70,
          resumo: "Perfil razoável",
          experiencia: secao,
          habilidades: secao,
          educacao: secao,
        }),
      );

    const res = await postAuditoria(requisicao("/api/auditoria/linkedin", corpo));
    const { analise } = await res.json();

    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(2);
    expect(analise.melhorias).toEqual([]);
    expect(analise.acoes).toEqual([]);
    expect(analise.experiencia.destaques).toEqual([]);
    expect(analise.habilidades.sugeridas).toEqual([]);
  });

  it("responde 502 em português quando as duas respostas são inválidas", async () => {
    create.mockResolvedValue(resposta({ melhorias: "nenhuma" }));

    const res = await postAuditoria(requisicao("/api/auditoria/linkedin", corpo));

    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Não foi possível analisar o perfil/);
  });
});

describe("POST /api/cv", () => {
  const corpo = {
    nome: "Ana Souza",
    email: "ana@exemplo.com",
    telefone: "",
    objetivo: "Primeiro emprego como dev",
    experiencias: "Projeto X",
    formacao: "Ciência da Computação",
    habilidades: "React",
    vagaModo: "texto",
  };

  it("pede de novo quando falta campo obrigatório e completa as listas ausentes", async () => {
    create
      .mockResolvedValueOnce(resposta({ nome: "Ana Souza" }))
      .mockResolvedValueOnce(
        resposta({
          nome: "Ana Souza",
          resumo: "Dev em formação",
          contato: { email: "ana@exemplo.com" },
          experiencias: [{ cargo: "Dev", empresa: "Projeto X" }],
        }),
      );

    const res = await postCv(requisicao("/api/cv", corpo));
    const { curriculo } = await res.json();

    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(2);
    expect(curriculo.formacao).toEqual([]);
    expect(curriculo.habilidades).toEqual([]);
    expect(curriculo.idiomas).toEqual([]);
    expect(curriculo.experiencias[0].bullets).toEqual([]);
    expect(curriculo.contato.telefone).toBe("");
  });

  it("responde 502 em português quando as duas respostas são inválidas", async () => {
    create.mockResolvedValue(resposta({ nome: "Ana", experiencias: "texto" }));

    const res = await postCv(requisicao("/api/cv", corpo));

    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Não foi possível gerar o CV/);
  });
});

describe("POST /api/cv com o currículo enviado (análise + revisão final)", () => {
  const corpo = {
    origem: "curriculo",
    texto: "Ana Souza — dev. Experiência: Loja X, 2024. Formação: CC.",
    vagaModo: "texto",
  };
  const curriculo = {
    nome: "Ana Souza",
    resumo: "Dev em formação",
    contato: { email: "ana@exemplo.com" },
    experiencias: [{ cargo: "Dev", empresa: "Loja X", periodo: "2024", bullets: ["Fiz X"] }],
    formacao: [{ curso: "CC", instituicao: "Uni", periodo: "2023 – 2026" }],
  };
  const analise = {
    nota: 50,
    cargo_alvo: "Dev Frontend",
    resumo: "Faltam palavras-chave.",
    problemas: ["Sigla sem nome por extenso"],
    melhorias_aplicadas: ["Escrevi a sigla por extenso"],
    pendencias: ["Informe o número de usuários"],
  };
  const revisado = { ...curriculo, resumo: "Desenvolvedora Frontend com React." };

  it("entrega o currículo revisado, com a nota do currículo novo e as pendências da revisão", async () => {
    create
      .mockResolvedValueOnce(resposta({ analise, curriculo }))
      .mockResolvedValueOnce(
        resposta({
          problemas_corrigidos: ["Resumo sem cargo-alvo: incluí o cargo"],
          nota_final: 86,
          pendencias: ["Informe o número real de usuários"],
          curriculo: revisado,
        }),
      );

    const res = await postCv(requisicao("/api/cv", corpo));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(2);
    // A revisão avalia o currículo já reescrito, não o original.
    const pedidoRevisao = JSON.stringify(create.mock.calls[1][0].messages);
    expect(pedidoRevisao).toContain("Dev em formação");
    expect(json.curriculo.resumo).toBe("Desenvolvedora Frontend com React.");
    expect(json.analise).toMatchObject({
      nota: 50,
      nota_final: 86,
      problemas: ["Sigla sem nome por extenso"],
      melhorias_aplicadas: ["Escrevi a sigla por extenso", "Resumo sem cargo-alvo: incluí o cargo"],
      pendencias: ["Informe o número real de usuários"],
    });
  });

  it("recusa a revisão que remove experiências e, sem revisão válida, entrega a primeira versão", async () => {
    create
      .mockResolvedValueOnce(resposta({ analise, curriculo }))
      .mockResolvedValue(
        resposta({ nota_final: 95, curriculo: { ...revisado, experiencias: [] } }),
      );

    const res = await postCv(requisicao("/api/cv", corpo));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(3); // análise + 2 tentativas de revisão
    expect(json.curriculo.resumo).toBe("Dev em formação");
    expect(json.curriculo.experiencias).toHaveLength(1);
    expect(json.analise.nota_final).toBeNull();
    expect(json.analise.pendencias).toEqual(["Informe o número de usuários"]);
  });
});
