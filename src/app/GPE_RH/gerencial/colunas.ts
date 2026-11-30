/**
 * Colunas do relatório, na ordem do layout do RH (planilha "novo Gerencial.xlsx"). O `campo` é o id
 * que o AdvPL conhece (GerRhColunas, no fonte TLPP do serviço). O AdvPL só devolve as colunas que o
 * usuário pode ver pelo nível de acesso do campo (o salário segue o R3_VALOR, nível 9): coluna
 * ausente na abertura simplesmente não aparece.
 *
 * Tipos: C texto, N valor (2 casas), Q número, D data (chega AAAAMMDD), S sim/não (chega S/N),
 * P período (chega AAAAMM).
 *
 * `padrao` diz como a coluna começa para quem nunca mexeu nas preferências (o gerenciador de colunas
 * da tabela liga ou esconde; o Excel sai com as colunas visíveis).
 */
export type TipoColuna = 'C' | 'N' | 'Q' | 'D' | 'S' | 'P';

export interface DefinicaoColuna {
  campo: string;
  titulo: string;
  tipo: TipoColuna;
  padrao: 'visivel' | 'oculta';
  /** Coluna nova do layout do RH: destaque no cabeçalho. */
  nova?: boolean;
  /**
   * Só na foto do dia, preenchida na tela com o que a consulta do quadro do dia (U_DashRhDia) já
   * trouxe; o AdvPL do relatório não a conhece, então não passa pelo nível de acesso.
   */
  local?: boolean;
  ajuda?: string;
}

/** Situação no mês (coluna SITUACAO), como o AdvPL devolve. Demitido tem filtro próprio. */
export const SITUACOES_MES: Record<string, string> = {
  ATIVO: 'Ativo',
  FERIAS: 'Férias',
  'AFASTADO TEMP.': 'Afastado temporário',
  'ATESTADO MEDICO': 'Atestado médico'
};

/** Situação na foto do dia (coluna SITUACAO com "data" no pedido): regra do quadro do dia. */
export const SITUACOES_DIA: Record<string, string> = {
  ATIVO: 'Trabalhando',
  FERIAS: 'Férias',
  AFASTADO: 'Afastado (> 15 dias)',
  'AUSENCIA ATE 15 DIAS': 'Ausência ≤ 15 dias',
  RETIREE: 'Retiree'
};

