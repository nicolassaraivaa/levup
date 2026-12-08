"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  construtorReconhecimento,
  mensagemErroVoz,
  vozDisponivel,
  type ReconhecedorFala,
} from "@/lib/voz";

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
