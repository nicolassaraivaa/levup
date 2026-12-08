import { renderToBuffer } from "@react-pdf/renderer";
import { NextRequest } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it, vi } from "vitest";
import { CurriculoDocument } from "@/lib/pdf/CurriculoDocument";
import { ESCALAS_PDF, contarPaginas, gerarPdfCurriculo } from "@/lib/pdf/gerarPdfCurriculo";
import type { CurriculoGerado } from "@/lib/types";

// RNF06: o PDF do currículo tem de ter texto de verdade (selecionável e
// legível por ATS), não uma imagem. A prova é extrair o texto do PDF gerado
// e encontrar nele cada informação do currículo, na ordem de leitura.

vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => ({ user: { id: "usuario-teste" }, erro: null }),
}));

const curriculo: CurriculoGerado = {
  nome: "Ana Conceição Souza",
  titulo: "Desenvolvedora Frontend Jr. | React & TypeScript",
  contato: {
    email: "ana.souza@exemplo.com",
    telefone: "(11) 98888-7777",
    localizacao: "São Paulo, SP",
    linkedin: "linkedin.com/in/anasouza",
    github: "github.com/anasouza",
  },
  resumo:
    "Estudante de Ciência da Computação com projetos em React e Node.js, focada em acessibilidade e performance.",
  experiencias: [
    {
      cargo: "Estagiária de Desenvolvimento",
      empresa: "Loja Exemplo",
      periodo: "2025 - atual",
      bullets: [
        "Reduzi o tempo de carregamento da vitrine em 30%",
        "Criei testes automatizados para o checkout",
      ],
    },
  ],
  formacao: [
    {
      curso: "Bacharelado em Ciência da Computação",
      instituicao: "Universidade Cruzeiro do Sul",
      periodo: "2023 - 2026",
    },
  ],
  habilidades: ["React", "TypeScript", "Node.js", "PostgreSQL"],
  idiomas: [{ idioma: "Inglês", nivel: "intermediário" }],
  palavras_chave_alinhadas: [],
};

async function textoDoPdf(pdf: Uint8Array) {
  const documento = await getDocumentProxy(pdf);
  const { text, totalPages } = await extractText(documento, { mergePages: true });
  return { texto: text.replace(/\s+/g, " "), paginas: totalPages };
}

describe("CurriculoDocument", () => {
  it("gera um PDF cujo texto pode ser extraído, com acentos e na ordem do currículo", async () => {
    const buffer = await renderToBuffer(CurriculoDocument({ curriculo }));
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");

    const { texto, paginas } = await textoDoPdf(new Uint8Array(buffer));
    expect(paginas).toBe(1);

    const trechos = [
      curriculo.nome,
      curriculo.titulo,
      curriculo.contato.email,
      curriculo.contato.telefone,
      curriculo.contato.localizacao,
      curriculo.contato.linkedin,
      curriculo.contato.github,
      curriculo.resumo,
      "EXPERIÊNCIA",
      "Estagiária de Desenvolvimento",
      "Loja Exemplo",
      "2025 - atual",
      ...curriculo.experiencias[0].bullets,
      "FORMAÇÃO",
      "Bacharelado em Ciência da Computação",
      "Universidade Cruzeiro do Sul",
      "HABILIDADES",
      ...curriculo.habilidades,
      "IDIOMAS",
      "Inglês — intermediário",
    ];

    let posicaoAnterior = -1;
    for (const trecho of trechos) {
      const posicao = texto.indexOf(trecho, posicaoAnterior + 1);
      expect(posicao, `"${trecho}" não está no texto do PDF (ou fora de ordem)`).toBeGreaterThan(
        posicaoAnterior,
      );
      posicaoAnterior = posicao;
    }
  });
});

