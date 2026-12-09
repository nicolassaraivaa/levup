"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import type { Profile, RespostaEntrevista, FeedbackEntrevista } from "@/lib/types";
import { nomeArea, textosStack, type AreaDiagnostico, type NivelAlvo } from "@/lib/diagnostico";
import {
  MINIMO_PERGUNTAS_ENTREVISTA,
  MAXIMO_PERGUNTAS_ENTREVISTA,
  TEMPO_LIMITE_SEGUNDOS,
  montarPlanoEntrevista,
  type EtapaPlanoEntrevista,
} from "@/lib/entrevista";
import { mensagemDeErro } from "@/lib/mensagensErro";
import { LIMITES } from "@/lib/validacaoEntrada";
import { juntarTranscricao, lerEmVozAlta, pararLeitura } from "@/lib/voz";
import { useReconhecimentoVoz, useVozesPortugues } from "@/lib/useReconhecimentoVoz";
import Sidebar from "@/components/Sidebar";
import StackSelect from "@/components/StackSelect";
import {
  Mic,
  Square,
  Volume2,
  SkipForward,
  Palette,
  Settings,
  Rocket,
  Smartphone,
  Database,
  ShieldCheck,
  Timer,
  BarChart3,
  FileText,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Lightbulb,
} from "lucide-react";

async function postEntrevista(body: object) {
  const res = await fetch("/api/entrevistas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Não foi possível processar sua solicitação.");
  }
  return data;
}

const AREAS: { id: AreaDiagnostico; label: string; icon: typeof Palette; desc: string }[] = [
  { id: "frontend", label: "Frontend", icon: Palette, desc: "Interfaces web: React, Vue, Angular..." },
  { id: "backend", label: "Backend", icon: Settings, desc: "APIs e servidores: Java, Python, Node, C#, Go..." },
  { id: "fullstack", label: "Full Stack", icon: Rocket, desc: "Frontend + Backend" },
  { id: "mobile", label: "Mobile", icon: Smartphone, desc: "Apps Android e iOS: Flutter, React Native, nativo..." },
  { id: "dados", label: "Dados", icon: Database, desc: "SQL, Python, BI e pipelines" },
  { id: "ciberseguranca", label: "Cibersegurança", icon: ShieldCheck, desc: "SOC, pentest, AppSec, cloud e GRC" },
];

const NIVEIS: { id: NivelAlvo; label: string; desc: string }[] = [
  { id: "estagio", label: "Estágio", desc: "Fundamentos e primeiros projetos" },
  { id: "junior", label: "Júnior", desc: "Já atuou em projetos reais" },
  { id: "pleno", label: "Pleno", desc: "Autonomia no dia a dia" },
];

