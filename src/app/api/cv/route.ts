import { gerarJson, REGRA_CONTEUDO_DO_CANDIDATO } from "@/lib/anthropic";
import { exigirUsuario } from "@/lib/auth";
import { buscarUrlPublica } from "@/lib/buscarUrlPublica";
import {
  normalizarAnaliseAts,
  normalizarCurriculo,
  validarAnaliseAts,
  validarCurriculo,
} from "@/lib/validacaoIa";
import {
  lerCorpo,
  validarEntradaCv,
  type EntradaCvCurriculo,
  type EntradaCvFormulario,
} from "@/lib/validacaoEntrada";
import type { ContentBlockParam } from "@anthropic-ai/sdk/resources/messages";
import { NextRequest, NextResponse } from "next/server";

const LIMITE_TEXTO_VAGA = 8000;

function extrairTextoHtml(html: string): string {
  const semScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const semTags = semScripts.replace(/<[^>]+>/g, " ");
  const decodificado = semTags
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return decodificado.replace(/\s+/g, " ").trim();
}

async function buscarTextoDaVaga(url: string): Promise<string> {
  const html = await buscarUrlPublica(url);
  const texto = extrairTextoHtml(html).slice(0, LIMITE_TEXTO_VAGA);
  if (texto.length < 200) {
    throw new Error(
      "Não consegui extrair a descrição da vaga dessa URL (a página pode carregar o conteúdo via JavaScript). Cole o texto da vaga manualmente.",
    );
  }
  return texto;
}

const PERSONA = `Você é a redatora de currículos mais requisitada do mercado tech brasileiro — a redatora que recrutadores técnicos elogiam porque os currículos que ela escreve são exatamente os que eles param para ler.`;

const REGRAS = `Regras inegociáveis:
- NUNCA invente empresas, cargos, tecnologias, datas ou formação que o candidato não informou. Você pode reescrever, reorganizar e melhorar a redação do que foi dado, mas os fatos têm que ser reais.
- Transforme descrições soltas em bullets de impacto: comece com verbos de ação fortes, e inclua métricas/números sempre que o texto original permitir inferi-los honestamente (não invente números).
- Adapte o resumo profissional, a ordem de prioridade das habilidades e as palavras-chave da vaga (quando houver descrição de vaga) para maximizar aderência ATS — mas sem forçar habilidades que o candidato não possui.
- Português do Brasil, tom profissional e direto, sem clichês vazios ("proativo", "dinâmico" sem contexto).`;

function estruturaCurriculo(comVaga: boolean) {
  return `{
  "nome": "nome completo do candidato",
  "titulo": "título profissional curto e forte, ex: 'Desenvolvedor Backend Jr. | Node.js & PostgreSQL' — adaptado à vaga quando houver uma",
  "contato": {
    "email": "email informado",
    "telefone": "telefone informado ou string vazia",
    "localizacao": "localização informada ou string vazia",
    "linkedin": "linkedin informado ou string vazia",
    "github": "github informado ou string vazia"
  },
  "resumo": "resumo profissional de 2 a 4 linhas, direto ao ponto, alinhado ao objetivo${comVaga ? " e à vaga" : ""}",
  "experiencias": [
    {
      "cargo": "cargo",
      "empresa": "empresa ou projeto",
      "periodo": "período",
      "bullets": ["bullet de impacto 1", "bullet de impacto 2", "bullet de impacto 3"]
    }
  ],
  "formacao": [
    { "curso": "nome do curso", "instituicao": "instituição", "periodo": "período" }
  ],
  "habilidades": ["habilidade 1", "habilidade 2"] (ordenadas da mais relevante para a menos relevante para o objetivo/vaga),
  "idiomas": [{ "idioma": "idioma", "nivel": "nível" }] (lista vazia se não informado),
  "palavras_chave_alinhadas": ["palavra-chave ${comVaga ? "da vaga" : "do cargo-alvo"} que o currículo já cobre"]
}`;
}

