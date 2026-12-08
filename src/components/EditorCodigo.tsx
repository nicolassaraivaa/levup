"use client";

import { useEffect, useRef } from "react";
import { EditorView, basicSetup } from "codemirror";
import { EditorState, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { sql } from "@codemirror/lang-sql";
import { php } from "@codemirror/lang-php";
import { go } from "@codemirror/lang-go";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { csharp, dart, kotlin } from "@codemirror/legacy-modes/mode/clike";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { r } from "@codemirror/legacy-modes/mode/r";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";

/** Destaque de sintaxe de cada linguagem aceita nos exercícios. */
function linguagem(nome: string): Extension {
  switch (nome) {
    case "javascript":
      return javascript();
    case "jsx":
      return javascript({ jsx: true });
    case "typescript":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ typescript: true, jsx: true });
    case "python":
      return python();
    case "java":
      return java();
    case "cpp":
    case "c":
      return cpp();
    case "sql":
      return sql();
    case "php":
      return php();
    case "go":
      return go();
    case "html":
      return html();
    case "css":
      return css();
    case "csharp":
      return StreamLanguage.define(csharp);
    case "kotlin":
      return StreamLanguage.define(kotlin);
    case "dart":
      return StreamLanguage.define(dart);
    case "swift":
      return StreamLanguage.define(swift);
    case "ruby":
      return StreamLanguage.define(ruby);
    case "r":
      return StreamLanguage.define(r);
    case "rust":
      return StreamLanguage.define(rust);
    case "bash":
      return StreamLanguage.define(shell);
    case "powershell":
      return StreamLanguage.define(powerShell);
    default:
      return [];
  }
}

// Aparência alinhada ao tema do LevUp (tokens de globals.css).
const tema = EditorView.theme(
  {
    "&": {
      backgroundColor: "var(--background)",
      color: "var(--ink)",
      fontSize: "13px",
      border: "1px solid var(--hairline-strong)",
      borderRadius: "12px",
      overflow: "hidden",
    },
    "&.cm-focused": { outline: "none", borderColor: "var(--brass)" },
    ".cm-scroller": {
      fontFamily: "var(--font-plex-mono), ui-monospace, monospace",
      lineHeight: "1.6",
      minHeight: "240px",
      maxHeight: "420px",
    },
    ".cm-content": { caretColor: "var(--brass)", padding: "10px 0" },
    ".cm-cursor": { borderLeftColor: "var(--brass)" },
    ".cm-gutters": {
      backgroundColor: "var(--surface)",
      color: "var(--ink-faint)",
      border: "none",
      borderRight: "1px solid var(--hairline)",
    },
    ".cm-activeLine": { backgroundColor: "rgba(255, 255, 255, 0.03)" },
    ".cm-activeLineGutter": { backgroundColor: "rgba(255, 255, 255, 0.05)", color: "var(--ink)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "rgba(203, 155, 76, 0.25) !important",
    },
    ".cm-matchingBracket": { backgroundColor: "rgba(203, 155, 76, 0.2)", outline: "none" },
  },
  { dark: true },
);

/**
 * Editor de código das perguntas práticas do diagnóstico: destaque de sintaxe,
 * números de linha, indentação automática e Tab indentando. O conteúdo inicial
 * só é lido na montagem; para trocar de exercício, remonte (prop `key`).
 */
export default function EditorCodigo({
  valorInicial,
  linguagem: nomeLinguagem,
  onChange,
  rotulo,
}: {
  valorInicial: string;
  linguagem: string;
  onChange: (codigo: string) => void;
  rotulo: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const aoMudar = useRef(onChange);

  useEffect(() => {
    aoMudar.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: valorInicial,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          indentUnit.of("    "),
          EditorState.tabSize.of(4),
          linguagem(nomeLinguagem),
          syntaxHighlighting(oneDarkHighlightStyle),
          tema,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": rotulo }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) aoMudar.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    return () => view.destroy();
    // Só monta uma vez: trocar o exercício remonta o componente (key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={container} />;
}
