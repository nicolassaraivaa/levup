"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  carregarVozesPortugues,
  construtorReconhecimento,
  mensagemErroVoz,
  vozDisponivel,
  type ReconhecedorFala,
} from "@/lib/voz";

const CHAVE_VOZ = "levup.voz";

/**
 * Vozes em português do navegador (da mais natural para a menos natural) e a
 * voz escolhida pelo usuário, guardada neste navegador.
 */
export function useVozesPortugues() {
  const [vozes, setVozes] = useState<SpeechSynthesisVoice[]>([]);
  const [escolhida, setEscolhida] = useState("");

  useEffect(() => {
    let ativo = true;
    carregarVozesPortugues().then((lista) => {
      if (!ativo) return;
      let salva = "";
      try {
        salva = localStorage.getItem(CHAVE_VOZ) ?? "";
      } catch {}
      setVozes(lista);
      setEscolhida(salva);
    });
    return () => {
      ativo = false;
    };
  }, []);

  const escolher = useCallback((nome: string) => {
    setEscolhida(nome);
    try {
      localStorage.setItem(CHAVE_VOZ, nome);
    } catch {}
  }, []);

  // Voz salva que não existe mais neste navegador: volta para a mais natural.
  const nomeVoz = vozes.some((v) => v.name === escolhida)
    ? escolhida
    : (vozes[0]?.name ?? "");

  return { vozes, nomeVoz, escolher };
}

const nadaParaAssinar = () => () => {};

/**
 * Reconhecimento de voz em português. `aoReconhecer` recebe cada trecho final
 * transcrito; `parcial` traz o trecho que ainda está sendo falado.
 */
export function useReconhecimentoVoz(aoReconhecer: (trecho: string) => void) {
  // No servidor não há navegador: começa como "sem suporte" e só confere no
  // cliente, sem diferença entre o HTML do servidor e o da hidratação.
  const suportado = useSyncExternalStore(nadaParaAssinar, vozDisponivel, () => false);
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState("");
  const [erro, setErro] = useState("");
  const reconhecedor = useRef<ReconhecedorFala | null>(null);
  const callback = useRef(aoReconhecer);

  useEffect(() => {
    callback.current = aoReconhecer;
  }, [aoReconhecer]);

  const iniciar = useCallback(() => {
    const Construtor = construtorReconhecimento();
    if (!Construtor) return;
    reconhecedor.current?.abort();

    const r = new Construtor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (evento) => {
      let emAndamento = "";
      for (let i = evento.resultIndex; i < evento.results.length; i++) {
        const resultado = evento.results[i];
        if (resultado.isFinal) callback.current(resultado[0].transcript);
        else emAndamento += resultado[0].transcript;
      }
      setParcial(emAndamento);
    };
    r.onerror = (evento) => setErro(mensagemErroVoz(evento.error));
    r.onend = () => {
      if (reconhecedor.current === r) reconhecedor.current = null;
      setOuvindo(false);
      setParcial("");
    };

    reconhecedor.current = r;
    setErro("");
    setOuvindo(true);
    try {
      r.start();
    } catch {
      reconhecedor.current = null;
      setOuvindo(false);
      setErro(mensagemErroVoz("erro"));
    }
  }, []);

  /** Para de ouvir e ainda entrega o que já foi falado. */
  const parar = useCallback(() => reconhecedor.current?.stop(), []);

  /** Para de ouvir descartando o que não foi finalizado (ex.: ao enviar). */
  const cancelar = useCallback(() => {
    reconhecedor.current?.abort();
    reconhecedor.current = null;
    setOuvindo(false);
    setParcial("");
  }, []);

  useEffect(() => () => reconhecedor.current?.abort(), []);

  return { suportado, ouvindo, parcial, erro, iniciar, parar, cancelar };
}
