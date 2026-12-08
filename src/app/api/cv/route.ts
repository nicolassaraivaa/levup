import { gerarJson, REGRA_CONTEUDO_DO_CANDIDATO } from "@/lib/anthropic";
import { exigirUsuario } from "@/lib/auth";
import { buscarUrlPublica } from "@/lib/buscarUrlPublica";
import {
  normalizarAnaliseAts,
  normalizarCurriculo,
  validarAnaliseAts,
  validarCurriculo,
  validarRevisaoCurriculo,
} from "@/lib/validacaoIa";
import type { AnaliseAts, CurriculoGerado } from "@/lib/types";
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

const ESPECIALISTA_ATS = `Você também conhece a fundo como funcionam os ATS (Applicant Tracking Systems, como Gupy, Workday, Greenhouse e Lever), os sistemas que leem currículos e filtram candidatos por palavras-chave antes de um recrutador ver.`;

// Os mesmos critérios valem para avaliar o currículo enviado, para escrever o
// novo e para a revisão final. Assim, o currículo gerado, se for enviado de
// novo para análise, não volta com os problemas que a reescrita já devia
// ter resolvido.
const CRITERIOS_ATS = `Critérios de um currículo pronto para ATS e recrutador:
1. Coluna única, sem tabelas, ícones ou gráficos; contato (e-mail, telefone, cidade, LinkedIn) no corpo do texto.
2. Seções com títulos convencionais: Resumo, Experiência, Formação, Habilidades, Idiomas.
3. Título profissional com o cargo-alvo.
4. Palavras-chave com o nome usado no mercado ("JavaScript", não "JS"). Sigla que o ATS também busca pelo nome completo aparece por extenso uma vez no currículo (ex.: "Amazon Web Services (AWS)", "Integração e Entrega Contínuas (CI/CD)"). Siglas que já são o nome de mercado (HTML, CSS, SQL, PHP, API) ficam como estão.
5. Datas em um único formato no currículo inteiro: "mmm/aaaa – mmm/aaaa", com o mês abreviado em minúsculas (ex.: "jan/2022 – atual"); só o ano quando o mês não foi informado.
6. Cada bullet começa com verbo de ação no passado e mostra o resultado ou o impacto que o candidato informou, com os números dele. Sem repetir o mesmo bullet em experiências diferentes.
7. Resumo de 2 a 4 linhas com o cargo-alvo, as principais tecnologias e o resultado concreto mais forte do currículo (pode repetir um número que também está num bullet).
8. Nenhuma expressão genérica sem fato que a sustente, em nenhuma seção: "proativo", "dinâmico", "apaixonado por tecnologia", "foco em qualidade", "foco em desempenho", "orientado a resultados", "trabalho em equipe".
9. Habilidades só técnicas, comprovadas pelo currículo e sem duplicatas, nesta ordem: linguagens e frameworks centrais do cargo-alvo, depois bancos de dados, depois nuvem, DevOps e ferramentas. Metodologias (Scrum, Kanban) ficam nos bullets, não em Habilidades.

Como avaliar:
- Aponte só problemas concretos, que um ATS ou um recrutador de fato penalizariam. Não aponte preferência de estilo nem hipóteses ("pode ser que algum ATS...").
- Separe dois tipos de ponto fraco:
  - "problemas": o que dá para corrigir reescrevendo com as informações que já estão no currículo (formato, redação, ordem, siglas, datas, palavras-chave já comprovadas).
  - "pendencias": o que só o candidato pode resolver, porque falta informação (números de resultado, contexto da empresa ou do produto, datas ausentes, tecnologias que ele talvez domine mas não citou). Escreva como orientação direta ao candidato.
  - Um ponto fraco vai em só uma das listas. Se corrigir depende de informação que o candidato não deu (ex.: um número vago, um bullet sem resultado informado), é pendência, não problema.
- Se não houver nada a apontar, devolva a lista vazia. Um currículo que cumpre todos os critérios e não tem pendências recebe 90 ou mais.`;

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
  const systemPrompt = `${PERSONA} ${ESPECIALISTA_ATS}

${CRITERIOS_ATS}

O candidato enviou o currículo atual dele. Sua tarefa tem duas partes:

1. ANALISAR o currículo enviado, como um ATS faria:
   - ${
     vagaDescricao
       ? "Compare com a vaga descrita na mensagem, entre <vaga> e </vaga>: extraia dela as palavras-chave que um ATS procuraria (tecnologias, ferramentas, certificações, cargo, competências) e veja quais o currículo tem e quais faltam."
       : `Não há vaga informada: faça a análise SÓ com as informações do currículo. Identifique o cargo-alvo pelo próprio currículo${d.objetivo.trim() ? " e pelo objetivo informado pelo candidato" : ""} e use as palavras-chave que ATS e recrutadores mais buscam para esse cargo.`
   }
   - Avalie o currículo pelos critérios acima, incluindo o que atrapalha a leitura por ATS (colunas, tabelas, ícones, cabeçalhos e rodapés com informação importante).
   - Dê uma nota de 0 a 100 para o currículo ENVIADO, do jeito que ele está.

2. REESCREVER o currículo cumprindo TODOS os critérios acima:
   - Cada item de "problemas" tem de estar resolvido no currículo reescrito, e "melhorias_aplicadas" diz como cada um foi resolvido.
   - Palavras-chave exatas como aparecem no mercado${vagaDescricao ? " e na vaga" : ""}. Use APENAS as que o currículo comprova. As que faltam vão em "palavras_chave_ausentes" como sugestão, nunca no currículo.

${REGRAS}

Responda APENAS em JSON válido, sem markdown, com essa estrutura exata:
{
  "analise": {
    "nota": número de 0 a 100 (compatibilidade do currículo ENVIADO com ATS ${vagaDescricao ? "e com a vaga" : "para o cargo-alvo"}),
    "cargo_alvo": "cargo usado como referência na análise",
    "resumo": "parágrafo curto explicando a nota: o que ajuda e o que atrapalha o currículo enviado num ATS",
    "palavras_chave_presentes": ["palavra-chave importante que o currículo já tem"],
    "palavras_chave_ausentes": ["palavra-chave importante que não aparece no currículo"] (só as relevantes; o candidato decide se tem essa experiência),
    "problemas": ["problema concreto do currículo enviado que a reescrita corrige"],
    "melhorias_aplicadas": ["o que foi mudado no currículo reescrito e por quê"],
    "pendencias": ["o que só o candidato pode resolver, como orientação direta a ele"]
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
  const curriculo = normalizarCurriculo(resposta.curriculo);
  const analise = normalizarAnaliseAts(resposta.analise);
  return revisarCurriculo(curriculo, analise, vagaDescricao);
}

/**
 * Revisão final: avalia o currículo reescrito como se o candidato o enviasse
 * para análise, com os mesmos critérios, e corrige o que ainda tiver
 * sobrado. Dá a nota do currículo novo. Se a revisão falhar, devolve o
 * currículo da primeira etapa (sem nota final), em vez de perder o trabalho.
 */
async function revisarCurriculo(
  curriculo: CurriculoGerado,
  analise: AnaliseAts,
  vagaDescricao: string,
): Promise<{ curriculo: CurriculoGerado; analise: AnaliseAts }> {
  const systemPrompt = `${PERSONA} ${ESPECIALISTA_ATS}

