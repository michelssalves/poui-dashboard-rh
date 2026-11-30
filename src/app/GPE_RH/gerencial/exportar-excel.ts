import type { Alignment, Borders, Cell, Fill, Font, Row, Style, Workbook, Worksheet } from 'exceljs';
import type { RhValor } from './gerencial.model';
import type { DefinicaoColuna } from './colunas';

/** A cada quantas linhas a exportação devolve o controle à tela para atualizar o progresso. */
const LOTE_PROGRESSO = 2_000;

export type LinhaRh = Record<string, RhValor>;

/** Título e linha de contexto (filial, data, filtros, quando e por quem) no topo de cada aba. */
export interface CabecalhoExcel {
  titulo: string;
  contexto: string;
}

/**
 * Bloco de uma aba extra: título, tabela (com linha Total opcional) e, se houver, a imagem de um
 * gráfico à direita da tabela.
 */
export interface SecaoExcel {
  titulo: string;
  cabecalho: string[];
  /** numFmt de cada coluna da tabela. */
  formatos: string[];
  linhas: Array<Array<string | number | null>>;
  /** Linha Total somando as colunas numéricas (da segunda em diante). */
  total?: boolean;
  /** Linhas em destaque (negrito, fundo claro), pelo índice: ex. o card no meio do detalhe dele. */
  destaques?: number[];
  imagem?: { dataUrl: string; largura: number; altura: number };
}

/** Aba extra do Excel (indicadores, gráficos, tabelas do quadro), uma seção embaixo da outra. */
export interface AbaExcel {
  nome: string;
  secoes: SecaoExcel[];
  /** Largura de cada coluna da tabela (caracteres); a primeira costuma ser a do texto. */
  larguras?: number[];
}

/** Linha do cabeçalho da tabela principal: título, contexto, linha em branco, cabeçalho. */
const LINHA_CABECALHO = 4;
/** Altura padrão da linha do Excel em px (15 pt), para saber quantas linhas a imagem ocupa. */
const ALTURA_LINHA_PX = 20;

/** Paleta da tela (azul Protheus do tema PO-UI) em ARGB, como o ExcelJS pede. */
const COR = {
  marca: 'FF0C9ABE',
  marcaEscura: 'FF0A5E74',
  texto: 'FF1D2426',
  apoio: 'FF6B7780',
  zebra: 'FFF2F8FA',
  borda: 'FFD9E2E5',
  total: 'FFE3F2F7',
  branco: 'FFFFFFFF'
};

const FONTE = 'Calibri';

/**
 * Gera o .xlsx com a aba da tabela ("Quadro do dia" ou "Gerencial") e as abas extras que a tela
 * mandar (no quadro: indicadores, gráficos e departamentos). Um mês tem ~1.700 funcionários (PRD,
 * outubro/2026); um ano, ~20 mil linhas, longe do limite de linhas do Excel.
 *
 * Formatação no padrão das telas PO-UI (26/11/2026): título e contexto no topo, cabeçalho azul
 * congelado com filtro, linhas zebradas, total no fim com SUBTOTAL (respeita o filtro do Excel). Os
 * estilos são montados uma vez por coluna e reaproveitados. Códigos (matrícula, CC, CPF, CBO) vão
 * como texto para não perder zero à esquerda.
 */
export async function exportarExcel(
  linhas: LinhaRh[],
  colunas: DefinicaoColuna[],
  nomeArquivo: string,
  nomeAba: string,
  cabecalho: CabecalhoExcel,
  abasExtras: AbaExcel[],
  aoProgredir: (percentual: number) => void
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const planilha = workbook.addWorksheet(nomeAba, {
    views: [{ state: 'frozen', ySplit: LINHA_CABECALHO, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  });
  const estilos = colunas.map(coluna => estilosDaColuna(coluna));
  let processadas = 0;

  planilha.columns = colunas.map(coluna => ({ key: coluna.campo, width: larguraColuna(coluna, linhas) }));
  escreverTitulo(planilha, cabecalho, colunas.length);
  escreverCabecalhoTabela(planilha.getRow(LINHA_CABECALHO), colunas.map(coluna => coluna.titulo));
  planilha.autoFilter = {
    from: { row: LINHA_CABECALHO, column: 1 },
    to: { row: LINHA_CABECALHO, column: colunas.length }
  };

  for (const linha of linhas) {
    const registro = planilha.addRow(colunas.map(coluna => valorParaCelula(linha[coluna.campo], coluna)));
    const zebra = processadas % 2 === 1;

    colunas.forEach((_, i) => (registro.getCell(i + 1).style = zebra ? estilos[i].zebra : estilos[i].normal));
    processadas++;

    if (processadas % LOTE_PROGRESSO === 0) {
      aoProgredir(Math.round((processadas / linhas.length) * 85));
      await new Promise<void>(resolve => setTimeout(resolve));
    }
  }

  escreverTotal(planilha, colunas, linhas.length);

  for (const aba of abasExtras) {
    adicionarAba(workbook, cabecalho, aba);
  }

  aoProgredir(95);

  const buffer = await workbook.xlsx.writeBuffer();
  baixarArquivo(new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }), nomeArquivo);

  aoProgredir(100);
}

