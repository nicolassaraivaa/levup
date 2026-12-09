import type { TipoPerguntaDiagnostico } from "@/lib/types";

export type AreaDiagnostico =
  | "frontend"
  | "backend"
  | "fullstack"
  | "mobile"
  | "dados"
  | "ciberseguranca";

/** Nome da área para telas e prompts ("fullstack" → "Full Stack"). */
export const NOME_AREA: Record<AreaDiagnostico, string> = {
  frontend: "Frontend",
  backend: "Backend",
  fullstack: "Full Stack",
  mobile: "Mobile",
  dados: "Dados",
  ciberseguranca: "Cibersegurança",
};

/** Nome de uma área salva no histórico (devolve o texto como veio se não for conhecida). */
export function nomeArea(area: string): string {
  return NOME_AREA[area as AreaDiagnostico] ?? area;
}

/** Como chamar quem atua na área, nos prompts. */
export function profissionalDaArea(area: AreaDiagnostico): string {
  return area === "ciberseguranca"
    ? "profissionais de Cibersegurança"
    : `desenvolvedores de ${NOME_AREA[area]}`;
}

/**
 * Orientação extra da área para os prompts de pergunta e avaliação.
 * Em Cibersegurança, a stack é a frente de atuação (SOC, pentest, AppSec...)
 * mais as ferramentas, e os exercícios de código são sempre defensivos.
 */
export function orientacaoDaArea(area: AreaDiagnostico): string {
  if (area !== "ciberseguranca") return "";
  return `Orientação da área de Cibersegurança:
- A "stack" do candidato são as áreas de cibersegurança em que ele atua. Aborde cada tema pelo ângulo dessas áreas e traga as ferramentas típicas de cada uma quando fizer sentido (ex.: SIEM como Splunk ou Microsoft Sentinel no SOC; Wireshark e Nmap em Network Security e Pentest; Burp Suite em Pentest e AppSec; CyberArk em PAM; Microsoft Purview em DLP; CrowdStrike ou Microsoft Defender em Endpoint).
- Ângulo de cada área: SOC, detecção, triagem de alertas e resposta; Pentest, metodologia, evidências e relatório; AppSec, código seguro e correção; Cloud Security, configuração, identidades e logs na nuvem; Network Security, segmentação, firewalls, IDS/IPS e VPN; IAM, ciclo de vida de identidades, SSO, MFA e revisão de acessos; PAM, contas privilegiadas, cofre de senhas e sessões; Data Security / DLP, classificação, políticas de DLP e prevenção de vazamento; Endpoint Security, EDR, hardening e resposta no host; Segurança de IA, prompt injection, vazamento de dados em LLMs e governança de IA; Threat Intelligence, IOCs, TTPs e uso de inteligência na defesa; GRC, risco, controles, auditoria e normas.
- Prefira cenários do dia a dia: um alerta no SIEM, um trecho de log, uma requisição HTTP suspeita, uma configuração insegura, um achado de pentest para priorizar.
- Exercícios de código são sempre defensivos ou de análise: ler logs e detectar um padrão (ex.: força bruta), corrigir código vulnerável, validar entrada, calcular e comparar hashes, automatizar uma verificação. Nunca peça exploit funcional, malware, evasão de defesas nem ataque a sistemas reais.
- Use os nomes oficiais: MITRE ATT&CK, OWASP Top 10, NIST CSF, ISO/IEC 27001, LGPD, CVE e CVSS.`;
}
export type NivelAlvo = "estagio" | "junior" | "pleno";

export const NIVEL_LABEL: Record<NivelAlvo, string> = {
  estagio: "estágio",
  junior: "júnior",
  pleno: "pleno",
};

