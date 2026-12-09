import { gerarJson, REGRA_CONTEUDO_DO_CANDIDATO } from "@/lib/anthropic";
import { exigirUsuario } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import type {
  RespostaDiagnostico,
  ResultadoDiagnostico,
  TipoPerguntaDiagnostico,
} from "@/lib/types";
import {
  descreverStack,
  LINGUAGENS_CODIGO,
  MAX_CODIGO_INICIAL,
  NIVEL_LABEL,
  NOME_AREA,
  normalizarLinguagem,
  orientacaoDaArea,
} from "@/lib/diagnostico";
import { lerCorpo, validarEntradaDiagnostico } from "@/lib/validacaoEntrada";
import { perguntaValida } from "@/lib/validacaoIa";

interface PerguntaGerada {
  pergunta: string;
  linguagem?: string;
  codigo_inicial?: string;
}

/** Bloco de código em markdown, para o histórico e para a correção. */
function blocoCodigo(linguagem: string | undefined, codigo: string) {
  return "```" + (linguagem ?? "") + "\n" + codigo + "\n```";
}

/** Como a pergunta aparece no histórico enviado à IA (com o código, se houver). */
function perguntaNoHistorico(r: RespostaDiagnostico) {
  if (!r.tipo || r.tipo === "teorica" || !r.codigo_inicial) return r.pergunta;
  return `${r.pergunta}\n\n${blocoCodigo(r.linguagem, r.codigo_inicial)}`;
}

function respostaNoHistorico(r: RespostaDiagnostico) {
  if (!r.tipo || r.tipo === "teorica") return r.resposta;
  return blocoCodigo(r.linguagem, r.resposta);
}

const ROTULO_TIPO: Record<TipoPerguntaDiagnostico, string> = {
  teorica: "descritiva",
  codigo: "escrever código",
  completar: "completar código",
};

/** Instruções do exercício de código (o enunciado e o código vão em JSON). */
function instrucoesCodigo(tipo: "codigo" | "completar") {
  const comum = `- O enunciado ("pergunta") tem até 3 frases e diz exatamente o que o código deve fazer, com um exemplo de entrada e saída quando fizer sentido. Não inclua a solução.
- Use a linguagem da stack do candidato. Se a competência pedir outra linguagem (SQL para banco de dados, HTML ou CSS para marcação e estilo, Bash ou PowerShell para automação no Linux ou no Windows), use essa.
- "linguagem" é um destes valores: ${LINGUAGENS_CODIGO.join(", ")}.
- Em "codigo_inicial", use \\n para quebrar linha e indente o código como num editor.`;
  if (tipo === "completar") {
    return `Tipo do exercício: COMPLETAR CÓDIGO. Escreva em "codigo_inicial" um trecho curto (5 a 25 linhas) e realista, com UMA lacuna marcada por um comentário contendo "TODO" na sintaxe da linguagem (ex.: "// TODO: complete aqui"), que o candidato deve substituir pelo código que falta. O resto do trecho deve estar correto.
${comum}`;
  }
  return `Tipo do exercício: ESCREVER CÓDIGO. Peça uma função ou um trecho pequeno (a solução esperada tem até cerca de 20 linhas). Em "codigo_inicial", dê só o esqueleto (assinatura da função, classe vazia) ou deixe "" se não fizer sentido.
${comum}`;
}

