"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import type { Profile, CurriculoGerado, AnaliseAts } from "@/lib/types";
import { normalizarAnaliseAts, normalizarCurriculo } from "@/lib/validacaoIa";
import { LIMITES, TAMANHO_MAXIMO_ARQUIVO } from "@/lib/validacaoEntrada";
import { mensagemDeErro } from "@/lib/mensagensErro";
import Sidebar from "@/components/Sidebar";
import {
  FileText,
  User,
  Target,
  Briefcase,
  GraduationCap,
  Zap,
  Loader2,
  Sparkles,
  Copy,
  Pencil,
  Download,
  CheckCircle2,
  AlertCircle,
  Link as LinkIcon,
  Languages,
  UploadCloud,
  X,
  ClipboardCheck,
  SearchCheck,
  ArrowRight,
  Lightbulb,
} from "lucide-react";

type VagaModo = "texto" | "url";

const MAX_HISTORICO_CV = 5;

interface HistoricoCV {
  id: string;
  created_at?: string;
  // A análise ATS (quando o currículo foi enviado) fica salva junto.
  curriculo: CurriculoGerado & { analise_ats?: unknown };
}

type Origem = "curriculo" | "formulario";

const LIMITE_MB = TAMANHO_MAXIMO_ARQUIVO / 1024 / 1024;

function lerArquivoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function corDaNota(nota: number) {
  if (nota >= 75) return "text-sage";
  if (nota >= 50) return "text-brass";
  return "text-rust";
}