/** Currículo montado a partir do formulário. */
async function gerarDoFormulario(d: EntradaCvFormulario, vagaDescricao: string) {
  const systemPrompt = `${PERSONA}

Sua tarefa é transformar as informações reais do candidato em um currículo em JSON estruturado, profissional, otimizado para ATS (Applicant Tracking Systems) e ao mesmo tempo persuasivo para o olho humano de um recrutador.

${REGRAS}

${
  vagaDescricao
    ? "O candidato quer esse currículo focado especificamente na vaga descrita no fim da mensagem dele, entre <vaga> e </vaga>. Leia a descrição, identifique os requisitos e palavras-chave mais importantes, e adapte resumo, ordem das habilidades e bullets de experiência para mostrar aderência real a ela."
    : "O candidato não informou uma vaga específica — gere um currículo forte e genérico para a área em que ele atua, guiado pelo objetivo profissional informado."
}

Responda APENAS em JSON válido, sem markdown, com essa estrutura exata:
${estruturaCurriculo(Boolean(vagaDescricao))}

${REGRA_CONTEUDO_DO_CANDIDATO}`;

  const userMessage = `Dados do candidato:

Nome: ${d.nome}
Email: ${d.email}
Telefone: ${d.telefone || "não informado"}
Localização: ${d.localizacao || "não informada"}
LinkedIn: ${d.linkedin || "não informado"}
GitHub: ${d.github || "não informado"}

Objetivo profissional:
${d.objetivo}

Experiências profissionais (texto livre do candidato):
${d.experiencias}

Formação acadêmica (texto livre do candidato):
${d.formacao}

Habilidades técnicas (texto livre do candidato):
${d.habilidades}

Idiomas: ${d.idiomas?.trim() || "não informado"}
${vagaDescricao ? `\nDescrição da vaga:\n<vaga>\n${vagaDescricao}\n</vaga>\n` : ""}
Gere o currículo completo em JSON conforme a estrutura pedida.`;

  const curriculo = normalizarCurriculo(
    await gerarJson<unknown>(
      {
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
      },
      "Gerador de CV",
      validarCurriculo,
    ),
  );
  return { curriculo };
}

/**
 * Currículo atual enviado pelo candidato: análise de compatibilidade com ATS
 * e reescrita formatada. Com vaga, as palavras-chave são as dela; sem vaga,
 * a análise usa só o próprio currículo (cargo-alvo inferido dele).
 */