${CRITERIOS_ATS}

Você recebe um currículo já reescrito, em JSON, entre <curriculo> e </curriculo>. Faça a revisão final antes de ele ser entregue ao candidato:
1. Avalie esse currículo pelos critérios acima, exatamente como avaliaria se o candidato o enviasse para análise${vagaDescricao ? ", comparando com a vaga descrita entre <vaga> e </vaga>" : ` (cargo-alvo: ${analise.cargo_alvo || "o do próprio currículo"})`}.
2. Corrija no currículo todos os problemas que encontrar e liste cada um em "problemas_corrigidos". Se não houver nenhum, devolva o currículo igual e a lista vazia.
3. Dê a nota de 0 a 100 do currículo JÁ CORRIGIDO e liste as pendências (o que só o candidato pode resolver).

${REGRAS}
- Mantenha nome, contato, empresas, cargos, períodos e cursos. Não junte, não remova e não acrescente experiências nem formações.

Responda APENAS em JSON válido, sem markdown, com essa estrutura exata:
{
  "problemas_corrigidos": ["problema encontrado e como foi corrigido"],
  "nota_final": número de 0 a 100 (do currículo corrigido),
  "pendencias": ["o que só o candidato pode resolver, como orientação direta a ele"],
  "curriculo": ${estruturaCurriculo(Boolean(vagaDescricao)).replace(/\n/g, "\n  ")}
}

${REGRA_CONTEUDO_DO_CANDIDATO}`;

  const userMessage = `${vagaDescricao ? `Descrição da vaga:\n<vaga>\n${vagaDescricao}\n</vaga>\n\n` : ""}Currículo reescrito:
<curriculo>
${JSON.stringify(curriculo, null, 2)}
</curriculo>

Faça a revisão final e gere o JSON conforme a estrutura pedida.`;

  try {
    const revisao = await gerarJson<{
      problemas_corrigidos?: unknown;
      nota_final: number;
      pendencias?: unknown;
      curriculo: unknown;
    }>(
      {
        max_tokens: 5000,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
      },
      "Revisão de currículo",
      (r) => validarRevisaoCurriculo(r, curriculo),
    );
    const corrigidos = normalizarAnaliseAts({ melhorias_aplicadas: revisao.problemas_corrigidos })
      .melhorias_aplicadas;
    return {
      curriculo: normalizarCurriculo(revisao.curriculo),
      analise: normalizarAnaliseAts({
        ...analise,
        melhorias_aplicadas: [...analise.melhorias_aplicadas, ...corrigidos],
        pendencias: revisao.pendencias,
        nota_final: revisao.nota_final,
      }),
    };
  } catch (error) {
    console.error("Revisão do currículo falhou; entregando a primeira versão:", error);
    return { curriculo, analise };
  }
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
