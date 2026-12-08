import { renderToBuffer } from "@react-pdf/renderer";
import { CurriculoDocument } from "@/lib/pdf/CurriculoDocument";
import type { CurriculoGerado } from "@/lib/types";

// Da maior para a menor. A última ainda deixa o corpo do texto em ~7,5 pt.
export const ESCALAS_PDF = [1, 0.94, 0.88, 0.82, 0.76] as const;

// O @react-pdf/renderer grava cada página como um objeto "/Type /Page"
// (a árvore de páginas é "/Type /Pages", que a regex ignora).
export function contarPaginas(pdf: Buffer): number {
  return pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
}

/**
 * Gera o PDF tentando caber em uma página: começa no tamanho normal e
 * reduz fontes e espaçamentos aos poucos. Se nem a menor escala couber,
 * devolve o PDF nessa escala (com mais de uma página).
 */
export async function gerarPdfCurriculo(
  curriculo: CurriculoGerado,
): Promise<{ pdf: Buffer; escala: number; paginas: number }> {
  let resultado: { pdf: Buffer; escala: number; paginas: number } = {
    pdf: Buffer.alloc(0),
    escala: 1,
    paginas: 0,
  };
  for (const escala of ESCALAS_PDF) {
    const pdf = await renderToBuffer(CurriculoDocument({ curriculo, escala }));
    resultado = { pdf, escala, paginas: contarPaginas(pdf) };
    if (resultado.paginas <= 1) break;
  }
  return resultado;
}