// Pool de competências por área. É maior que MINIMO_PERGUNTAS de propósito:
// isso dá espaço pra montarPlanoCategorias priorizar pontos fracos e ainda
// assim variar o que é perguntado de uma sessão pra outra.
//
// As competências são conceitos, não tecnologias: "Framework web: rotas e
// middlewares" vale para Express, Spring Boot, Django ou ASP.NET. A stack que o
// candidato escolhe (STACKS) vai junto para a IA, que formula a pergunta nela.
// Assim o histórico de uma competência continua valendo se ele trocar de stack.
export const CATEGORIAS: Record<AreaDiagnostico, string[]> = {
  frontend: [
    "HTML semântico e acessibilidade",
    "Formulários e validação",
    "CSS: box model e layout",
    "Flexbox e Grid",
    "Responsividade e media queries",
    "Fundamentos de JavaScript/TypeScript",
    "Funções, closures e escopo",
    "Assincronismo: promises e async/await",
    "Manipulação do DOM e eventos",
    "Framework: componentes e props",
    "Framework: estado local e ciclo de vida",
    "Framework: reatividade e otimização de renderização",
    "Gerenciamento de estado global",
    "Performance no frontend",
    "Testes de componentes",
    "Git e fluxo de trabalho colaborativo",
  ],
  backend: [
    "Lógica de programação e estruturas de dados",
    "Complexidade e algoritmos básicos",
    "Fundamentos da linguagem do backend",
    "Concorrência e execução assíncrona",
    "Framework web: rotas e middlewares",
    "Design de APIs REST",
    "Validação e tratamento de erros em APIs",
    "Banco de dados relacional: modelagem",
    "SQL: queries e joins",
    "ORMs e migrations",
    "Autenticação (sessões, JWT)",
    "Autorização e controle de acesso",
    "Segurança de aplicações",
    "Cache e performance de APIs",
    "Testes automatizados",
    "Git e fluxo de trabalho colaborativo",
  ],
  fullstack: [
    "Fundamentos das linguagens da stack",
    "Assincronismo e concorrência",
    "Frontend: componentes e props",
    "Frontend: estado e ciclo de vida",
    "Gerenciamento de estado no frontend",
    "Backend: framework web, rotas e middlewares",
    "Design de APIs REST",
    "Banco de dados e modelagem",
    "Autenticação ponta a ponta",
    "Segurança de aplicações",
    "Integração frontend-backend",
    "Performance no frontend",
    "Performance e escalabilidade no backend",
    "Arquitetura e boas práticas",
    "Testes automatizados",
    "Git e fluxo de trabalho colaborativo",
  ],
  mobile: [
    "Fundamentos da linguagem do app",
    "Assincronismo e chamadas de API",
    "Componentes, widgets e composição de telas",
    "Ciclo de vida de telas e componentes",
    "Navegação entre telas",
    "Gerenciamento de estado mobile",
    "Consumo de APIs e tratamento de erros",
    "Armazenamento local e persistência",
    "UI responsiva e adaptação de telas",
    "Permissões e recursos nativos",
    "Performance e otimização mobile",
    "Notificações push",
    "Publicação nas lojas (build, versionamento)",
    "Testes em aplicações mobile",
    "Boas práticas e organização de código",
    "Git e fluxo de trabalho colaborativo",
  ],
  dados: [
    "SQL: consultas, joins e agregações",
    "SQL avançado: window functions e CTEs",
    "Modelagem de dados e normalização",
    "Manipulação de dados na linguagem de análise",
    "Limpeza e tratamento de dados",
    "Estatística descritiva",
    "Probabilidade e inferência estatística",
    "Visualização de dados e dashboards",
    "ETL e pipelines de dados",
    "Data warehouse e modelagem dimensional",
    "Ferramentas de BI e camada semântica",
    "Fundamentos de machine learning",
    "Avaliação de modelos e métricas",
    "Qualidade e governança de dados",
    "Comunicação de insights para o negócio",
    "Git e fluxo de trabalho colaborativo",
  ],
  ciberseguranca: [
    "Fundamentos: tríade CIA, ameaças, vulnerabilidades e risco",
    "Redes: TCP/IP, portas, protocolos e firewalls",
    "Linux: permissões, processos, serviços e logs",
    "Windows e Active Directory",
    "Criptografia: hashing, cifras simétricas e assimétricas, TLS",
    "Identidade e acesso: autenticação, MFA e privilégio mínimo",
    "Segurança de aplicações web: OWASP Top 10",
    "Análise de logs e detecção de ameaças",
    "SIEM: alertas, correlação e regras de detecção",
    "Resposta a incidentes e forense básica",
    "Testes de invasão: metodologia, reconhecimento e relatório",
    "Gestão de vulnerabilidades: CVE, CVSS, priorização e patches",
    "Hardening de sistemas e serviços",
    "Segurança em nuvem e modelo de responsabilidade compartilhada",
    "Scripting para automação de segurança",
    "Frameworks e normas: MITRE ATT&CK, NIST CSF, ISO 27001 e LGPD",
    "Engenharia social, phishing e conscientização",
    "Acesso privilegiado: cofre de senhas, sessões e acesso just-in-time",
    "Proteção de dados: classificação, DLP e criptografia em repouso",
    "Segurança de endpoints: EDR, antimalware e controle de aplicações",
    "Inteligência de ameaças: IOCs, TTPs e fontes de inteligência",
    "Segurança de IA: prompt injection, vazamento de dados e uso seguro de LLMs",
  ],
};