describe("POST /api/cv/pdf", () => {
  it("devolve PDF com texto extraível mesmo para currículo antigo sem as listas", async () => {
    const { POST } = await import("@/app/api/cv/pdf/route");
    const antigo = {
      nome: "Ana Conceição Souza",
      resumo: "Currículo salvo antes da validação.",
      contato: { email: "ana.souza@exemplo.com" },
    };

    const res = await POST(
      new NextRequest("http://localhost/api/cv/pdf", {
        method: "POST",
        body: JSON.stringify({ curriculo: antigo }),
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain(
      "curriculo-ana-conceicao-souza.pdf",
    );
    const { texto } = await textoDoPdf(new Uint8Array(await res.arrayBuffer()));
    expect(texto).toContain("Ana Conceição Souza");
    expect(texto).toContain("Currículo salvo antes da validação.");
  });

  it("recusa currículo sem nome", async () => {
    const { POST } = await import("@/app/api/cv/pdf/route");

    const res = await POST(
      new NextRequest("http://localhost/api/cv/pdf", {
        method: "POST",
        body: JSON.stringify({ curriculo: { resumo: "x" } }),
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(res.status).toBe(400);
  });
});

// Currículo fictício do tamanho de um real com bastante experiência:
// no tamanho normal ele passa de uma página.
function curriculoLongo(experiencias: number): CurriculoGerado {
  return {
    ...curriculo,
    resumo: Array(4).fill(curriculo.resumo).join(" "),
    experiencias: Array.from({ length: experiencias }, (_, i) => ({
      cargo: `Desenvolvedora Full Stack ${i + 1}`,
      empresa: `Empresa Fictícia ${i + 1}`,
      periodo: `${2015 + i} - ${2016 + i}`,
      bullets: Array.from(
        { length: 4 },
        (_, j) =>
          `Entrega ${j + 1}: construí e mantive serviços em Node.js e React, com testes automatizados, revisão de código e melhoria de desempenho em produção.`,
      ),
    })),
    formacao: [...curriculo.formacao, ...curriculo.formacao],
    habilidades: Array.from({ length: 30 }, (_, i) => `Tecnologia ${i + 1}`),
    idiomas: [
      { idioma: "Inglês", nivel: "avançado" },
      { idioma: "Espanhol", nivel: "intermediário" },
    ],
  };
}

async function paginasPorUnpdf(pdf: Buffer) {
  return (await getDocumentProxy(new Uint8Array(pdf))).numPages;
}

describe("gerarPdfCurriculo (caber em uma página)", () => {
  it("mantém o tamanho normal quando o currículo já cabe", async () => {
    const { escala, paginas } = await gerarPdfCurriculo(curriculo);
    expect(escala).toBe(1);
    expect(paginas).toBe(1);
  });

  it("compacta um currículo longo até caber em uma página, com o texto inteiro", async () => {
    const longo = curriculoLongo(5);
    const normal = await renderToBuffer(CurriculoDocument({ curriculo: longo }));
    expect(await paginasPorUnpdf(normal)).toBeGreaterThan(1);

    const { pdf, escala, paginas } = await gerarPdfCurriculo(longo);
    expect(escala).toBeLessThan(1);
    expect(paginas).toBe(1);
    expect(await paginasPorUnpdf(pdf)).toBe(1);

    const { texto } = await textoDoPdf(new Uint8Array(pdf));
    for (const trecho of ["Empresa Fictícia 5", "Tecnologia 30", "Espanhol — intermediário"]) {
      expect(texto).toContain(trecho);
    }
  });

  it("conta as páginas igual a um leitor de PDF", async () => {
    const longo = curriculoLongo(12);
    const pdf = await renderToBuffer(CurriculoDocument({ curriculo: longo, escala: 1 }));
    expect(contarPaginas(pdf)).toBe(await paginasPorUnpdf(pdf));
    expect(contarPaginas(pdf)).toBeGreaterThan(1);
  });

  it("currículo enorme usa a menor escala e não corta as habilidades entre páginas", async () => {
    const enorme = curriculoLongo(12);
    const { pdf, escala, paginas } = await gerarPdfCurriculo(enorme);
    expect(escala).toBe(ESCALAS_PDF[ESCALAS_PDF.length - 1]);
    expect(paginas).toBeGreaterThan(1);

    // Todas as etiquetas de habilidade ficam na mesma página do título.
    const documento = await getDocumentProxy(new Uint8Array(pdf));
    const { text } = await extractText(documento, { mergePages: false });
    // O espaçamento entre letras do título sai como "H A B I L I DA D E S".
    const pagina = text.findIndex((t) => t.replace(/\s+/g, "").includes("HABILIDADES"));
    expect(pagina).toBeGreaterThanOrEqual(0);
    for (let i = 1; i <= 30; i++) expect(text[pagina]).toContain(`Tecnologia ${i}`);
  });
});
