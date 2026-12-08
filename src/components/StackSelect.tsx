"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import {
  MAX_STACK,
  MAX_TAMANHO_TECNOLOGIA,
  STACKS,
  tecnologiaValida,
  textosStack,
  type AreaDiagnostico,
} from "@/lib/diagnostico";

/**
 * Escolha das tecnologias que o candidato usa na área (de 1 a MAX_STACK):
 * as sugestões da área ou uma tecnologia digitada em "Outra".
 */
export default function StackSelect({
  area,
  value,
  onChange,
}: {
  area: AreaDiagnostico;
  value: string[];
  onChange: (stack: string[]) => void;
}) {
  const [outra, setOutra] = useState("");
  const [erro, setErro] = useState("");
  const sugestoes = STACKS[area];
  const personalizadas = value.filter((t) => !sugestoes.includes(t));
  const cheia = value.length >= MAX_STACK;
  const textos = textosStack(area);

  function alternar(tecnologia: string) {
    setErro("");
    if (value.includes(tecnologia)) onChange(value.filter((t) => t !== tecnologia));
    else if (!cheia) onChange([...value, tecnologia]);
  }

  function adicionarOutra() {
    const nome = outra.trim().replace(/\s+/g, " ");
    if (!nome) return;
    if (!tecnologiaValida(area, nome)) {
      setErro("Use só o nome: letras, números e + # . / ( ) -.");
      return;
    }
    if (value.some((t) => t.toLowerCase() === nome.toLowerCase())) {
      setErro("Esse item já está na lista.");
      return;
    }
    if (cheia) {
      setErro(`Escolha no máximo ${MAX_STACK} ${textos.item}.`);
      return;
    }
    onChange([...value, nome]);
    setOutra("");
    setErro("");
  }

  const chip = (tecnologia: string, ativa: boolean, removivel = false) => (
    <button
      key={tecnologia}
      type="button"
      onClick={() => alternar(tecnologia)}
      disabled={!ativa && cheia}
      aria-pressed={ativa}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${
        ativa
          ? "border-brass bg-brass-wash text-brass-strong"
          : "border-hairline-strong text-ink-muted hover:border-ink-faint"
      }`}
    >
      {ativa && !removivel && <Check size={13} />}
      {tecnologia}
      {removivel && <X size={13} aria-label={`Remover ${tecnologia}`} />}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {sugestoes.map((t) => chip(t, value.includes(t)))}
        {personalizadas.map((t) => chip(t, true, true))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={outra}
          onChange={(e) => setOutra(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              adicionarOutra();
            }
          }}
          maxLength={MAX_TAMANHO_TECNOLOGIA}
          placeholder={textos.placeholder}
          aria-label={textos.placeholder}
          className="flex-1 min-w-0 bg-surface border border-hairline-strong rounded-lg px-3 py-2 text-sm text-ink placeholder-ink-faint focus:outline-none focus:border-brass"
        />
        <button
          type="button"
          onClick={adicionarOutra}
          disabled={!outra.trim() || cheia}
          className="flex items-center gap-1 rounded-lg border border-hairline-strong px-3 py-2 text-sm text-ink-muted hover:text-ink transition disabled:opacity-40"
        >
          <Plus size={14} />
          Adicionar
        </button>
      </div>
      <p className={`text-xs mt-1.5 ${erro ? "text-rust" : "text-ink-faint"}`}>
        {erro ||
          `Escolha de 1 a ${MAX_STACK} ${textos.item}. As perguntas serão feitas nelas.`}
      </p>
    </div>
  );
}