function formatarData(iso?: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function curriculoParaTexto(c: CurriculoGerado): string {
  const linhas: string[] = [];
  linhas.push(c.nome);
  if (c.titulo) linhas.push(c.titulo);
  linhas.push(
    [c.contato.email, c.contato.telefone, c.contato.localizacao, c.contato.linkedin, c.contato.github]
      .filter(Boolean)
      .join(" · "),
  );
  linhas.push("");
  if (c.resumo) {
    linhas.push("RESUMO");
    linhas.push(c.resumo);
    linhas.push("");
  }
  if (c.experiencias?.length) {
    linhas.push("EXPERIÊNCIA");
    for (const exp of c.experiencias) {
      linhas.push(`${exp.cargo} — ${exp.empresa} (${exp.periodo})`);
      for (const b of exp.bullets ?? []) linhas.push(`  • ${b}`);
    }
    linhas.push("");
  }
  if (c.formacao?.length) {
    linhas.push("FORMAÇÃO");
    for (const f of c.formacao) linhas.push(`${f.curso} — ${f.instituicao} (${f.periodo})`);
    linhas.push("");
  }
  if (c.habilidades?.length) {
    linhas.push("HABILIDADES");
    linhas.push(c.habilidades.join(", "));
    linhas.push("");
  }
  if (c.idiomas?.length) {
    linhas.push("IDIOMAS");
    for (const i of c.idiomas) linhas.push(`${i.idioma} — ${i.nivel}`);
  }
  return linhas.join("\n");
}

export default function CVPage() {
  const [etapa, setEtapa] = useState<"formulario" | "resultado">("formulario");
  const [loading, setLoading] = useState(false);
  const [baixandoPdf, setBaixandoPdf] = useState(false);
  const [erro, setErro] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [curriculo, setCurriculo] = useState<CurriculoGerado | null>(null);
  const [vagaModo, setVagaModo] = useState<VagaModo>("texto");
  // "Enviar meu currículo" (análise ATS + reescrita) ou "Preencher do zero".
  const [origem, setOrigem] = useState<Origem>("curriculo");
  const [modoCurriculo, setModoCurriculo] = useState<"pdf" | "texto">("pdf");
  const [arquivoCv, setArquivoCv] = useState<{ base64: string; nome: string } | null>(null);
  const [textoCurriculo, setTextoCurriculo] = useState("");
  const [analiseAts, setAnaliseAts] = useState<AnaliseAts | null>(null);
  const [historico, setHistorico] = useState<HistoricoCV[]>([]);
  const router = useRouter();
  const supabase = createClient();

  async function carregarHistorico(userId: string) {
    const { data } = await supabase
      .from("cv_generations")
      .select("id, created_at, curriculo")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(MAX_HISTORICO_CV);
    setHistorico((data ?? []) as HistoricoCV[]);
  }

  const [form, setForm] = useState({
    nome: "",
    email: "",
    telefone: "",
    localizacao: "",
    linkedin: "",
    github: "",
    objetivo: "",
    experiencias: "",
    formacao: "",
    habilidades: "",
    idiomas: "",
    vagaTexto: "",
    vagaUrl: "",
  });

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
      if (data) {
        setForm((f) => ({
          ...f,
          nome: data.name || "",
          email: data.email || "",
        }));
      }
      carregarHistorico(user.id);
    }
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function gerarCV(e: React.FormEvent) {
    e.preventDefault();
    if (origem === "curriculo") {
      if (modoCurriculo === "pdf" && !arquivoCv) {
        setErro("Envie o PDF do seu currículo.");
        return;
      }
      if (modoCurriculo === "texto" && !textoCurriculo.trim()) {
        setErro("Cole o texto do seu currículo.");
        return;
      }
    }
    setLoading(true);
    setErro("");

    const corpo =
      origem === "curriculo"
        ? {
            origem,
            ...(modoCurriculo === "pdf" && arquivoCv
              ? { arquivo: { base64: arquivoCv.base64, mediaType: "application/pdf" } }
              : { texto: textoCurriculo }),
            objetivo: form.objetivo,
            vagaModo,
            vagaTexto: form.vagaTexto,
            vagaUrl: form.vagaUrl,
          }
        : { ...form, origem, vagaModo };

    try {
      const res = await fetch("/api/cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Não foi possível gerar o CV.");
      }
      setCurriculo(data.curriculo);
      setAnaliseAts(data.analise ? normalizarAnaliseAts(data.analise) : null);
      setEtapa("resultado");

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        // O limite de 5 registros é aplicado por trigger no banco.
        await supabase.from("cv_generations").insert({
          user_id: user.id,
          curriculo: data.analise
            ? { ...data.curriculo, analise_ats: data.analise }
            : data.curriculo,
        });

        carregarHistorico(user.id);
      }
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setLoading(false);
    }
  }

  function verHistorico(item: HistoricoCV) {
    setCurriculo(normalizarCurriculo(item.curriculo));
    setAnaliseAts(
      item.curriculo?.analise_ats ? normalizarAnaliseAts(item.curriculo.analise_ats) : null,
    );
    setEtapa("resultado");
  }

  function copiarCV() {
    if (!curriculo) return;
    navigator.clipboard.writeText(curriculoParaTexto(curriculo));
    alert("CV copiado para a área de transferência!");
  }

  async function baixarPdf() {
    if (!curriculo) return;
    setBaixandoPdf(true);
    setErro("");
    try {
      const res = await fetch("/api/cv/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ curriculo }),
      });
      if (!res.ok) {
        throw new Error("Não foi possível gerar o PDF.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `curriculo-${curriculo.nome.split(" ")[0].toLowerCase()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não foi possível gerar o PDF."));
    } finally {
      setBaixandoPdf(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-ink">
      <Sidebar active="/cv" profile={profile} />

      {/* Main */}
      <div className="pt-20 px-4 pb-8 md:ml-64 md:pt-8 md:px-8 max-w-3xl">
        {etapa === "formulario" && (
          <div>
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-ink flex items-center gap-2.5">
                <FileText size={24} className="text-brass" />
                Gerador de CV
              </h2>
              <p className="text-ink-muted mt-2">
                Envie o seu currículo atual ou preencha seus dados. Uma IA
                especialista em recrutamento analisa como ele se sai nos
                filtros de ATS (os sistemas que leem currículos e procuram
                palavras-chave) e monta uma versão otimizada em PDF.
              </p>
            </div>

            <form onSubmit={gerarCV} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      id: "curriculo",
                      titulo: "Enviar meu currículo",
                      desc: "PDF ou texto. A IA analisa para ATS e devolve otimizado.",
                      icone: UploadCloud,
                    },
                    {
                      id: "formulario",
                      titulo: "Preencher do zero",
                      desc: "Você informa seus dados e a IA monta o currículo.",
                      icone: Pencil,
                    },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setOrigem(o.id);
                      setErro("");
                    }}
                    aria-pressed={origem === o.id}
                    className={`p-4 rounded-xl border text-left transition ${
                      origem === o.id
                        ? "border-brass bg-brass-wash"
                        : "border-hairline bg-surface hover:border-hairline-strong"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-bold text-ink text-sm">
                      <o.icone size={16} className="text-brass" />
                      {o.titulo}
                    </span>
                    <span className="block text-ink-muted text-xs mt-1">{o.desc}</span>
                  </button>
                ))}
              </div>

              {origem === "curriculo" && (
                <div className="bg-surface border border-hairline rounded-2xl p-6">
                  <h3 className="font-bold text-ink mb-1 flex items-center gap-2">
                    <FileText size={16} className="text-ink-muted" />
                    Seu currículo atual
                  </h3>
                  <p className="text-ink-faint text-xs mb-4">
                    A IA usa só o que está no seu currículo: nada é inventado.
                  </p>
                  <div className="flex gap-2 mb-3">
                    {(
                      [
                        { id: "pdf", label: "Enviar PDF", icone: UploadCloud },
                        { id: "texto", label: "Colar texto", icone: FileText },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setModoCurriculo(m.id);
                          setErro("");
                        }}
                        className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium border transition ${
                          modoCurriculo === m.id
                            ? "border-brass bg-brass-wash text-brass-strong"
                            : "border-hairline-strong text-ink-muted hover:border-ink-faint"
                        }`}
                      >
                        <m.icone size={14} />
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {modoCurriculo === "pdf" ? (
                    arquivoCv ? (
                      <div className="flex items-center gap-3 border border-hairline-strong rounded-xl p-4">
                        <FileText size={24} className="text-brass shrink-0" />
                        <span className="text-sm text-ink flex-1 truncate">{arquivoCv.nome}</span>
                        <button
                          type="button"
                          onClick={() => setArquivoCv(null)}
                          aria-label="Remover arquivo"
                          className="text-ink-faint hover:text-ink transition shrink-0"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-hairline-strong rounded-xl py-8 cursor-pointer hover:border-brass transition text-ink-faint">
                        <UploadCloud size={22} />
                        <span className="text-sm text-center px-4">
                          Clique para enviar o PDF do seu currículo (até {LIMITE_MB} MB)
                        </span>
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.type !== "application/pdf") {
                              setErro("Envie o currículo em PDF (ou use a opção de colar o texto).");
                              return;
                            }
                            if (file.size > TAMANHO_MAXIMO_ARQUIVO) {
                              setErro(`Arquivo muito grande. O limite é ${LIMITE_MB} MB.`);
                              return;
                            }
                            setErro("");
                            setArquivoCv({ base64: await lerArquivoBase64(file), nome: file.name });
                          }}
                        />
                      </label>
                    )
                  ) : (
                    <textarea
                      value={textoCurriculo}
                      onChange={(e) => setTextoCurriculo(e.target.value)}
                      rows={8}
                      maxLength={LIMITES.textoCurriculo}
                      placeholder="Cole aqui o texto do seu currículo (dados de contato, resumo, experiências, formação, habilidades...)"
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none text-sm"
                    />
                  )}
                  <label className="text-sm text-ink-muted mt-4 mb-1 block" htmlFor="objetivo-cv">
                    Cargo ou objetivo{" "}
                    <span className="text-ink-faint text-xs">(opcional)</span>
                  </label>
                  <input
                    id="objetivo-cv"
                    name="objetivo"
                    value={form.objetivo}
                    onChange={handleChange}
                    maxLength={2000}
                    className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                    placeholder="Ex: Desenvolvedor Backend Júnior"
                  />
                </div>
              )}

              {origem === "formulario" && (
              <>
              {/* Dados pessoais */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-4 flex items-center gap-2">
                  <User size={16} className="text-ink-muted" />
                  Dados Pessoais
                  <span className="text-ink-faint text-xs font-normal">
                    (obrigatório)
                  </span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      Nome completo
                    </label>
                    <input
                      name="nome"
                      value={form.nome}
                      onChange={handleChange}
                      required
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="Seu nome completo"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      Email
                    </label>
                    <input
                      name="email"
                      value={form.email}
                      onChange={handleChange}
                      required
                      type="email"
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="seu@email.com"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      Telefone
                    </label>
                    <input
                      name="telefone"
                      value={form.telefone}
                      onChange={handleChange}
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="(11) 99999-9999"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      Localização
                    </label>
                    <input
                      name="localizacao"
                      value={form.localizacao}
                      onChange={handleChange}
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="São Paulo, SP"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      LinkedIn
                    </label>
                    <input
                      name="linkedin"
                      value={form.linkedin}
                      onChange={handleChange}
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="linkedin.com/in/seuperfil"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-ink-muted mb-1 block">
                      GitHub
                    </label>
                    <input
                      name="github"
                      value={form.github}
                      onChange={handleChange}
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="github.com/seuusuario"
                    />
                  </div>
                </div>
              </div>

              </>
              )}

              {/* Vaga */}
              <div className="bg-surface border border-brass/30 rounded-2xl p-6">
                <h3 className="font-bold text-brass mb-1 flex items-center gap-2">
                  <Target size={16} />
                  Vaga Desejada
                  <span className="text-ink-faint text-xs font-normal">
                    (opcional, mas recomendado)
                  </span>
                </h3>
                <p className="text-ink-faint text-xs mb-4">
                  Se informar a vaga, a IA foca o currículo nela: prioriza as
                  habilidades pedidas e alinha as palavras-chave para ATS.
                  {origem === "curriculo" &&
                    " Sem vaga, a análise usa só as informações do seu currículo."}
                </p>

                <div className="flex gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => setVagaModo("texto")}
                    className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium border transition ${
                      vagaModo === "texto"
                        ? "border-brass bg-brass-wash text-brass-strong"
                        : "border-hairline-strong text-ink-muted hover:border-ink-faint"
                    }`}
                  >
                    <FileText size={14} />
                    Colar descrição
                  </button>
                  <button
                    type="button"
                    onClick={() => setVagaModo("url")}
                    className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium border transition ${
                      vagaModo === "url"
                        ? "border-brass bg-brass-wash text-brass-strong"
                        : "border-hairline-strong text-ink-muted hover:border-ink-faint"
                    }`}
                  >
                    <LinkIcon size={14} />
                    Link da vaga
                  </button>
                </div>

                {vagaModo === "texto" ? (
                  <textarea
                    name="vagaTexto"
                    value={form.vagaTexto}
                    onChange={handleChange}
                    rows={3}
                    className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none"
                    placeholder="Cole aqui a descrição da vaga. Ex: Desenvolvedor Frontend Junior — React, TypeScript, Tailwind..."
                  />
                ) : (
                  <>
                    <input
                      name="vagaUrl"
                      value={form.vagaUrl}
                      onChange={handleChange}
                      type="url"
                      className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                      placeholder="https://empresa.com/vagas/desenvolvedor-frontend"
                    />
                    <p className="text-ink-faint text-xs mt-1.5">
                      Funciona melhor com páginas de vaga simples. Se a
                      página carregar o conteúdo via JavaScript (comum em
                      alguns portais), pode não funcionar — nesse caso, cole
                      o texto manualmente.
                    </p>
                  </>
                )}
              </div>

              {origem === "formulario" && (
              <>
              {/* Objetivo */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-4 flex items-center gap-2">
                  <Target size={16} className="text-ink-muted" />
                  Objetivo Profissional
                  <span className="text-ink-faint text-xs font-normal">
                    (obrigatório)
                  </span>
                </h3>
                <textarea
                  name="objetivo"
                  value={form.objetivo}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none"
                  placeholder="Descreva seu objetivo profissional. Ex: Busco minha primeira oportunidade como desenvolvedor frontend, aplicando meus conhecimentos em React e JavaScript..."
                />
              </div>

              {/* Experiências */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-2 flex items-center gap-2">
                  <Briefcase size={16} className="text-ink-muted" />
                  Experiências Profissionais
                  <span className="text-ink-faint text-xs font-normal">
                    (obrigatório)
                  </span>
                </h3>
                <p className="text-ink-faint text-xs mb-4">
                  Inclua projetos pessoais, freelas ou estágios, com cargo,
                  empresa/projeto, período e o que você fez de fato — a IA
                  não inventa nada que não estiver aqui.
                </p>
                <textarea
                  name="experiencias"
                  value={form.experiencias}
                  onChange={handleChange}
                  required
                  rows={5}
                  className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none"
                  placeholder="Ex: Projeto DevBurger (2024) — Desenvolvi um e-commerce completo com React, Node.js e MongoDB. Implementei carrinho de compras, autenticação JWT e painel admin..."
                />
              </div>

              {/* Formação */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-4 flex items-center gap-2">
                  <GraduationCap size={16} className="text-ink-muted" />
                  Formação Acadêmica
                  <span className="text-ink-faint text-xs font-normal">
                    (obrigatório)
                  </span>
                </h3>
                <textarea
                  name="formacao"
                  value={form.formacao}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none"
                  placeholder="Ex: Bacharelado em Ciência da Computação — Universidade Cruzeiro do Sul (2022 - 2026, em andamento)"
                />
              </div>

              {/* Habilidades */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-4 flex items-center gap-2">
                  <Zap size={16} className="text-ink-muted" />
                  Habilidades Técnicas
                  <span className="text-ink-faint text-xs font-normal">
                    (obrigatório)
                  </span>
                </h3>
                <textarea
                  name="habilidades"
                  value={form.habilidades}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-3 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition resize-none"
                  placeholder="Ex: JavaScript, TypeScript, React, Next.js, Node.js, Python, Git, SQL, Docker, AWS..."
                />
              </div>

              {/* Idiomas */}
              <div className="bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-4 flex items-center gap-2">
                  <Languages size={16} className="text-ink-muted" />
                  Idiomas
                  <span className="text-ink-faint text-xs font-normal">
                    (opcional)
                  </span>
                </h3>
                <input
                  name="idiomas"
                  value={form.idiomas}
                  onChange={handleChange}
                  className="w-full bg-surface-raised border border-hairline-strong rounded-lg px-4 py-2.5 text-ink placeholder-ink-faint focus:outline-none focus:border-brass transition"
                  placeholder="Ex: Inglês — intermediário, Espanhol — básico"
                />
              </div>

              </>
              )}

              {erro && (
                <div className="bg-rust-wash border border-rust/30 rounded-xl p-4 text-sm text-rust flex gap-2.5">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  {erro}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brass hover:bg-brass-strong disabled:opacity-50 text-background font-semibold py-4 rounded-xl transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    {origem === "curriculo"
                      ? "Analisando, reescrevendo e revisando seu currículo..."
                      : "Gerando seu CV com IA..."}
                  </>
                ) : (
                  <>
                    <Sparkles size={17} />
                    {origem === "curriculo"
                      ? "Analisar e otimizar meu currículo"
                      : "Gerar CV Otimizado"}
                  </>
                )}
              </button>
            </form>

            {historico.length > 0 && (
              <div className="mt-6 bg-surface border border-hairline rounded-2xl p-6">
                <h3 className="font-bold text-ink mb-1">
                  Histórico de currículos
                </h3>
                <p className="text-ink-faint text-xs mb-4">
                  Os {MAX_HISTORICO_CV} currículos mais recentes gerados
                  ficam salvos aqui.
                </p>
                <div className="divide-y divide-hairline">
                  {historico.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => verHistorico(item)}
                      className="w-full flex items-center gap-4 py-3 text-left hover:bg-surface-raised -mx-2 px-2 rounded-lg transition"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brass-wash text-brass shrink-0">
                        <FileText size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-ink truncate">
                          {item.curriculo?.titulo || item.curriculo?.nome || "Currículo"}
                        </span>
                        <span className="block text-xs text-ink-faint">
                          {formatarData(item.created_at)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {etapa === "resultado" && curriculo && (
          <div>
            <div className="mb-6 flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-2xl font-bold text-ink flex items-center gap-2.5">
                  <CheckCircle2 size={24} className="text-brass" />
                  CV Gerado!
                </h2>
                <p className="text-ink-muted mt-1">
                  Seu currículo foi otimizado para ATS e para o olho humano
                  de um recrutador.
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={copiarCV}
                  className="bg-surface-raised hover:bg-hairline-strong text-ink px-4 py-2 rounded-lg text-sm transition flex items-center gap-2"
                >
                  <Copy size={14} />
                  Copiar texto
                </button>
                <button
                  onClick={() => setEtapa("formulario")}
                  className="bg-surface-raised hover:bg-hairline-strong text-ink px-4 py-2 rounded-lg text-sm transition flex items-center gap-2"
                >
                  <Pencil size={14} />
                  Editar dados
                </button>
              </div>
            </div>

            {erro && (
              <div className="mb-6 bg-rust-wash border border-rust/30 rounded-xl p-4 text-sm text-rust flex gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                {erro}
              </div>
            )}

            {analiseAts && (
              <div className="bg-surface border border-hairline rounded-2xl p-6 mb-6">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <h3 className="font-bold text-ink flex items-center gap-2">
                      <SearchCheck size={16} className="text-brass" />
                      Análise ATS do seu currículo
                    </h3>
                    {analiseAts.cargo_alvo && (
                      <p className="text-ink-faint text-xs mt-1">
                        Referência: {analiseAts.cargo_alvo}
                      </p>
                    )}
                  </div>
                  <div className="flex items-end gap-4 shrink-0">
                    <div className="text-right">
                      <span className={`font-mono text-3xl font-semibold ${corDaNota(analiseAts.nota)}`}>
                        {analiseAts.nota}
                      </span>
                      <span className="text-ink-faint text-sm">/100</span>
                      <p className="text-ink-faint text-xs">currículo enviado</p>
                    </div>
                    {analiseAts.nota_final !== null && (
                      <>
                        <ArrowRight size={18} className="text-ink-faint mb-5" aria-hidden />
                        <div className="text-right">
                          <span className={`font-mono text-3xl font-semibold ${corDaNota(analiseAts.nota_final)}`}>
                            {analiseAts.nota_final}
                          </span>
                          <span className="text-ink-faint text-sm">/100</span>
                          <p className="text-ink-faint text-xs">currículo novo</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-ink-muted text-sm leading-relaxed mt-3">
                  {analiseAts.resumo}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  {analiseAts.palavras_chave_presentes.length > 0 && (
                    <div>
                      <p className="text-xs font-mono uppercase tracking-wide text-sage mb-2">
                        Palavras-chave encontradas
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {analiseAts.palavras_chave_presentes.map((p, i) => (
                          <span key={i} className="bg-sage-wash border border-sage/30 text-sage text-xs font-mono px-2 py-0.5 rounded-full">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {analiseAts.palavras_chave_ausentes.length > 0 && (
                    <div>
                      <p className="text-xs font-mono uppercase tracking-wide text-rust mb-2">
                        Palavras-chave que faltam
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {analiseAts.palavras_chave_ausentes.map((p, i) => (
                          <span key={i} className="bg-rust-wash border border-rust/30 text-rust text-xs font-mono px-2 py-0.5 rounded-full">
                            {p}
                          </span>
                        ))}
                      </div>
                      <p className="text-ink-faint text-xs mt-2">
                        Inclua só as que você realmente domina: elas não foram
                        adicionadas ao currículo novo.
                      </p>
                    </div>
                  )}
                </div>

                {analiseAts.problemas.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-mono uppercase tracking-wide text-ink-faint mb-2">
                      O que atrapalhava no currículo enviado (já corrigido no novo)
                    </p>
                    <ul className="space-y-1.5">
                      {analiseAts.problemas.map((p, i) => (
                        <li key={i} className="text-sm text-ink-muted flex gap-2">
                          <AlertCircle size={14} className="text-rust shrink-0 mt-0.5" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {analiseAts.melhorias_aplicadas.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-mono uppercase tracking-wide text-ink-faint mb-2">
                      O que mudou no currículo novo
                    </p>
                    <ul className="space-y-1.5">
                      {analiseAts.melhorias_aplicadas.map((m, i) => (
                        <li key={i} className="text-sm text-ink-muted flex gap-2">
                          <ClipboardCheck size={14} className="text-sage shrink-0 mt-0.5" />
                          {m}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {analiseAts.pendencias.length > 0 && (
                  <div className="mt-5 bg-brass-wash border border-brass/30 rounded-xl p-4">
                    <p className="text-xs font-mono uppercase tracking-wide text-brass-strong mb-1">
                      Depende de você
                    </p>
                    <p className="text-ink-faint text-xs mb-2">
                      Isso a IA não pode corrigir sem inventar. Se você tiver
                      essas informações, inclua no currículo e gere de novo.
                    </p>
                    <ul className="space-y-1.5">
                      {analiseAts.pendencias.map((p, i) => (
                        <li key={i} className="text-sm text-ink-muted flex gap-2">
                          <Lightbulb size={14} className="text-brass shrink-0 mt-0.5" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {curriculo.palavras_chave_alinhadas?.length > 0 && (
              <div className="bg-surface border border-brass/30 rounded-2xl p-5 mb-6">
                <p className="text-xs font-mono uppercase tracking-wide text-brass mb-2">
                  {analiseAts && !form.vagaTexto.trim() && !form.vagaUrl.trim()
                    ? "Palavras-chave do cargo no currículo novo"
                    : "Aderência à vaga"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {curriculo.palavras_chave_alinhadas.map((p, i) => (
                    <span
                      key={i}
                      className="bg-brass-wash border border-brass/30 text-brass-strong text-xs font-mono px-2.5 py-1 rounded-full"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Prévia estilo "folha" */}
            <div className="bg-[#fbfaf6] text-[#1c1a17] rounded-2xl shadow-2xl p-10 border border-hairline">
              <h1 className="text-2xl font-bold">{curriculo.nome}</h1>
              {curriculo.titulo && (
                <p className="text-[#9c7a3c] font-medium mt-0.5">
                  {curriculo.titulo}
                </p>
              )}
              <p className="text-xs text-[#4a463f] mt-2">
                {[
                  curriculo.contato.email,
                  curriculo.contato.telefone,
                  curriculo.contato.localizacao,
                  curriculo.contato.linkedin,
                  curriculo.contato.github,
                ]
                  .filter(Boolean)
                  .join("  ·  ")}
              </p>

              <div className="border-t border-[#d8d2c4] my-5" />

              {curriculo.resumo && (
                <div className="mb-5">
                  <h2 className="text-xs font-bold uppercase tracking-wide mb-1.5">
                    Resumo
                  </h2>
                  <p className="text-sm text-[#4a463f] leading-relaxed">
                    {curriculo.resumo}
                  </p>
                </div>
              )}

              {curriculo.experiencias?.length > 0 && (
                <div className="mb-5">
                  <h2 className="text-xs font-bold uppercase tracking-wide mb-2">
                    Experiência
                  </h2>
                  <div className="space-y-4">
                    {curriculo.experiencias.map((exp, i) => (
                      <div key={i}>
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div>
                            <p className="text-sm font-semibold">
                              {exp.cargo}
                            </p>
                            <p className="text-sm text-[#9c7a3c]">
                              {exp.empresa}
                            </p>
                          </div>
                          <p className="text-xs text-[#4a463f] shrink-0">
                            {exp.periodo}
                          </p>
                        </div>
                        <ul className="mt-1.5 space-y-1">
                          {exp.bullets?.map((b, j) => (
                            <li
                              key={j}
                              className="text-sm text-[#4a463f] flex gap-2"
                            >
                              <span className="text-[#9c7a3c]">›</span>
                              {b}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {curriculo.formacao?.length > 0 && (
                <div className="mb-5">
                  <h2 className="text-xs font-bold uppercase tracking-wide mb-2">
                    Formação
                  </h2>
                  <div className="space-y-2">
                    {curriculo.formacao.map((f, i) => (
                      <div
                        key={i}
                        className="flex items-start justify-between gap-3 flex-wrap"
                      >
                        <div>
                          <p className="text-sm font-semibold">{f.curso}</p>
                          <p className="text-sm text-[#9c7a3c]">
                            {f.instituicao}
                          </p>
                        </div>
                        <p className="text-xs text-[#4a463f] shrink-0">
                          {f.periodo}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {curriculo.habilidades?.length > 0 && (
                <div className="mb-5">
                  <h2 className="text-xs font-bold uppercase tracking-wide mb-2">
                    Habilidades
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {curriculo.habilidades.map((h, i) => (
                      <span
                        key={i}
                        className="text-xs bg-[#f1ece0] px-2.5 py-1 rounded"
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {curriculo.idiomas?.length > 0 && (
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wide mb-2">
                    Idiomas
                  </h2>
                  <div className="space-y-1">
                    {curriculo.idiomas.map((idm, i) => (
                      <p key={i} className="text-sm text-[#4a463f]">
                        {idm.idioma} — {idm.nivel}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-4">
              <button
                onClick={baixarPdf}
                disabled={baixandoPdf}
                className="flex-1 bg-brass hover:bg-brass-strong disabled:opacity-50 text-background font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2"
              >
                {baixandoPdf ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Download size={16} />
                )}
                {baixandoPdf ? "Gerando PDF..." : "Baixar PDF"}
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