export const COLUNAS: DefinicaoColuna[] = [
  { campo: 'PERIODO', titulo: 'Período', tipo: 'P', padrao: 'visivel',
    ajuda: 'Mês consultado, ou a data na foto do dia' },
  { campo: 'FILIAL', titulo: 'Filial', tipo: 'C', padrao: 'oculta' },
  { campo: 'MATRICULA', titulo: 'Matrícula', tipo: 'C', padrao: 'visivel' },
  { campo: 'NOME', titulo: 'Nome do funcionário', tipo: 'C', padrao: 'visivel' },
  { campo: 'ADMISSAO', titulo: 'Data de admissão', tipo: 'D', padrao: 'visivel' },
  { campo: 'DEMISSAO', titulo: 'Data de demissão', tipo: 'D', padrao: 'visivel',
    ajuda: 'Preenchida para quem foi demitido (na foto do dia, os demitidos do mês)' },
  { campo: 'CC', titulo: 'Centro de custo', tipo: 'C', padrao: 'visivel',
    ajuda: 'Centro de custo na data (ou no fim do mês), pelas transferências' },
  { campo: 'DESC_CC', titulo: 'Descrição do centro de custo', tipo: 'C', padrao: 'visivel' },
  { campo: 'CARGO', titulo: 'Cargo', tipo: 'C', padrao: 'visivel' },
  { campo: 'FUNCAO', titulo: 'Função', tipo: 'C', padrao: 'visivel' },
  { campo: 'SITUACAO', titulo: 'Situação', tipo: 'C', padrao: 'visivel',
    ajuda: 'Foto do dia: situação na data (regra do quadro do dia). Mês a mês: ausência mais recente que cruza o mês' },
  { campo: 'AUSENCIA', titulo: 'Motivo da ausência', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Só na foto do dia: tipo da ausência em curso na data' },
  { campo: 'INICIO_AUS', titulo: 'Início da ausência', tipo: 'D', padrao: 'visivel', local: true },
  { campo: 'FIM_AUS', titulo: 'Fim da ausência', tipo: 'D', padrao: 'visivel', local: true },
  { campo: 'DIAS_NA_DATA', titulo: 'Dias corridos até a data', tipo: 'Q', padrao: 'visivel', local: true,
    ajuda: 'Dias da ausência do início até a data (mais de 15 = afastado)' },
  { campo: 'DURACAO_AUS', titulo: 'Duração da ausência', tipo: 'Q', padrao: 'oculta', local: true,
    ajuda: 'Dias do início ao fim da ausência; vazio quando não tem data fim' },
  { campo: 'PROGRAMA', titulo: 'Programa', tipo: 'C', padrao: 'visivel', local: true,
    ajuda: 'Aprendiz, estagiário, PCD ou officer (special programs do quadro do dia)' },
  { campo: 'MOTIVO', titulo: 'Motivo', tipo: 'C', padrao: 'visivel' },
  { campo: 'TIPO_RESC', titulo: 'Categoria de demissão', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Tipo de rescisão (Desc.Tp.Resc da SRG)' },
  { campo: 'ULT_MOV', titulo: 'Última movimentação funcional', tipo: 'D', padrao: 'visivel' },
  { campo: 'MULT_PPR', titulo: 'Múltiplo do PPR', tipo: 'Q', padrao: 'visivel' },
  { campo: 'JORNADA', titulo: 'Jornada mensal', tipo: 'C', padrao: 'visivel' },
  { campo: 'SINDICATO', titulo: 'Sindicato', tipo: 'C', padrao: 'visivel' },
  { campo: 'SALARIO', titulo: 'Salário nominal', tipo: 'N', padrao: 'visivel' },
  { campo: 'CPF', titulo: 'CPF', tipo: 'C', padrao: 'visivel' },
  { campo: 'RG', titulo: 'RG', tipo: 'C', padrao: 'oculta' },
  { campo: 'SEXO', titulo: 'Sexo', tipo: 'C', padrao: 'visivel' },
  { campo: 'RACA_COR', titulo: 'Raça/Cor', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'NASCIMENTO', titulo: 'Dt. nasc.', tipo: 'D', padrao: 'visivel' },
  { campo: 'ESCOLARIDADE', titulo: 'Escolaridade', tipo: 'C', padrao: 'visivel' },
  { campo: 'CBO', titulo: 'CBO', tipo: 'C', padrao: 'oculta' },
  { campo: 'CBO2002', titulo: 'CBO 2002', tipo: 'C', padrao: 'oculta' },
  { campo: 'DEFICIENTE', titulo: 'Deficiente?', tipo: 'S', padrao: 'visivel' },
  { campo: 'COTA_DEF', titulo: 'Cota def.', tipo: 'S', padrao: 'visivel' },
  // Colunas novas do layout do RH
  { campo: 'COD_DPTO', titulo: 'Cód. dpto', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Departamento na data (ou no fim do mês), pelas transferências' },
  { campo: 'DESC_DPTO', titulo: 'Desc. dpto', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'COD_DIRET', titulo: 'Cód. diretor', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'DESC_DIRET', titulo: 'Diretoria', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Descrição do código de diretor (ZA8)' },
  { campo: 'COD_DEPTO', titulo: 'Cód. depto', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'DESC_DEPTO', titulo: 'Departamento', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Descrição do código de departamento (ZA8)' },
  { campo: 'COD_AREA', titulo: 'Cód. área', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'DESC_AREA', titulo: 'Área', tipo: 'C', padrao: 'visivel', nova: true,
    ajuda: 'Descrição do código de área (ZA8)' },
  { campo: 'NATURALIDADE', titulo: 'Naturalidade', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'NACIONALIDADE', titulo: 'Nacionalidade', tipo: 'C', padrao: 'visivel', nova: true },
  { campo: 'MUNICIPIO', titulo: 'Município atual', tipo: 'C', padrao: 'visivel', nova: true }
];