// Competências que mudaram de nome quando deixaram de citar uma tecnologia.
// Diagnósticos antigos são lidos com o nome novo, para o histórico continuar
// priorizando os pontos fracos de quem já usava o LevUp.
const NOMES_ANTIGOS: Record<string, string> = {
  "Formulários e validação HTML": "Formulários e validação",
  "Fundamentos de JavaScript": "Fundamentos de JavaScript/TypeScript",
  "Funções, closures e contexto (this)": "Funções, closures e escopo",
  "Assincronismo: callbacks, promises, async/await": "Assincronismo: promises e async/await",
  "React: componentes e props": "Framework: componentes e props",
  "React: hooks de estado (useState/useEffect)": "Framework: estado local e ciclo de vida",
  "React: hooks avançados (useMemo/useCallback/useRef)":
    "Framework: reatividade e otimização de renderização",
  "Node.js: event loop e módulos": "Concorrência e execução assíncrona",
  "Express: rotas e middlewares": "Framework web: rotas e middlewares",
  "Arquitetura e boas práticas de código": "Arquitetura e boas práticas",
  "Frontend: React componentes e props": "Frontend: componentes e props",
  "Frontend: hooks de estado": "Frontend: estado e ciclo de vida",
  "Backend: Node.js e Express": "Backend: framework web, rotas e middlewares",
  "React Native: componentes e props": "Componentes, widgets e composição de telas",
  "React Native: hooks e ciclo de vida": "Ciclo de vida de telas e componentes",
  "Python para dados: Pandas e NumPy": "Manipulação de dados na linguagem de análise",
  "Ferramentas de BI (Power BI, Looker, Metabase)": "Ferramentas de BI e camada semântica",
};

/** Nome atual de uma competência (traduz nomes de versões anteriores). */
export function nomeAtualCategoria(categoria: string): string {
  return NOMES_ANTIGOS[categoria] ?? categoria;
}

/** Tecnologias sugeridas por área; o candidato marca as que usa. */
export const STACKS: Record<AreaDiagnostico, string[]> = {
  frontend: ["React", "Vue", "Angular", "Svelte", "Next.js", "TypeScript"],
  backend: [
    "Node.js",
    "Java (Spring Boot)",
    "Python (Django/FastAPI)",
    "C# (.NET)",
    "Go",
    "PHP (Laravel)",
    "Ruby (Rails)",
    "Kotlin",
  ],
  fullstack: [
    "React",
    "Vue",
    "Angular",
    "Next.js",
    "Node.js",
    "Java (Spring Boot)",
    "Python (Django/FastAPI)",
    "C# (.NET)",
    "PHP (Laravel)",
  ],
  mobile: [
    "React Native",
    "Flutter (Dart)",
    "Kotlin (Android nativo)",
    "Swift (iOS nativo)",
    "Ionic",
  ],
  dados: ["Python (Pandas)", "SQL", "R", "Spark", "Power BI", "Tableau", "Excel"],
  // Em Cibersegurança, a "stack" são as áreas de atuação. As ferramentas
  // (SIEM, Wireshark, Burp...) vêm junto de cada área nas perguntas.
  ciberseguranca: [
    "SOC / Blue Team",
    "Pentest / Red Team",
    "AppSec / DevSecOps",
    "Cloud Security",
    "Network Security",
    "IAM (Identidade e Acesso)",
    "PAM (Acesso Privilegiado)",
    "Data Security / DLP",
    "Endpoint Security (EDR)",
    "Segurança de IA",
    "Threat Intelligence",
    "GRC e Compliance",
  ],
};