/** Normal e zebrado de cada coluna, criados uma vez só. */
function estilosDaColuna(coluna: DefinicaoColuna): Record<'normal' | 'zebra', Partial<Style>> {
  const base: Partial<Style> = {
    numFmt: formatoDaColuna(coluna),
    font: { name: FONTE, size: 10, color: { argb: COR.texto } },
    border: { bottom: { style: 'thin', color: { argb: COR.borda } } },
    alignment: { vertical: 'middle', horizontal: alinhamento(coluna) }
  };

  return { normal: base, zebra: { ...base, fill: preenchimento(COR.zebra) } };
}

/** Título grande e linha de contexto, mesclados sobre as primeiras colunas. */
function escreverTitulo(planilha: Worksheet, cabecalho: CabecalhoExcel, colunas: number): void {
  const ultima = Math.max(1, Math.min(colunas, 12));

  planilha.mergeCells(1, 1, 1, ultima);
  planilha.mergeCells(2, 1, 2, ultima);
  planilha.getRow(1).height = 26;
  planilha.getRow(2).height = 18;
  estilizar(planilha.getCell(1, 1), cabecalho.titulo, {
    font: { name: FONTE, size: 16, bold: true, color: { argb: COR.marcaEscura } },
    alignment: { vertical: 'middle' }
  });
  estilizar(planilha.getCell(2, 1), cabecalho.contexto, {
    font: { name: FONTE, size: 10, color: { argb: COR.apoio } },
    alignment: { vertical: 'middle' }
  });
}

function escreverCabecalhoTabela(linha: Row, titulos: string[]): void {
  const estilo: Partial<Style> = {
    font: { name: FONTE, size: 10, bold: true, color: { argb: COR.branco } },
    fill: preenchimento(COR.marca),
    alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
    border: { right: { style: 'thin', color: { argb: COR.branco } } }
  };

  linha.height = 30;
  titulos.forEach((titulo, i) => estilizar(linha.getCell(i + 1), titulo, estilo));
}

const ESTILO_TOTAL: Partial<Style> = {
  font: { name: FONTE, size: 10, bold: true, color: { argb: COR.marcaEscura } },
  fill: preenchimento(COR.total),
  border: { top: { style: 'medium', color: { argb: COR.marca } } }
};

/** Linha de total da tabela principal: quantidade de pessoas e a soma dos valores (salário etc.). */
function escreverTotal(planilha: Worksheet, colunas: DefinicaoColuna[], quantidade: number): void {
  if (quantidade === 0) {
    return;
  }

  const primeira = LINHA_CABECALHO + 1;
  const ultima = LINHA_CABECALHO + quantidade;
  const linha = planilha.getRow(ultima + 1);

  linha.height = 22;
  colunas.forEach((coluna, i) => {
    const letra = planilha.getColumn(i + 1).letter;
    const soma = i > 0 && coluna.tipo === 'N';
    let valor: Cell['value'] = null;

    if (i === 0) {
      valor = { formula: `"Total: "&SUBTOTAL(103,${letra}${primeira}:${letra}${ultima})&" pessoas"` };
    } else if (soma) {
      valor = { formula: `SUBTOTAL(109,${letra}${primeira}:${letra}${ultima})` };
    }

    estilizar(linha.getCell(i + 1), valor, {
      ...ESTILO_TOTAL,
      numFmt: soma ? formatoDaColuna(coluna) : 'General',
      alignment: { vertical: 'middle', horizontal: i === 0 ? 'left' : alinhamento(coluna) }
    });
  });
}

/**
 * Aba extra: título e contexto no topo, depois cada seção (título, tabela formatada, linha Total e a
 * imagem do gráfico à direita, quando houver). O ExcelJS não cria gráfico nativo do Excel: o gráfico
 * vai como imagem e a tabela ao lado permite montar um no Excel.
 */