function formatarTempo(segundos: number) {
  const m = Math.floor(segundos / 60);
  const s = segundos % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatarLimiteMinutos(segundos: number) {
  if (segundos % 60 === 0) {
    const m = segundos / 60;
    return `${m} ${m === 1 ? "minuto" : "minutos"}`;
  }
  return `${segundos} segundos`;
}

const MAX_HISTORICO_ENTREVISTAS = 5;

// Se o servidor falhar ao receber uma resposta, o cronômetro volta de onde
// parou, mas com pelo menos esse tempo para o candidato reenviar.
const TEMPO_MINIMO_APOS_ERRO = 30;

interface HistoricoEntrevista {
  id: string;
  created_at?: string;
  messages: RespostaEntrevista[];
  feedback:
    | (FeedbackEntrevista & { area?: string; nivel_alvo?: string; stack?: string[] })
    | null;
}

function formatarData(iso?: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function EntrevistasPage() {
  const [etapa, setEtapa] = useState<"config" | "entrevista" | "feedback" | "cancelada">(
    "config",
  );
  const [areaSelecionada, setAreaSelecionada] = useState<AreaDiagnostico | "">("");
  const [nivelSelecionado, setNivelSelecionado] = useState<NivelAlvo | "">("");
  const [stack, setStack] = useState<string[]>([]);
  const [plano, setPlano] = useState<EtapaPlanoEntrevista[]>([]);
  const [respostas, setRespostas] = useState<RespostaEntrevista[]>([]);
  const [perguntaAtual, setPerguntaAtual] = useState("");
  const [temaAtual, setTemaAtual] = useState("");
  const [tipoAtual, setTipoAtual] = useState<"tecnica" | "comportamental">("comportamental");
  const [inputUsuario, setInputUsuario] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");
  const [feedback, setFeedback] = useState<FeedbackEntrevista | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tempoRestante, setTempoRestante] = useState(TEMPO_LIMITE_SEGUNDOS);
  const [historico, setHistorico] = useState<HistoricoEntrevista[]>([]);
  // Respostas já registradas cujo feedback final falhou: permite tentar de novo.
  const [feedbackPendente, setFeedbackPendente] = useState<RespostaEntrevista[] | null>(null);
  // A entrevista é por voz: o navegador lê a pergunta e transcreve a resposta.
  // `lendo` = o entrevistador está falando (o cronômetro ainda não corre).
  const [lendo, setLendo] = useState(false);
  const aoReconhecer = useCallback(
    (trecho: string) =>
      setInputUsuario((atual) => juntarTranscricao(atual, trecho, LIMITES.textoResposta)),
    [],
  );
  const voz = useReconhecimentoVoz(aoReconhecer);
  const { cancelar: cancelarVoz, iniciar: ouvirVoz } = voz;
  const vozesPt = useVozesPortugues();
  // A resposta inclui o trecho que ainda está sendo falado.
  const textoParaEnviar = voz.ouvindo
    ? juntarTranscricao(inputUsuario, voz.parcial, LIMITES.textoResposta)
    : inputUsuario;
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const restanteRef = useRef(TEMPO_LIMITE_SEGUNDOS);
  // Cada leitura recebe um número; uma leitura antiga que termina depois de
  // outra ter começado (ou de a entrevista ter acabado) não liga o cronômetro.
  const leituraRef = useRef(0);
  const aoEsgotarRef = useRef<() => void>(() => {});
  const router = useRouter();
  const supabase = createClient();

  async function carregarHistorico(userId: string) {
    const { data } = await supabase
      .from("interview_sessions")
      .select("id, created_at, messages, feedback")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(MAX_HISTORICO_ENTREVISTAS);
    setHistorico((data ?? []) as HistoricoEntrevista[]);
  }

  useEffect(() => {
    async function loadProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      setProfile(data);
      carregarHistorico(user.id);
    }
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [respostas, perguntaAtual]);

  function pararTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  useEffect(() => () => pararTimer(), []);

  // Fora da entrevista (feedback, tempo esgotado, nova entrevista), para de
  // ler e de ouvir.
  useEffect(() => {
    if (etapa !== "entrevista") {
      leituraRef.current++;
      pararLeitura();
      cancelarVoz();
    }
  }, [etapa, cancelarVoz]);

  useEffect(() => () => pararLeitura(), []);

  // Tempo esgotado: envia o que o candidato já disse; sem nada dito, a
  // entrevista é encerrada. Atualizado a cada render para ver o texto atual.
  useEffect(() => {
    aoEsgotarRef.current = () => {
      if (textoParaEnviar.trim()) enviarResposta();
      else setEtapa("cancelada");
    };
  });

  function iniciarTimer(segundos = TEMPO_LIMITE_SEGUNDOS) {
    pararTimer();
    restanteRef.current = segundos;
    setTempoRestante(segundos);
    timerRef.current = setInterval(() => {
      restanteRef.current -= 1;
      setTempoRestante(restanteRef.current);
      if (restanteRef.current <= 0) {
        pararTimer();
        aoEsgotarRef.current();
      }
    }, 1000);
  }

  /**
   * Lê a pergunta em voz alta. O cronômetro e o microfone só começam quando o
   * entrevistador termina de falar; durante a leitura o microfone fica
   * desligado, para não transcrever a voz do próprio entrevistador.
   */
  async function apresentarPergunta(pergunta: string, segundos = TEMPO_LIMITE_SEGUNDOS) {
    const leitura = ++leituraRef.current;
    pararTimer();
    cancelarVoz();
    setLendo(true);
    await lerEmVozAlta(pergunta, vozesPt.nomeVoz);
    if (leitura !== leituraRef.current) return;
    setLendo(false);
    iniciarTimer(segundos);
    ouvirVoz();
  }

  async function iniciarEntrevista() {
    if (!areaSelecionada || !voz.suportado) return;
    setLoading(true);
    setErro("");
    const novoPlano = montarPlanoEntrevista(areaSelecionada, stack);
    setPlano(novoPlano);
    setEtapa("entrevista");

    try {
      const data = await postEntrevista({
        area: areaSelecionada,
        nivel: nivelSelecionado,
        stack,
        etapa: "pergunta",
        respostas: [],
        tema: novoPlano[0].tema,
        tipo: novoPlano[0].tipo,
      });
      setPerguntaAtual(data.pergunta);
      setTemaAtual(novoPlano[0].tema);
      setTipoAtual(novoPlano[0].tipo);
      void apresentarPergunta(data.pergunta);
    } catch (err) {
      setErro(mensagemDeErro(err));
      setEtapa("config");
    } finally {
      setLoading(false);
    }
  }

  async function enviarResposta() {
    if (!textoParaEnviar.trim() || loading) return;
    leituraRef.current++;
    pararTimer();
    pararLeitura();
    cancelarVoz();
    setLoading(true);
    setErro("");

    const perguntaRespondida = perguntaAtual;
    const temaRespondido = temaAtual;
    const tipoRespondido = tipoAtual;
    const textoResposta = textoParaEnviar;
    setInputUsuario("");

    const respostasParaEnvio: RespostaEntrevista[] = [
      ...respostas,
      {
        tipo: tipoRespondido,
        tema: temaRespondido,
        pergunta: perguntaRespondida,
        resposta: textoResposta,
        score: null,
      },
    ];
    const proximoSlot = plano[respostasParaEnvio.length];

    let data;
    try {
      data = await postEntrevista({
        area: areaSelecionada,
        nivel: nivelSelecionado,
        stack,
        etapa: "pergunta",
        respostas: respostasParaEnvio,
        tema: proximoSlot?.tema,
        tipo: proximoSlot?.tipo,
      });
    } catch (err) {
      // A resposta não foi registrada: devolve o texto ao campo e retoma o
      // cronômetro de onde parou, com um mínimo para dar tempo de reenviar
      // (a falha foi do servidor, não do candidato).
      setErro(mensagemDeErro(err));
      setInputUsuario(textoResposta);
      iniciarTimer(Math.max(restanteRef.current, TEMPO_MINIMO_APOS_ERRO));
      ouvirVoz();
      setLoading(false);
      return;
    }

    const respostasAtualizadas: RespostaEntrevista[] = [
      ...respostas,
      {
        tipo: tipoRespondido,
        tema: temaRespondido,
        pergunta: perguntaRespondida,
        resposta: textoResposta,
        score: data.score_ultima_resposta,
      },
    ];
    setRespostas(respostasAtualizadas);

    if (data.finalizado || !proximoSlot) {
      // A última pergunta já está no histórico da conversa.
      setPerguntaAtual("");
      await gerarFeedback(respostasAtualizadas);
    } else {
      setPerguntaAtual(data.pergunta);
      setTemaAtual(proximoSlot.tema);
      setTipoAtual(proximoSlot.tipo);
      setLoading(false);
      void apresentarPergunta(data.pergunta);
    }
  }

  async function gerarFeedback(respostasFinais: RespostaEntrevista[]) {
    setLoading(true);
    setErro("");
    setFeedbackPendente(null);
    try {
      await finalizarComFeedback(respostasFinais);
    } catch (err) {
      // Todas as respostas já foram registradas: só falta o feedback, então
      // a tela oferece tentar de novo em vez de aceitar outra resposta.
      setErro(mensagemDeErro(err));
      setFeedbackPendente(respostasFinais);
    } finally {
      setLoading(false);
    }
  }

  async function finalizarComFeedback(respostasFinais: RespostaEntrevista[]) {
    const data = await postEntrevista({
      area: areaSelecionada,
      nivel: nivelSelecionado,
      stack,
      etapa: "feedback",
      respostas: respostasFinais,
    });
    setFeedback(data.feedback);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      // O limite de 5 registros é aplicado por trigger no banco.
      await supabase.from("interview_sessions").insert({
        user_id: user.id,
        type: "mista",
        language: "PT",
        messages: respostasFinais,
        feedback: {
          ...data.feedback,
          area: areaSelecionada,
          nivel_alvo: nivelSelecionado,
          stack,
        },
      });

      carregarHistorico(user.id);
    }

    setEtapa("feedback");
  }

  function reiniciar() {
    pararTimer();
    setEtapa("config");
    setPlano([]);
    setRespostas([]);
    setPerguntaAtual("");
    setInputUsuario("");
    setFeedback(null);
    setFeedbackPendente(null);
    setErro("");
    setLendo(false);
    setTempoRestante(TEMPO_LIMITE_SEGUNDOS);
  }

  function verHistorico(item: HistoricoEntrevista) {
    if (!item.feedback) return;
    pararTimer();
    setRespostas(item.messages ?? []);
    setFeedback(item.feedback);
    setAreaSelecionada((item.feedback.area as AreaDiagnostico) || "");
    setNivelSelecionado((item.feedback.nivel_alvo as NivelAlvo) || "");
    setStack(Array.isArray(item.feedback.stack) ? item.feedback.stack : []);
    setEtapa("feedback");
  }

  const tecnicasRespondidas = respostas.filter((r) => r.tipo === "tecnica" && r.score != null);
  const comportamentaisRespondidas = respostas.filter(
    (r) => r.tipo === "comportamental" && r.score != null,
  );
  const mediaTecnica = tecnicasRespondidas.length
    ? Math.round(
        tecnicasRespondidas.reduce((soma, r) => soma + (r.score ?? 0), 0) /
          tecnicasRespondidas.length,
      )
    : null;
  const mediaComportamental = comportamentaisRespondidas.length
    ? Math.round(
        comportamentaisRespondidas.reduce((soma, r) => soma + (r.score ?? 0), 0) /
          comportamentaisRespondidas.length,
      )
    : null;

  return (
    <div className="min-h-screen bg-background text-ink">
      <Sidebar active="/entrevistas" profile={profile} />

      <div className="pt-14 md:pt-0 md:ml-64 flex flex-col h-screen">
        {/* CONFIG */}
        {etapa === "config" && (
          <div className="p-4 sm:p-8 max-w-2xl">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-ink flex items-center gap-2.5">
                <Mic size={24} className="text-brass" />
                Simulador de Entrevistas
              </h2>
              <p className="text-ink-muted mt-2">
                Uma entrevista completa em português, misturando perguntas
                técnicas e comportamentais — como uma entrevista de verdade.
              </p>
            </div>

            {erro && (
              <div className="mb-6 bg-rust-wash border border-rust/30 rounded-xl p-4 text-sm text-rust flex gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                {erro}
              </div>
            )}

            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-ink mb-3">Área técnica</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {AREAS.map((area) => (
                    <button
                      key={area.id}
                      onClick={() => {
                        if (area.id !== areaSelecionada) setStack([]);
                        setAreaSelecionada(area.id);
                      }}
                      className={`p-4 rounded-xl border text-left transition sm:last:odd:col-span-2 ${
                        areaSelecionada === area.id
                          ? "border-brass bg-brass-wash"
                          : "border-hairline bg-surface hover:border-hairline-strong"
                      }`}
                    >
                      <div className="w-9 h-9 rounded-lg bg-brass-wash text-brass flex items-center justify-center mb-2">
                        <area.icon size={17} />
                      </div>
                      <h4 className="font-bold text-ink">{area.label}</h4>
                      <p className="text-ink-muted text-sm mt-1">{area.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {areaSelecionada && (
                <div>
                  <h3 className="text-sm font-semibold text-ink mb-1">
                    {textosStack(areaSelecionada).titulo}
                  </h3>
                  <p className="text-ink-faint text-xs mb-3">
                    {textosStack(areaSelecionada).ajuda}
                  </p>
                  <StackSelect area={areaSelecionada} value={stack} onChange={setStack} />
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-ink mb-3">
                  Nível da vaga que você busca
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {NIVEIS.map((nivel) => (
                    <button
                      key={nivel.id}
                      onClick={() => setNivelSelecionado(nivel.id)}
                      className={`p-4 rounded-xl border text-left transition ${
                        nivelSelecionado === nivel.id
                          ? "border-brass bg-brass-wash"
                          : "border-hairline bg-surface hover:border-hairline-strong"
                      }`}
                    >
                      <h4 className="font-bold text-ink text-sm">{nivel.label}</h4>
                      <p className="text-ink-muted text-xs mt-1">{nivel.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-surface border border-hairline rounded-xl p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Volume2 size={15} className="text-brass" />
                  Entrevista por voz
                </h3>
                {voz.suportado ? (
                  <>
                    <p className="text-ink-muted text-xs mt-1.5 leading-relaxed">
                      O entrevistador lê cada pergunta em voz alta e você
                      responde falando, como numa entrevista de verdade. O
                      áudio é transcrito pelo serviço de voz do seu navegador
                      (Google no Chrome, Microsoft no Edge, Apple no Safari) e
                      não é gravado pelo LevUp. O navegador vai pedir
                      permissão para usar o microfone.
                    </p>
                    {vozesPt.vozes.length > 0 && (
                      <div className="mt-3 flex flex-col sm:flex-row gap-2">
                        <label className="sr-only" htmlFor="voz-entrevistador">
                          Voz do entrevistador
                        </label>
                        <select
                          id="voz-entrevistador"
                          value={vozesPt.nomeVoz}
                          onChange={(e) => vozesPt.escolher(e.target.value)}
                          className="flex-1 min-w-0 bg-surface-raised border border-hairline-strong rounded-lg px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-brass"
                        >
                          {vozesPt.vozes.map((v, i) => (
                            <option key={v.name} value={v.name}>
                              {v.name}
                              {i === 0 ? " (mais natural)" : ""}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            lerEmVozAlta(
                              "Olá! Eu vou ser o seu entrevistador hoje. Vamos começar?",
                              vozesPt.nomeVoz,
                            )
                          }
                          className="flex items-center justify-center gap-1.5 rounded-lg border border-hairline-strong px-3 py-2.5 text-sm text-ink-muted hover:text-ink transition"
                        >
                          <Volume2 size={14} />
                          Ouvir exemplo
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-rust text-xs mt-1.5 leading-relaxed">
                    Seu navegador não tem reconhecimento de voz, e a entrevista
                    é feita falando. Abra o LevUp no Chrome, no Edge ou no
                    Safari para fazer a entrevista.
                  </p>
                )}
              </div>

              <div className="bg-surface border border-brass/30 rounded-xl p-4 text-sm text-ink-muted flex gap-2.5">
                <Lightbulb size={16} className="text-brass shrink-0 mt-0.5" />
                <span>
                  A entrevista é em <strong className="text-ink">português</strong>,
                  tem no mínimo{" "}
                  <strong className="text-ink">{MINIMO_PERGUNTAS_ENTREVISTA} perguntas</strong>{" "}
                  (pode chegar a {MAXIMO_PERGUNTAS_ENTREVISTA} se identificarmos
                  dificuldade) e você tem{" "}
                  <strong className="text-ink">
                    {formatarLimiteMinutos(TEMPO_LIMITE_SEGUNDOS)}
                  </strong>{" "}
                  por resposta, contados a partir do momento em que o
                  entrevistador termina de falar. Se o tempo acabar enquanto
                  você responde, o que você já disse é enviado; se você não
                  disser nada, a entrevista é encerrada.
                </span>
              </div>

              <button
                onClick={iniciarEntrevista}
                disabled={
                  !areaSelecionada ||
                  !nivelSelecionado ||
                  stack.length === 0 ||
                  loading ||
                  !voz.suportado
                }
                className="w-full bg-brass hover:bg-brass-strong disabled:opacity-50 text-background font-semibold py-4 rounded-xl transition flex items-center justify-center gap-2"
              >
                {loading ? "Iniciando entrevista..." : "Iniciar Entrevista"}
                {!loading && <ArrowRight size={17} />}
              </button>
            </div>

            {historico.length > 0 && (
              <div className="mt-6 bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-1">
                  Histórico de entrevistas
                </h3>
                <p className="text-ink-faint text-xs mb-4">
                  As {MAX_HISTORICO_ENTREVISTAS} entrevistas mais recentes
                  concluídas até o fim ficam salvas aqui.
                </p>
                <div className="divide-y divide-hairline">
                  {historico.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => verHistorico(item)}
                      className="w-full flex items-center gap-4 py-3 text-left hover:bg-surface-raised -mx-2 px-2 rounded-lg transition"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brass-wash text-brass shrink-0">
                        <Mic size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-ink truncate capitalize">
                          {item.feedback?.area ? nomeArea(item.feedback.area) : "Entrevista"}
                          {item.feedback?.nivel_alvo
                            ? ` · ${NIVEIS.find((n) => n.id === item.feedback?.nivel_alvo)?.label ?? item.feedback.nivel_alvo}`
                            : ""}
                        </span>
                        <span className="block text-xs text-ink-faint">
                          {formatarData(item.created_at)} · {item.messages?.length ?? 0}{" "}
                          perguntas
                        </span>
                      </span>
                      <span className="font-mono text-sm text-brass shrink-0">
                        {item.feedback?.score ?? "—"}
                        <span className="text-ink-faint">/100</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ENTREVISTA */}
        {etapa === "entrevista" && (
          <div className="flex flex-col h-full">
            <div className="p-4 border-b border-hairline flex items-center justify-between bg-surface">
              <div>
                <h2 className="font-bold text-ink flex items-center gap-2">
                  <Mic size={16} className="text-brass" />
                  Entrevista — {areaSelecionada && nomeArea(areaSelecionada)}
                  <span className="text-ink-faint text-xs font-normal truncate">
                    {stack.join(", ")}
                  </span>
                </h2>
                <p className="text-ink-faint text-xs mt-0.5">
                  Pergunta {respostas.length + 1} · mínimo{" "}
                  {MINIMO_PERGUNTAS_ENTREVISTA}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {perguntaAtual && !loading && !lendo && (
                  <button
                    onClick={() => apresentarPergunta(perguntaAtual, restanteRef.current)}
                    aria-label="Ouvir a pergunta de novo"
                    title="Ouvir a pergunta de novo"
                    className="flex items-center gap-1.5 rounded-md border border-hairline-strong px-2.5 py-1.5 text-sm text-ink-muted hover:text-ink transition"
                  >
                    <Volume2 size={14} />
                    <span className="hidden sm:inline">Ouvir de novo</span>
                  </button>
                )}
                <div
                  className={`flex items-center gap-2 font-mono text-sm rounded-md border px-3 py-1.5 ${
                    tempoRestante <= 20
                      ? "border-rust/40 bg-rust-wash text-rust"
                      : "border-hairline-strong text-ink-muted"
                  }`}
                >
                  <Timer size={14} />
                  {formatarTempo(tempoRestante)}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {respostas.map((r, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex justify-start">
                    <div className="max-w-2xl rounded-2xl px-5 py-3 bg-surface border border-hairline-strong text-ink">
                      <p className="text-xs text-ink-faint mb-1 font-mono uppercase tracking-wide">
                        {r.tipo === "tecnica" ? "técnica" : "comportamental"} · {r.tema}
                      </p>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">
                        {r.pergunta}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <div className="max-w-2xl rounded-2xl px-5 py-3 bg-brass text-background">
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">
                        {r.resposta}
                      </p>
                    </div>
                  </div>
                </div>
              ))}

              {perguntaAtual && !loading && (
                <div className="flex justify-start">
                  <div className="max-w-2xl rounded-2xl px-5 py-3 bg-surface border border-hairline-strong text-ink">
                    <p className="text-xs text-ink-faint mb-1 font-mono uppercase tracking-wide">
                      {tipoAtual === "tecnica" ? "técnica" : "comportamental"} · {temaAtual}
                    </p>
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">
                      {perguntaAtual}
                    </p>
                  </div>
                </div>
              )}

              {loading && (
                <div className="flex justify-start">
                  <div className="bg-surface border border-hairline-strong rounded-2xl px-5 py-3">
                    <p className="text-xs text-ink-faint mb-1">Entrevistador</p>
                    <div className="flex gap-1">
                      <span
                        className="w-2 h-2 bg-ink-faint rounded-full animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-ink-faint rounded-full animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-ink-faint rounded-full animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      />
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-4 border-t border-hairline bg-surface">
              {erro && (
                <div className="mb-3 bg-rust-wash border border-rust/30 rounded-xl p-3 text-sm text-rust flex gap-2.5">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  {erro}
                </div>
              )}
              {feedbackPendente ? (
                <button
                  onClick={() => gerarFeedback(feedbackPendente)}
                  disabled={loading}
                  className="w-full bg-brass hover:bg-brass-strong disabled:opacity-50 text-background font-semibold py-3 rounded-xl transition"
                >
                  {loading ? "Gerando feedback..." : "Gerar o feedback de novo"}
                </button>
              ) : (
                <>
                  <textarea
                    value={textoParaEnviar}
                    readOnly
                    aria-label="Sua resposta (transcrição da fala)"
                    placeholder={
                      lendo
                        ? "Ouça a pergunta. O tempo começa quando o entrevistador terminar de falar."
                        : "Fale sua resposta: ela aparece aqui enquanto você fala."
                    }
                    rows={3}
                    className="w-full bg-surface-raised border border-hairline-strong rounded-xl px-4 py-3 text-ink placeholder-ink-faint focus:outline-none resize-none text-sm"
                  />
                  <div className="mt-2 flex items-center justify-between gap-3 flex-wrap">
                    <p className="text-xs text-ink-muted min-w-0" aria-live="polite">
                      {lendo ? (
                        <span className="text-brass">
                          ● O entrevistador está falando…
                        </span>
                      ) : loading ? (
                        "Enviando sua resposta…"
                      ) : voz.erro ? (
                        <span className="text-rust">{voz.erro}</span>
                      ) : voz.ouvindo ? (
                        <span className="text-rust">● Ouvindo… pode falar</span>
                      ) : (
                        "Microfone pausado"
                      )}
                    </p>
                    {lendo && (
                      <button
                        onClick={pararLeitura}
                        className="flex items-center gap-1.5 bg-brass hover:bg-brass-strong text-background px-4 py-2.5 rounded-xl transition font-semibold text-sm"
                      >
                        <SkipForward size={15} />
                        Interromper e responder
                      </button>
                    )}
                    <div className={lendo ? "hidden" : "flex gap-2"}>
                      <button
                        onClick={voz.ouvindo ? voz.parar : voz.iniciar}
                        disabled={loading || lendo}
                        aria-label={voz.ouvindo ? "Pausar o microfone" : "Ligar o microfone"}
                        title={voz.ouvindo ? "Pausar o microfone" : "Ligar o microfone"}
                        className={`flex items-center justify-center px-3 py-2.5 rounded-xl border transition disabled:opacity-50 ${
                          voz.ouvindo
                            ? "border-rust/40 bg-rust-wash text-rust"
                            : "border-hairline-strong text-ink-muted hover:text-ink"
                        }`}
                      >
                        {voz.ouvindo ? <Square size={16} /> : <Mic size={16} />}
                      </button>
                      <button
                        onClick={() => setInputUsuario("")}
                        disabled={!inputUsuario || loading || lendo}
                        className="px-3 py-2.5 rounded-xl border border-hairline-strong text-sm text-ink-muted hover:text-ink transition disabled:opacity-50"
                      >
                        Apagar e falar de novo
                      </button>
                      <button
                        onClick={enviarResposta}
                        disabled={!textoParaEnviar.trim() || loading || lendo}
                        className="bg-brass hover:bg-brass-strong disabled:opacity-50 text-background px-5 py-2.5 rounded-xl transition font-semibold text-sm"
                      >
                        Enviar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* CANCELADA POR TIMEOUT */}
        {etapa === "cancelada" && (
          <div className="p-4 sm:p-8 max-w-xl">
            <div className="bg-surface border border-rust/30 rounded-2xl p-8 text-center">
              <div className="w-12 h-12 rounded-full bg-rust-wash text-rust flex items-center justify-center mx-auto mb-4">
                <Timer size={22} />
              </div>
              <h2 className="text-xl font-bold text-ink">
                Entrevista encerrada — tempo esgotado
              </h2>
              <p className="text-ink-muted text-sm mt-3 leading-relaxed">
                Você não respondeu a pergunta {respostas.length + 1} dentro
                de {formatarLimiteMinutos(TEMPO_LIMITE_SEGUNDOS)}. Em
                entrevistas reais o tempo de resposta também é curto — é
                exatamente isso que estamos treinando aqui.
              </p>
              <p className="text-ink-faint text-xs mt-2">
                Você completou {respostas.length}{" "}
                {respostas.length === 1 ? "pergunta" : "perguntas"} antes do
                tempo acabar.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 mt-6">
                <button
                  onClick={reiniciar}
                  className="flex-1 bg-surface-raised hover:bg-hairline-strong text-ink font-semibold py-3 rounded-xl transition"
                >
                  Tentar de novo
                </button>
                <a
                  href="/dashboard"
                  className="flex-1 bg-brass hover:bg-brass-strong text-background font-semibold py-3 rounded-xl transition text-center block"
                >
                  Voltar ao dashboard
                </a>
              </div>
            </div>
          </div>
        )}

        {/* FEEDBACK */}
        {etapa === "feedback" && feedback && (
          <div className="p-4 sm:p-8 max-w-3xl overflow-y-auto">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-ink flex items-center gap-2.5">
                <BarChart3 size={24} className="text-brass" />
                Feedback da Entrevista
              </h2>
              <p className="text-ink-muted mt-1">
                Entrevista de {areaSelecionada && nomeArea(areaSelecionada)} · nível alvo:{" "}
                {NIVEIS.find((n) => n.id === nivelSelecionado)?.label} · {respostas.length}{" "}
                perguntas
              </p>
            </div>

            <div className="bg-surface border border-hairline rounded-2xl p-6 mb-6 text-center">
              <div className="text-6xl font-semibold text-brass mb-2 font-mono">
                {feedback.score}
              </div>
              <div className="text-ink-muted text-sm mb-3">Score Geral / 100</div>
              <div className="inline-flex flex-wrap items-center justify-center gap-2">
                <span className="inline-block bg-brass-wash border border-brass text-brass-strong px-4 py-1 rounded-full text-sm font-medium capitalize">
                  Nível: {feedback.nivel}
                </span>
                {mediaTecnica !== null && (
                  <span className="inline-block bg-surface-raised border border-hairline-strong text-ink-muted px-4 py-1 rounded-full text-sm font-mono">
                    Técnica: {mediaTecnica}/100
                  </span>
                )}
                {mediaComportamental !== null && (
                  <span className="inline-block bg-surface-raised border border-hairline-strong text-ink-muted px-4 py-1 rounded-full text-sm font-mono">
                    Comportamental: {mediaComportamental}/100
                  </span>
                )}
              </div>
            </div>

            <div className="bg-surface border border-hairline rounded-2xl p-6 mb-6">
              <h3 className="font-bold text-ink mb-3 flex items-center gap-2">
                <FileText size={16} className="text-ink-faint" />
                Avaliação Geral
              </h3>
              <p className="text-ink-muted leading-relaxed">{feedback.resumo}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="bg-surface border border-sage/30 rounded-2xl p-6">
                <h3 className="font-bold text-sage mb-3 flex items-center gap-2">
                  <CheckCircle2 size={16} />
                  Pontos Fortes
                </h3>
                <ul className="space-y-2">
                  {feedback.pontos_fortes?.map((p: string, i: number) => (
                    <li key={i} className="text-ink-muted text-sm flex gap-2">
                      <span className="text-sage">▸</span> {p}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-surface border border-rust/30 rounded-2xl p-6">
                <h3 className="font-bold text-rust mb-3 flex items-center gap-2">
                  <AlertTriangle size={16} />
                  Pontos a Melhorar
                </h3>
                <ul className="space-y-2">
                  {feedback.pontos_melhoria?.map((p: string, i: number) => (
                    <li key={i} className="text-ink-muted text-sm flex gap-2">
                      <span className="text-rust">▸</span> {p}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bg-surface border border-brass/30 rounded-2xl p-6 mb-6">
              <h3 className="font-bold text-brass mb-3 flex items-center gap-2">
                <Lightbulb size={16} />
                Dicas para Próximas Entrevistas
              </h3>
              <ul className="space-y-2">
                {feedback.dicas?.map((d: string, i: number) => (
                  <li key={i} className="text-ink-muted text-sm flex gap-2">
                    <span className="text-brass font-bold">{i + 1}.</span> {d}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <button
                onClick={reiniciar}
                className="flex-1 bg-brass hover:bg-brass-strong text-background font-semibold py-3 rounded-xl transition"
              >
                Nova entrevista
              </button>
              <a
                href="/dashboard"
                className="flex-1 bg-surface-raised hover:bg-hairline-strong text-ink font-semibold py-3 rounded-xl transition text-center block"
              >
                Voltar ao dashboard
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
