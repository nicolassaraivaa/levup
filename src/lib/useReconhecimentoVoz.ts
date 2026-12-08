"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  carregarVozesPortugues,
  construtorReconhecimento,
  erroDefinitivoVoz,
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
  // Enquanto for true, o microfone volta a ouvir sozinho quando o navegador o
  // encerra (silêncio prolongado, limite de tempo da sessão de voz).
  const desejado = useRef(false);
  const callback = useRef(aoReconhecer);

  useEffect(() => {
    callback.current = aoReconhecer;
  }, [aoReconhecer]);

  const iniciar = useCallback(() => {
    const Construtor = construtorReconhecimento();
    if (!Construtor) return;
    desejado.current = true;
    setErro("");

    const abrir = () => {
      if (!desejado.current) return;
      const anterior = reconhecedor.current;
      reconhecedor.current = null;
      anterior?.abort();

      const r = new Construtor();
      r.lang = "pt-BR";
      r.continuous = true;
      r.interimResults = true;
      let definitivo = false;
      r.onresult = (evento) => {
        let emAndamento = "";
        for (let i = evento.resultIndex; i < evento.results.length; i++) {
          const resultado = evento.results[i];
          if (resultado.isFinal) callback.current(resultado[0].transcript);
          else emAndamento += resultado[0].transcript;
        }
        setParcial(emAndamento);
      };
      r.onerror = (evento) => {
        if (erroDefinitivoVoz(evento.error)) {
          definitivo = true;
          desejado.current = false;
        }
        // Silêncio não é erro: o microfone só volta a ouvir.
        if (evento.error !== "no-speech") setErro(mensagemErroVoz(evento.error));
      };
      r.onend = () => {
        if (reconhecedor.current !== r) return; // substituído ou cancelado
        reconhecedor.current = null;
        setParcial("");
        if (desejado.current && !definitivo) {
          setTimeout(abrir, 250);
          return;
        }
        setOuvindo(false);
      };

      reconhecedor.current = r;
      setOuvindo(true);
      try {
        r.start();
      } catch {
        reconhecedor.current = null;
        desejado.current = false;
        setOuvindo(false);
        setErro(mensagemErroVoz("erro"));
      }
    };
    abrir();
  }, []);

  /** Para de ouvir e ainda entrega o que já foi falado. */
  const parar = useCallback(() => {
    desejado.current = false;
    reconhecedor.current?.stop();
  }, []);

  /** Para de ouvir descartando o que não foi finalizado (ex.: ao enviar). */
  const cancelar = useCallback(() => {
    desejado.current = false;
    const atual = reconhecedor.current;
    reconhecedor.current = null;
    atual?.abort();
    setOuvindo(false);
    setParcial("");
  }, []);

  useEffect(
    () => () => {
      desejado.current = false;
      reconhecedor.current?.abort();
    },
    [],
  );

  return { suportado, ouvindo, parcial, erro, iniciar, parar, cancelar };
}
