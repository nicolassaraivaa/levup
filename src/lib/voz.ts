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

/** Lê o texto em voz alta com uma voz em português, se o navegador tiver. */
export function lerEmVozAlta(texto: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const sintese = window.speechSynthesis;
  sintese.cancel();
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = "pt-BR";
  const vozes = sintese.getVoices();
  const voz =
    vozes.find((v) => v.lang.toLowerCase() === "pt-br") ??
    vozes.find((v) => v.lang.toLowerCase().startsWith("pt"));
  if (voz) fala.voice = voz;
  sintese.speak(fala);
}

export function pararLeitura() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