const C = {
  fundamentos: "Fundamentos: tríade CIA, ameaças, vulnerabilidades e risco",
  redes: "Redes: TCP/IP, portas, protocolos e firewalls",
  linux: "Linux: permissões, processos, serviços e logs",
  windows: "Windows e Active Directory",
  cripto: "Criptografia: hashing, cifras simétricas e assimétricas, TLS",
  iam: "Identidade e acesso: autenticação, MFA e privilégio mínimo",
  owasp: "Segurança de aplicações web: OWASP Top 10",
  logs: "Análise de logs e detecção de ameaças",
  siem: "SIEM: alertas, correlação e regras de detecção",
  incidentes: "Resposta a incidentes e forense básica",
  pentest: "Testes de invasão: metodologia, reconhecimento e relatório",
  vulns: "Gestão de vulnerabilidades: CVE, CVSS, priorização e patches",
  hardening: "Hardening de sistemas e serviços",
  nuvem: "Segurança em nuvem e modelo de responsabilidade compartilhada",
  scripting: "Scripting para automação de segurança",
  normas: "Frameworks e normas: MITRE ATT&CK, NIST CSF, ISO 27001 e LGPD",
  engSocial: "Engenharia social, phishing e conscientização",
  pam: "Acesso privilegiado: cofre de senhas, sessões e acesso just-in-time",
  dados: "Proteção de dados: classificação, DLP e criptografia em repouso",
  endpoint: "Segurança de endpoints: EDR, antimalware e controle de aplicações",
  intel: "Inteligência de ameaças: IOCs, TTPs e fontes de inteligência",
  ia: "Segurança de IA: prompt injection, vazamento de dados e uso seguro de LLMs",
} as const;

/**
 * Competências de cada área de Cibersegurança, da mais para a menos central.
 * As áreas escolhidas pelo candidato vão para o começo do plano do
 * diagnóstico e da entrevista; o resto do pool completa as perguntas.
 */
export const COMPETENCIAS_POR_AREA_CYBER: Record<string, string[]> = {
  "SOC / Blue Team": [C.logs, C.siem, C.incidentes, C.intel, C.endpoint, C.redes, C.windows],
  "Pentest / Red Team": [C.pentest, C.owasp, C.redes, C.vulns, C.linux, C.windows, C.engSocial],
  "AppSec / DevSecOps": [C.owasp, C.vulns, C.cripto, C.iam, C.scripting, C.ia],
  "Cloud Security": [C.nuvem, C.iam, C.hardening, C.dados, C.cripto, C.logs],
  "Network Security": [C.redes, C.hardening, C.siem, C.logs, C.cripto],
  "IAM (Identidade e Acesso)": [C.iam, C.pam, C.windows, C.nuvem, C.cripto],
  "PAM (Acesso Privilegiado)": [C.pam, C.iam, C.windows, C.linux, C.logs],
  "Data Security / DLP": [C.dados, C.cripto, C.normas, C.iam, C.nuvem],
  "Endpoint Security (EDR)": [C.endpoint, C.windows, C.linux, C.hardening, C.incidentes, C.logs],
  "Segurança de IA": [C.ia, C.owasp, C.dados, C.iam, C.normas],
  "Threat Intelligence": [C.intel, C.logs, C.siem, C.incidentes, C.normas],
  "GRC e Compliance": [C.normas, C.fundamentos, C.vulns, C.dados, C.engSocial],
};

/**
 * Competências ligadas à stack escolhida, na ordem de prioridade: alterna
 * entre as áreas escolhidas (a mais central de cada uma primeiro), para
 * nenhuma delas ficar de fora quando o candidato escolhe mais de uma.
 */
export function competenciasPrioritarias(area: AreaDiagnostico, stack: string[]): string[] {
  if (area !== "ciberseguranca") return [];
  const listas = stack.map((s) => COMPETENCIAS_POR_AREA_CYBER[s] ?? []);
  const resultado: string[] = [];
  const maior = Math.max(0, ...listas.map((l) => l.length));
  for (let i = 0; i < maior; i++) {
    for (const lista of listas) {
      if (lista[i] && !resultado.includes(lista[i])) resultado.push(lista[i]);
    }
  }
  return resultado;
}

/** Pool da área com as competências prioritárias da stack primeiro. */
export function ordenarPorPrioridade(area: AreaDiagnostico, stack: string[] = []): string[] {
  const prioritarias = competenciasPrioritarias(area, stack);
  return [...prioritarias, ...CATEGORIAS[area].filter((c) => !prioritarias.includes(c))];
}