export async function POST(req: NextRequest) {
  const { erro } = await exigirUsuario("diagnostico");
  if (erro) return erro;

  const entrada = validarEntradaDiagnostico(await lerCorpo(req));
  if (!entrada.ok) {
    return NextResponse.json({ error: entrada.erro }, { status: 400 });
  }
  const { area, nivel, stack, etapa, respostas, categoria, tipo } = entrada.dados;
  const stackTexto = descreverStack(stack);

  const nivelLabel = NIVEL_LABEL[nivel] ?? "júnior";
  const nomeArea = NOME_AREA[area];
  const orientacao = orientacaoDaArea(area);
  const blocoOrientacao = orientacao ? `\n${orientacao}\n` : "";

  try {
    if (etapa === "pergunta") {
      const gerarPergunta = (tipoPedido: TipoPerguntaDiagnostico) => {
        const ehCodigo = tipoPedido === "codigo" || tipoPedido === "completar";
        return gerarJson<PerguntaGerada>(
          {
            max_tokens: ehCodigo ? 1500 : 512,
            system: `Você é um avaliador técnico especializado em ${nomeArea}, entrevistando candidatos para vagas de nível ${nivelLabel}.
  ${blocoOrientacao}
  O candidato trabalha com: ${stackTexto}. Formule a pergunta nessa stack: use a linguagem, o framework e as ferramentas dela nos termos e exemplos. Se a competência não depender de tecnologia (ex.: Git, SQL, lógica), pergunte de forma geral.

  Sua tarefa é gerar UMA ${ehCodigo ? "questão prática de código" : "pergunta técnica"} sobre o tema: "${categoria}".

  Regras:
  - Calibre a dificuldade para o nível ${nivelLabel}: nem trivial demais, nem avançada demais para esse nível.
  - Foque em situações práticas do dia a dia de quem trabalha com "${categoria}".
  - Se esse tema já apareceu antes nesta sessão (veja o histórico), faça uma pergunta mais profunda ou um ângulo diferente do mesmo tema, nunca repita a mesma pergunta.
  - Seja direto e claro, uma única pergunta, sem explicações, sem numeração, sem mencionar o nome do tema.
  ${ehCodigo ? `\n${instrucoesCodigo(tipoPedido)}\n` : "- A pergunta tem no máximo 600 caracteres. Se precisar de um cenário (um alerta, um trecho de log), resuma-o em uma ou duas frases.\n"}
  Responda APENAS em JSON válido, sem markdown: ${
              ehCodigo
                ? `{ "pergunta": "o enunciado", "linguagem": "a linguagem", "codigo_inicial": "o código" }`
                : `{ "pergunta": "a pergunta" }`
            }

  ${REGRA_CONTEUDO_DO_CANDIDATO}`,
            messages: [
              ...respostas
                .map((r) => [
                  { role: "assistant" as const, content: perguntaNoHistorico(r) },
                  { role: "user" as const, content: respostaNoHistorico(r) },
                ])
                .flat(),
              {
                role: "user",
                content:
                  respostas.length === 0
                    ? `Inicie o diagnóstico técnico de ${nomeArea} (${stackTexto}) para nível ${nivelLabel}. Faça a primeira pergunta sobre "${categoria}".`
                    : `Faça a próxima pergunta, sobre "${categoria}".`,
              },
            ],
          },
          "Pergunta do diagnóstico",
          (d) => {
            if (!perguntaValida(d.pergunta)) return false;
            if (!ehCodigo) return true;
            // Aceita apelidos ("sh", "py", "c#"...) com o nome da lista.
            d.linguagem = normalizarLinguagem(d.linguagem);
            return (
              (LINGUAGENS_CODIGO as readonly string[]).includes(d.linguagem ?? "") &&
              typeof d.codigo_inicial === "string" &&
              d.codigo_inicial.length <= MAX_CODIGO_INICIAL &&
              (tipoPedido !== "completar" || /TODO/.test(d.codigo_inicial))
            );
          },
        );
      };

      // Se a questão de código não sair no formato certo nem na segunda
      // tentativa, troca por uma pergunta teórica da mesma competência: o
      // diagnóstico continua em vez de parar com erro no meio.
      const tipoPedido = tipo ?? "teorica";
      let tipoFinal = tipoPedido;
      let gerada: PerguntaGerada;
      try {
        gerada = await gerarPergunta(tipoPedido);
      } catch (erro) {
        if (tipoPedido === "teorica") throw erro;
        console.error(`Questão de código sobre "${categoria}" falhou; gerando pergunta teórica.`, erro);
        tipoFinal = "teorica";
        gerada = await gerarPergunta("teorica");
      }

      if (tipoFinal === "teorica") {
        return NextResponse.json({ pergunta: gerada.pergunta.trim(), categoria, tipo: "teorica" });
      }
      return NextResponse.json({
        pergunta: gerada.pergunta.trim(),
        categoria,
        tipo: tipoFinal,
        linguagem: gerada.linguagem,
        codigo_inicial: gerada.codigo_inicial,
      });
    }

    if (etapa === "resultado") {
      const resultado = await gerarJson<ResultadoDiagnostico>(
        {
          max_tokens: 3072,
          system: `Você é um avaliador técnico sênior especializado em ${nomeArea}, avaliando candidatos para vagas de nível ${nivelLabel} que trabalham com ${stackTexto}. Avalie as respostas pelas práticas dessa stack; nas recomendações, cite recursos e conceitos dela.
${blocoOrientacao}
Você recebeu um diagnóstico estruturado com ${respostas.length} perguntas. Algumas competências podem ter sido perguntadas mais de uma vez (isso acontece quando o candidato já mostrou fragilidade nesse tema em diagnósticos anteriores, e o sistema aprofunda a checagem). Avalie CADA resposta individualmente considerando o nível ${nivelLabel} como referência, e depois consolide o resultado geral.

Algumas perguntas são de código ("escrever código" ou "completar código"). Nelas, avalie se a solução resolve o enunciado (correção e casos de borda), a clareza e o uso idiomático da linguagem e da stack. O código não foi executado: raciocine sobre ele. Pequenos deslizes de sintaxe pesam menos que erros de lógica; em "completar código", avalie só o que o candidato escreveu no lugar do TODO e se o trecho ficou coerente.

Responda APENAS em JSON válido com essa estrutura exata:
{
  "score": número de 0 a 100 (média geral ponderada),
  "nivel_percebido": "estágio" | "júnior" | "pleno" | "sênior" (nível real demonstrado nas respostas, independente do nível alvo buscado),
  "categorias": [
    { "categoria": "nome da competência", "score": número de 0 a 100, "comentario": "uma frase objetiva sobre o desempenho nessa competência" }
  ] (uma entrada para cada competência DISTINTA perguntada; se uma competência apareceu mais de uma vez, consolide em uma única entrada com a média das notas e um comentário que reflita as duas respostas),
  "pontos_fortes": ["ponto 1", "ponto 2", "ponto 3"],
  "gaps": ["gap 1", "gap 2", "gap 3"],
  "recomendacoes": ["recomendação 1", "recomendação 2", "recomendação 3"],
  "proxima_acao": "uma frase recomendando o próximo passo concreto do candidato dentro da plataforma (ex: praticar entrevista, revisar tema X)",
  "resumo": "parágrafo resumindo o desempenho do candidato, mencionando se o nível percebido está alinhado ao nível alvo (${nivelLabel})"
}

${REGRA_CONTEUDO_DO_CANDIDATO}`,
          messages: [
            {
              role: "user",
              content: `Diagnóstico de ${nomeArea} (${stackTexto}) — nível alvo: ${nivelLabel}\n\n${respostas
                .map((r, i) => {
                  const tipoResposta = r.tipo ?? "teorica";
                  if (tipoResposta === "teorica") {
                    return `${i + 1}. [${r.categoria}] (${ROTULO_TIPO.teorica})\nPergunta: ${r.pergunta}\nResposta do candidato: ${r.resposta}`;
                  }
                  const fornecido = r.codigo_inicial
                    ? `\nCódigo fornecido na pergunta:\n${blocoCodigo(r.linguagem, r.codigo_inicial)}`
                    : "";
                  return `${i + 1}. [${r.categoria}] (${ROTULO_TIPO[tipoResposta]}, ${r.linguagem})\nEnunciado: ${r.pergunta}${fornecido}\nCódigo do candidato:\n${blocoCodigo(r.linguagem, r.resposta)}`;
                })
                .join("\n\n")}\n\nGere o relatório final.`,
            },
          ],
        },
        "Diagnóstico",
        (r) => typeof r.score === "number" && Array.isArray(r.categorias),
      );
      return NextResponse.json({ resultado });
    }

    return NextResponse.json({ error: "Etapa inválida" }, { status: 400 });
  } catch (error) {
    console.error("Erro na API de diagnóstico:", error);
    return NextResponse.json(
      {
        error:
          "Não foi possível gerar o diagnóstico. Tente novamente em instantes.",
      },
      { status: 502 },
    );
  }
}
