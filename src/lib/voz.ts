// Modo voz da entrevista: o navegador lê a pergunta em voz alta (Speech
// Synthesis) e transcreve a resposta falada (Web Speech API). Nada passa pelo
// servidor do LevUp: a resposta chega à rota como texto, igual ao modo digitado.

/** Tipagem mínima do reconhecimento de voz (não está na lib DOM do TypeScript). */
export interface ResultadoFala {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}

export interface EventoResultadoFala {
  readonly resultIndex: number;
  readonly results: ArrayLike<ResultadoFala>;
}

export interface ReconhecedorFala {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((evento: EventoResultadoFala) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type ConstrutorReconhecedor = new () => ReconhecedorFala;

export function construtorReconhecimento(): ConstrutorReconhecedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: ConstrutorReconhecedor;
    webkitSpeechRecognition?: ConstrutorReconhecedor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Chrome, Edge e Safari têm; o Firefox não. */
export function vozDisponivel(): boolean {
  return construtorReconhecimento() !== null;
}

/** Acrescenta um trecho reconhecido ao que já está no campo, sem passar do limite. */
export function juntarTranscricao(atual: string, trecho: string, limite: number): string {
  const limpo = trecho.trim();
  if (!limpo) return atual;
  const separador = atual && !/\s$/.test(atual) ? " " : "";
  return (atual + separador + limpo).slice(0, limite);
}

/** Erros do reconhecimento de voz em português; "" quando não há o que mostrar. */
export function mensagemErroVoz(codigo: string): string {
  switch (codigo) {
    case "aborted":
      return "";
    case "not-allowed":
    case "service-not-allowed":
      return "Permita o uso do microfone no navegador para responder falando.";
    case "no-speech":
      return "Não ouvi nada. Clique no microfone e fale de novo.";
    case "audio-capture":
      return "Nenhum microfone encontrado. Você pode digitar a resposta.";
    case "network":
      return "Sem conexão para transcrever a fala. Você pode digitar a resposta.";
    default:
      return "Não foi possível usar o microfone. Você pode digitar a resposta.";
  }
}

/** O que importa de uma voz do navegador para escolher a mais natural. */
export interface DadosVoz {
  name: string;
  lang: string;
  localService: boolean;
}

/**
 * Nota de "naturalidade" de uma voz em português. As vozes neurais dos
 * navegadores (Microsoft "Natural"/"Online" no Edge, "Google" no Chrome,
 * "Premium"/"Aprimorada" no Safari) soam muito mais humanas que as vozes
 * locais básicas do sistema. Vozes que não são de português ficam de fora (-1).
 */
export function pontuarVoz(voz: DadosVoz): number {
  const lang = voz.lang.toLowerCase().replace("_", "-");
  if (!lang.startsWith("pt")) return -1;
  const nome = voz.name.toLowerCase();
  let nota = lang === "pt-br" ? 10 : 0;
  if (/natural|neural/.test(nome)) nota += 8;
  if (/online/.test(nome)) nota += 4;
  if (/premium|aprimorad|enhanced|siri/.test(nome)) nota += 6;
  if (/google/.test(nome)) nota += 5;
  if (!voz.localService) nota += 2;
  return nota;
}

/** Vozes em português, da mais natural para a menos natural. */
export function ordenarVozes<T extends DadosVoz>(vozes: T[]): T[] {
  return vozes
    .filter((v) => pontuarVoz(v) >= 0)
    .sort((a, b) => pontuarVoz(b) - pontuarVoz(a) || a.name.localeCompare(b.name));
}

function sinteseDisponivel() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * As vozes chegam depois que a página abre (evento voiceschanged); sem esperar,
 * o navegador usa a voz padrão do sistema, a mais robótica.
 */
export function carregarVozesPortugues(): Promise<SpeechSynthesisVoice[]> {
  if (!sinteseDisponivel()) return Promise.resolve([]);
  const sintese = window.speechSynthesis;
  const atuais = sintese.getVoices();
  if (atuais.length > 0) return Promise.resolve(ordenarVozes(atuais));
  return new Promise((resolve) => {
    const terminar = () => {
      sintese.removeEventListener("voiceschanged", terminar);
      resolve(ordenarVozes(sintese.getVoices()));
    };
    sintese.addEventListener("voiceschanged", terminar);
    setTimeout(terminar, 1500);
  });
}

/**
 * Tempo máximo esperado para ler um texto. Alguns navegadores não avisam o
 * fim da fala em textos longos; passado esse prazo, a leitura é dada como
 * terminada para a entrevista não travar.
 */
export function prazoLeituraMs(texto: string): number {
  return 4000 + texto.length * 90;
}

/** Um pouco mais rápida que o normal (1), sem perder a naturalidade. */
export const VELOCIDADE_FALA = 1.15;

// Encerra a leitura em andamento. Chamado ao interromper, porque nem todo
// navegador avisa o fim da fala quando ela é cancelada.
let encerrarLeituraAtual: (() => void) | null = null;

/**
 * Lê o texto em voz alta e resolve quando a leitura termina (ou é
 * interrompida). Usa a voz escolhida pelo usuário (pelo nome) ou, sem
 * escolha, a voz em português mais natural do navegador.
 */
export async function lerEmVozAlta(texto: string, nomeVoz?: string): Promise<void> {
  if (!sinteseDisponivel()) return;
  const sintese = window.speechSynthesis;
  sintese.cancel();
  encerrarLeituraAtual?.();
  const vozes = await carregarVozesPortugues();
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = "pt-BR";
  fala.rate = VELOCIDADE_FALA;
  const voz = vozes.find((v) => v.name === nomeVoz) ?? vozes[0];
  if (voz) {
    fala.voice = voz;
    fala.lang = voz.lang;
  }
  await new Promise<void>((resolve) => {
    let terminou = false;
    const fim = () => {
      if (terminou) return;
      terminou = true;
      clearTimeout(seguranca);
      if (encerrarLeituraAtual === fim) encerrarLeituraAtual = null;
      resolve();
    };
    encerrarLeituraAtual = fim;
    const seguranca = setTimeout(fim, prazoLeituraMs(texto));
    fala.onend = fim;
    fala.onerror = fim;
    sintese.speak(fala);
  });
}

/** Códigos de erro do reconhecimento que não se resolvem tentando de novo. */
export function erroDefinitivoVoz(codigo: string): boolean {
  return ["not-allowed", "service-not-allowed", "audio-capture"].includes(codigo);
}

/** Interrompe a leitura em andamento; a promessa de `lerEmVozAlta` resolve na hora. */
export function pararLeitura() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  encerrarLeituraAtual?.();
}