/** Textos da escolha de stack, que em Cibersegurança inclui a frente de atuação. */
export const TEXTOS_STACK: Record<"padrao" | "ciberseguranca", {
  titulo: string;
  ajuda: string;
  placeholder: string;
  item: string;
}> = {
  padrao: {
    titulo: "Tecnologias que você usa",
    ajuda: "As perguntas técnicas serão feitas nessa stack.",
    placeholder: "Outra tecnologia (ex.: Elixir, Laravel)",
    item: "tecnologias",
  },
  ciberseguranca: {
    titulo: "Suas áreas de atuação em cyber",
    ajuda: "As perguntas focam nas áreas escolhidas, com as ferramentas de cada uma (SIEM no SOC, Burp no pentest...).",
    placeholder: "Outra área (ex.: OT Security, Email Security)",
    item: "áreas",
  },
};

export function textosStack(area: AreaDiagnostico) {
  return area === "ciberseguranca" ? TEXTOS_STACK.ciberseguranca : TEXTOS_STACK.padrao;
}

/** O candidato marca de 1 a MAX_STACK tecnologias. */
export const MAX_STACK = 3;
export const MAX_TAMANHO_TECNOLOGIA = 30;
// Tecnologia digitada em "Outra": só um nome curto (letras, números e os
// sinais usados em nomes de tecnologia), sem espaço para instruções ao modelo.
const TECNOLOGIA_LIVRE = /^[\p{L}\p{N}][\p{L}\p{N} +#./()-]*$/u;

/** Aceita as tecnologias da lista da área ou um nome curto digitado em "Outra". */
export function tecnologiaValida(area: AreaDiagnostico, tecnologia: string): boolean {
  if (STACKS[area].includes(tecnologia)) return true;
  const t = tecnologia.trim();
  return (
    t === tecnologia &&
    t.length >= 1 &&
    t.length <= MAX_TAMANHO_TECNOLOGIA &&
    TECNOLOGIA_LIVRE.test(t)
  );
}

/** Texto da stack para os prompts, ex.: "Java (Spring Boot), Go". */
export function descreverStack(stack: string[]): string {
  return stack.join(", ");
}

// ---------------------------------------------------------------------------
// Perguntas de código
// ---------------------------------------------------------------------------

/**
 * Competências que se avaliam melhor por explicação do que por código (fluxo
 * de trabalho, decisões de arquitetura, processos). Ficam sempre descritivas.
 */
const COMPETENCIAS_CONCEITUAIS = new Set([
  "Git e fluxo de trabalho colaborativo",
  "Performance no frontend",
  "Cache e performance de APIs",
  "Arquitetura e boas práticas",
  "Performance e escalabilidade no backend",
  "Permissões e recursos nativos",
  "Performance e otimização mobile",
  "Notificações push",
  "Publicação nas lojas (build, versionamento)",
  "Boas práticas e organização de código",
  "Probabilidade e inferência estatística",
  "Visualização de dados e dashboards",
  "Data warehouse e modelagem dimensional",
  "Ferramentas de BI e camada semântica",
  "Fundamentos de machine learning",
  "Avaliação de modelos e métricas",
  "Qualidade e governança de dados",
  "Comunicação de insights para o negócio",
  "Fundamentos: tríade CIA, ameaças, vulnerabilidades e risco",
  "Windows e Active Directory",
  "Identidade e acesso: autenticação, MFA e privilégio mínimo",
  "Resposta a incidentes e forense básica",
  "Testes de invasão: metodologia, reconhecimento e relatório",
  "Gestão de vulnerabilidades: CVE, CVSS, priorização e patches",
  "Segurança em nuvem e modelo de responsabilidade compartilhada",
  "Frameworks e normas: MITRE ATT&CK, NIST CSF, ISO 27001 e LGPD",
  "Engenharia social, phishing e conscientização",
  "Acesso privilegiado: cofre de senhas, sessões e acesso just-in-time",
]);

export function competenciaPedeCodigo(categoria: string): boolean {
  return !COMPETENCIAS_CONCEITUAIS.has(categoria);
}

/**
 * Tipo de cada pergunta do plano: a cada 3 perguntas, a terceira é de código
 * (alternando "completar" e "codigo"), se a competência permitir; as outras
 * são descritivas. Num plano de 15 perguntas, isso dá até 5 de código.
 */
export function tiposDoPlano(plano: string[]): TipoPerguntaDiagnostico[] {
  let codigos = 0;
  return plano.map((categoria, i) => {
    if (i % 3 !== 2 || !competenciaPedeCodigo(categoria)) return "teorica";
    return codigos++ % 2 === 0 ? "completar" : "codigo";
  });
}

/** Linguagens que o editor destaca e que a IA pode usar nos exercícios. */
export const LINGUAGENS_CODIGO = [
  "javascript",
  "typescript",
  "jsx",
  "tsx",
  "python",
  "java",
  "csharp",
  "go",
  "php",
  "ruby",
  "kotlin",
  "swift",
  "dart",
  "rust",
  "cpp",
  "c",
  "sql",
  "html",
  "css",
  "r",
  "bash",
  "powershell",
] as const;
export type LinguagemCodigo = (typeof LINGUAGENS_CODIGO)[number];

const APELIDOS_LINGUAGEM: Record<string, LinguagemCodigo> = {
  sh: "bash", shell: "bash", zsh: "bash",
  ps: "powershell", ps1: "powershell", pwsh: "powershell",
  py: "python", python3: "python",
  js: "javascript", node: "javascript", ts: "typescript",
  "c#": "csharp", cs: "csharp", "c++": "cpp",
  golang: "go", kt: "kotlin", rb: "ruby", rs: "rust",
  postgresql: "sql", postgres: "sql", mysql: "sql", sqlite: "sql", tsql: "sql", plsql: "sql",
};

/** Nome da linguagem como está em LINGUAGENS_CODIGO ("Py" → "python"); o resto passa como veio. */
export function normalizarLinguagem(nome: unknown): string | undefined {
  if (typeof nome !== "string") return undefined;
  const n = nome.trim().toLowerCase();
  return APELIDOS_LINGUAGEM[n] ?? n;
}

/** Tamanho máximo do código que acompanha o enunciado. */
export const MAX_CODIGO_INICIAL = 3000;

export const MINIMO_PERGUNTAS = 15;

// Abaixo dessa média histórica, uma competência é considerada um ponto fraco
// e ganha uma segunda pergunta (mais profunda) na mesma sessão.
const LIMIAR_REFORCO = 45;
// Sem histórico, uma competência entra no meio da fila de prioridade —
// nem tratada como ponto fraco, nem descartada por já estar dominada.
const MEDIA_PADRAO_SEM_HISTORICO = 75;
const MAX_REFORCOS = 5;

export interface HistoricoCategoria {
  categoria: string;
  mediaScore: number;
}

/**
 * Agrega o histórico de diagnósticos anteriores (linhas da tabela `diagnostics`,
 * cada uma com `result.categorias`) em uma média de score por competência.
 */
export function agregarHistoricoCategorias(
  resultadosAnteriores: { categorias?: { categoria: string; score: number }[] }[],
): HistoricoCategoria[] {
  const somas = new Map<string, { soma: number; n: number }>();

  for (const resultado of resultadosAnteriores) {
    for (const c of resultado.categorias ?? []) {
      const nome = nomeAtualCategoria(c.categoria);
      const atual = somas.get(nome) ?? { soma: 0, n: 0 };
      atual.soma += c.score;
      atual.n += 1;
      somas.set(nome, atual);
    }
  }

  return Array.from(somas.entries()).map(([categoria, { soma, n }]) => ({
    categoria,
    mediaScore: soma / n,
  }));
}

/**
 * Monta a lista de competências que serão perguntadas nesta sessão:
 * ordena o pool da área por média histórica (piores primeiro) e pega as
 * MINIMO_PERGUNTAS mais prioritárias; competências com média muito baixa
 * (< LIMIAR_REFORCO) ganham uma segunda pergunta de reforço no fim da lista.
 */
export function montarPlanoCategorias(
  area: AreaDiagnostico,
  historico: HistoricoCategoria[],
  stack: string[] = [],
): string[] {
  // Sort estável: com a mesma média, as competências da stack vêm antes.
  const pool = ordenarPorPrioridade(area, stack);
  const mediaPorCategoria = new Map(
    historico.map((h) => [h.categoria, h.mediaScore]),
  );

  const ordenado = [...pool].sort((a, b) => {
    const mediaA = mediaPorCategoria.get(a) ?? MEDIA_PADRAO_SEM_HISTORICO;
    const mediaB = mediaPorCategoria.get(b) ?? MEDIA_PADRAO_SEM_HISTORICO;
    return mediaA - mediaB;
  });

  const plano = ordenado.slice(0, Math.min(MINIMO_PERGUNTAS, ordenado.length));

  const reforcos = plano
    .filter((c) => (mediaPorCategoria.get(c) ?? 100) < LIMIAR_REFORCO)
    .slice(0, MAX_REFORCOS);

  return [...plano, ...reforcos];
}