function adicionarAba(workbook: Workbook, cabecalho: CabecalhoExcel, aba: AbaExcel): void {
  const planilha = workbook.addWorksheet(aba.nome, {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  });
  const colunasTabela = Math.max(...aba.secoes.map(secao => secao.cabecalho.length));
  let linha = 4;

  // Uma coluna estreita de folga entre a tabela e a imagem.
  planilha.columns = Array.from({ length: colunasTabela + 1 }, (_, i) => ({
    width: i === colunasTabela ? 3 : aba.larguras?.[i] ?? (i === 0 ? 34 : 14)
  }));
  escreverTitulo(planilha, { ...cabecalho, titulo: `${cabecalho.titulo} · ${aba.nome.toLowerCase()}` }, colunasTabela);

  for (const secao of aba.secoes) {
    planilha.getRow(linha).height = 22;
    estilizar(planilha.getCell(linha, 1), secao.titulo, {
      font: { name: FONTE, size: 13, bold: true, color: { argb: COR.marcaEscura } },
      alignment: { vertical: 'middle' }
    });
    linha++;

    const inicio = linha;

    escreverCabecalhoTabela(planilha.getRow(linha), secao.cabecalho);
    linha++;

    secao.linhas.forEach((valores, indice) => {
      const destaque = secao.destaques?.includes(indice) ?? false;

      valores.forEach((valor, i) => estilizar(planilha.getCell(linha, i + 1), valor, {
        numFmt: secao.formatos[i] ?? 'General',
        font: { name: FONTE, size: 10, bold: destaque, color: { argb: destaque ? COR.marcaEscura : COR.texto } },
        fill: destaque ? preenchimento(COR.total) : indice % 2 === 1 ? preenchimento(COR.zebra) : undefined,
        border: { bottom: { style: 'thin', color: { argb: COR.borda } } },
        alignment: { vertical: 'middle', horizontal: typeof valor === 'number' ? 'right' : 'left', indent: i > 0 || destaque ? 0 : 1 }
      }));
      linha++;
    });

    if (secao.total && secao.linhas.length > 0) {
      secao.cabecalho.forEach((_, i) => {
        const letra = planilha.getColumn(i + 1).letter;
        const numerica = secao.linhas.some(valores => typeof valores[i] === 'number');

        estilizar(planilha.getCell(linha, i + 1), i === 0
          ? 'Total'
          : numerica ? { formula: `SUM(${letra}${inicio + 1}:${letra}${linha - 1})` } : null, {
          ...ESTILO_TOTAL,
          numFmt: secao.formatos[i] ?? 'General',
          alignment: { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right' }
        });
      });
      linha++;
    }

    if (secao.imagem) {
      const imagem = workbook.addImage({
        base64: secao.imagem.dataUrl.replace(/^data:image\/png;base64,/, ''),
        extension: 'png'
      });

      planilha.addImage(imagem, {
        tl: { col: colunasTabela + 1, row: inicio - 1 },
        ext: { width: secao.imagem.largura, height: secao.imagem.altura }
      });
      linha = Math.max(linha, inicio + Math.ceil(secao.imagem.altura / ALTURA_LINHA_PX));
    }

    linha += 2;
  }
}

function estilizar(celula: Cell, valor: Cell['value'], estilo: Partial<Style>): void {
  celula.value = valor;
  celula.style = estilo;
}

function preenchimento(argb: string): Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function formatoDaColuna(coluna: DefinicaoColuna): string {
  switch (coluna.tipo) {
    case 'N':
      return '#,##0.00';
    // Geral: com '#,##0.##' o inteiro saía com a vírgula sobrando ("23,").
    case 'Q':
      return 'General';
    case 'D':
      return 'dd/mm/yyyy';
    default:
      return '@';
  }
}

function alinhamento(coluna: DefinicaoColuna): Alignment['horizontal'] {
  if (coluna.tipo === 'N' || coluna.tipo === 'Q') {
    return 'right';
  }

  return coluna.tipo === 'D' || coluna.tipo === 'S' || coluna.tipo === 'P' ? 'center' : 'left';
}

/** Largura pelo maior entre o título e uma amostra das linhas, entre 9 e 45 caracteres. */
function larguraColuna(coluna: DefinicaoColuna, linhas: LinhaRh[]): number {
  let maior = coluna.titulo.length * 0.9;

  for (const linha of linhas.slice(0, 300)) {
    const valor = linha[coluna.campo];
    const texto = typeof valor === 'number' && coluna.tipo === 'N'
      ? valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
      : String(valor ?? '');

    maior = Math.max(maior, texto.length);
  }

  return Math.min(45, Math.max(9, Math.ceil(maior) + 2));
}

/** Data chega como DD/MM/AAAA (já formatada para a tela) e vai para o Excel como data real. */
function valorParaCelula(valor: RhValor | undefined, coluna: DefinicaoColuna): RhValor | Date | null {
  if (valor === undefined || valor === null || valor === '') {
    return null;
  }

  if (coluna.tipo === 'D' && typeof valor === 'string' && valor.length === 10) {
    const [dia, mes, ano] = valor.split('/').map(Number);
    return new Date(Date.UTC(ano, mes - 1, dia));
  }

  if (coluna.tipo === 'C') {
    return String(valor);
  }

  return valor;
}

function baixarArquivo(blob: Blob, nomeArquivo: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
