import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CurriculoGerado } from "@/lib/types";

const BRASS = "#9c7a3c";
const INK = "#1c1a17";
const INK_MUTED = "#4a463f";
const HAIRLINE = "#d8d2c4";

// Os tamanhos abaixo são os da escala 1. A rota do PDF gera o documento de
// novo com escalas menores quando o currículo não cabe em uma página.
const cacheEstilos = new Map<number, ReturnType<typeof criarEstilos>>();

function estilosDaEscala(escala: number) {
  let estilos = cacheEstilos.get(escala);
  if (!estilos) {
    estilos = criarEstilos(escala);
    cacheEstilos.set(escala, estilos);
  }
  return estilos;
}

function criarEstilos(e: number) {
  // Arredonda para não gerar medidas como 9.499999.
  const t = (n: number) => Math.round(n * e * 100) / 100;
  return StyleSheet.create({
    page: {
      paddingTop: t(40),
      paddingBottom: t(40),
      paddingHorizontal: t(44),
      fontFamily: "Helvetica",
      fontSize: t(10),
      color: INK,
    },
    nome: {
      fontFamily: "Helvetica-Bold",
      fontSize: t(22),
      color: INK,
    },
    titulo: {
      fontSize: t(12),
      color: BRASS,
      marginTop: t(2),
    },
    contatoLinha: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginTop: t(8),
      gap: t(10),
    },
    contatoItem: {
      fontSize: t(9),
      color: INK_MUTED,
    },
    divisor: {
      borderBottomWidth: 1,
      borderBottomColor: HAIRLINE,
      marginTop: t(14),
      marginBottom: t(14),
    },
    secaoTitulo: {
      fontFamily: "Helvetica-Bold",
      fontSize: t(11),
      color: INK,
      textTransform: "uppercase",
      letterSpacing: 1,
      marginBottom: t(8),
    },
    resumo: {
      fontSize: t(10),
      color: INK_MUTED,
      lineHeight: 1.5,
    },
    bloco: {
      marginBottom: t(12),
    },
    experiencia: {
      marginBottom: t(10),
    },
    formacaoItem: {
      marginBottom: t(6),
    },
    linhaEntreItens: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    cargo: {
      fontFamily: "Helvetica-Bold",
      fontSize: t(10.5),
      color: INK,
    },
    empresa: {
      fontSize: t(9.5),
      color: BRASS,
      marginTop: t(1),
    },
    periodo: {
      fontSize: t(9),
      color: INK_MUTED,
    },
    bullet: {
      flexDirection: "row",
      marginTop: t(4),
      paddingLeft: t(2),
    },
    bulletMarcador: {
      fontSize: t(9.5),
      color: BRASS,
      marginRight: t(6),
    },
    bulletTexto: {
      fontSize: t(9.5),
      color: INK_MUTED,
      flex: 1,
      lineHeight: 1.4,
    },
    habilidadesWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: t(6),
    },
    habilidadeTag: {
      fontSize: t(8.5),
      color: INK,
      backgroundColor: "#f1ece0",
      paddingVertical: t(3),
      paddingHorizontal: t(7),
      borderRadius: 3,
    },
    idiomaLinha: {
      fontSize: t(9.5),
      color: INK_MUTED,
      marginBottom: t(3),
    },
  });
}

export function CurriculoDocument({
  curriculo,
  escala = 1,
}: {
  curriculo: CurriculoGerado;
  escala?: number;
}) {
  const styles = estilosDaEscala(escala);
  const contatos = [
    curriculo.contato.email,
    curriculo.contato.telefone,
    curriculo.contato.localizacao,
    curriculo.contato.linkedin,
    curriculo.contato.github,
  ].filter(Boolean);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.nome}>{curriculo.nome}</Text>
        {curriculo.titulo ? (
          <Text style={styles.titulo}>{curriculo.titulo}</Text>
        ) : null}
        <View style={styles.contatoLinha}>
          {contatos.map((c, i) => (
            <Text key={i} style={styles.contatoItem}>
              {c}
              {i < contatos.length - 1 ? "  ·" : ""}
            </Text>
          ))}
        </View>

        <View style={styles.divisor} />

        {curriculo.resumo && (
          <View style={styles.bloco}>
            <Text style={styles.secaoTitulo}>Resumo</Text>
            <Text style={styles.resumo}>{curriculo.resumo}</Text>
          </View>
        )}

        {curriculo.experiencias?.length > 0 && (
          <View style={styles.bloco}>
            <Text style={styles.secaoTitulo}>Experiência</Text>
            {curriculo.experiencias.map((exp, i) => (
              <View key={i} style={styles.experiencia} wrap={false}>
                <View style={styles.linhaEntreItens}>
                  <View>
                    <Text style={styles.cargo}>{exp.cargo}</Text>
                    <Text style={styles.empresa}>{exp.empresa}</Text>
                  </View>
                  <Text style={styles.periodo}>{exp.periodo}</Text>
                </View>
                {exp.bullets?.map((b, j) => (
                  <View key={j} style={styles.bullet}>
                    <Text style={styles.bulletMarcador}>›</Text>
                    <Text style={styles.bulletTexto}>{b}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}

        {curriculo.formacao?.length > 0 && (
          <View style={styles.bloco}>
            <Text style={styles.secaoTitulo}>Formação</Text>
            {curriculo.formacao.map((f, i) => (
              <View key={i} style={[styles.linhaEntreItens, styles.formacaoItem]}>
                <View>
                  <Text style={styles.cargo}>{f.curso}</Text>
                  <Text style={styles.empresa}>{f.instituicao}</Text>
                </View>
                <Text style={styles.periodo}>{f.periodo}</Text>
              </View>
            ))}
          </View>
        )}

        {curriculo.habilidades?.length > 0 && (
          <View style={styles.bloco} wrap={false}>
            <Text style={styles.secaoTitulo}>Habilidades</Text>
            <View style={styles.habilidadesWrap}>
              {curriculo.habilidades.map((h, i) => (
                <Text key={i} style={styles.habilidadeTag}>
                  {h}
                </Text>
              ))}
            </View>
          </View>
        )}

        {curriculo.idiomas?.length > 0 && (
          <View style={styles.bloco} wrap={false}>
            <Text style={styles.secaoTitulo}>Idiomas</Text>
            {curriculo.idiomas.map((idm, i) => (
              <Text key={i} style={styles.idiomaLinha}>
                {idm.idioma} — {idm.nivel}
              </Text>
            ))}
          </View>
        )}
      </Page>
    </Document>
  );
}