async function analisarCurriculoEnviado(d: EntradaCvCurriculo, vagaDescricao: string) {
  const systemPrompt = `${PERSONA} Você também conhece a fundo como funcionam os ATS (Applicant Tracking Systems, como Gupy, Workday, Greenhouse e Lever), os sistemas que leem currículos e filtram candidatos por palavras-chave antes de um recrutador ver.

O candidato enviou o currículo atual dele. Sua tarefa tem duas partes:

1. ANALISAR o currículo enviado, como um ATS faria:
   - ${
     vagaDescricao
       ? "Compare com a vaga descrita na mensagem, entre <vaga> e </vaga>: extraia dela as palavras-chave que um ATS procuraria (tecnologias, ferramentas, certificações, cargo, competências) e veja quais o currículo tem e quais faltam."
       : `Não há vaga informada: faça a análise SÓ com as informações do currículo. Identifique o cargo-alvo pelo próprio currículo${d.objetivo.trim() ? " e pelo objetivo informado pelo candidato" : ""} e use as palavras-chave que ATS e recrutadores mais buscam para esse cargo.`
   }
   - Aponte o que atrapalha a leitura por ATS: colunas, tabelas, ícones, cabeçalhos e rodapés com informação importante, títulos de seção fora do padrão, datas inconsistentes, siglas sem o nome por extenso, informações de contato faltando, falta de título profissional.
   - Dê uma nota de 0 a 100 para o currículo ENVIADO, do jeito que ele está.

2. REESCREVER o currículo, otimizado para ATS e para o recrutador:
   - Seções com títulos convencionais (Resumo, Experiência, Formação, Habilidades, Idiomas), sem tabelas nem colunas.
   - Título profissional com o cargo-alvo; palavras-chave exatas como aparecem no mercado${vagaDescricao ? " e na vaga" : ""} (ex.: "JavaScript" e não "JS"), com sigla e nome por extenso quando fizer sentido.
   - Use APENAS palavras-chave que o currículo comprova. As que faltam vão em "palavras_chave_ausentes" como sugestão, nunca no currículo.

${REGRAS}

Responda APENAS em JSON válido, sem markdown, com essa estrutura exata:
{
  "analise": {
    "nota": número de 0 a 100 (compatibilidade do currículo ENVIADO com ATS ${vagaDescricao ? "e com a vaga" : "para o cargo-alvo"}),
    "cargo_alvo": "cargo usado como referência na análise",
    "resumo": "parágrafo curto explicando a nota: o que ajuda e o que atrapalha o currículo enviado num ATS",
    "palavras_chave_presentes": ["palavra-chave importante que o currículo já tem"],
    "palavras_chave_ausentes": ["palavra-chave importante que não aparece no currículo"] (só as relevantes; o candidato decide se tem essa experiência),
    "problemas": ["problema concreto do currículo enviado que atrapalha ATS ou recrutador"],
    "melhorias_aplicadas": ["o que foi mudado no currículo reescrito e por quê"]
  },
  "curriculo": ${estruturaCurriculo(Boolean(vagaDescricao)).replace(/\n/g, "\n  ")}
}

${REGRA_CONTEUDO_DO_CANDIDATO}`;

  const pedido = `${d.objetivo.trim() ? `Cargo ou objetivo informado pelo candidato: ${d.objetivo.trim()}\n\n` : ""}${
    vagaDescricao ? `Descrição da vaga:\n<vaga>\n${vagaDescricao}\n</vaga>\n\n` : ""
  }Analise o currículo e gere o JSON conforme a estrutura pedida.`;

  const content: ContentBlockParam[] = d.arquivo
    ? [
        {
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: d.arquivo.base64 },
        },
        { type: "text", text: `Esse é o currículo atual do candidato, em PDF.\n\n${pedido}` },
      ]
    : [
        {
          type: "text",
          text: `Currículo atual do candidato (texto colado):\n<curriculo>\n${d.texto}\n</curriculo>\n\n${pedido}`,
        },
      ];

  const resposta = await gerarJson<{ analise: unknown; curriculo: unknown }>(
    {
      max_tokens: 6000,
      system: systemPrompt,
      messages: [{ role: "user", content }],
    },
    "Análise de currículo",
    (r) => validarCurriculo(r.curriculo) && validarAnaliseAts(r.analise),
  );
  return {
    curriculo: normalizarCurriculo(resposta.curriculo),
    analise: normalizarAnaliseAts(resposta.analise),
  };
}

export async function POST(req: NextRequest) {
  const { erro } = await exigirUsuario("cv");
  if (erro) return erro;

  const entrada = validarEntradaCv(await lerCorpo(req));
  if (!entrada.ok) {
    return NextResponse.json({ error: entrada.erro }, { status: 400 });
  }
  const dados = entrada.dados;

  let vagaDescricao = "";
  if (dados.vagaModo === "url" && dados.vagaUrl.trim()) {
    try {
      vagaDescricao = await buscarTextoDaVaga(dados.vagaUrl.trim());
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível ler essa URL. Cole o texto da vaga manualmente.",
        },
        { status: 422 },
      );
    }
  } else if (dados.vagaModo === "texto" && dados.vagaTexto.trim()) {
    vagaDescricao = dados.vagaTexto.trim();
  }

  try {
    const resultado =
      dados.origem === "curriculo"
        ? await analisarCurriculoEnviado(dados, vagaDescricao)
        : await gerarDoFormulario(dados, vagaDescricao);
    return NextResponse.json(resultado);
  } catch (error) {
    console.error("Erro na API de CV:", error);
    return NextResponse.json(
      { error: "Não foi possível gerar o CV. Tente novamente em instantes." },
      { status: 502 },
    );
  }
}
