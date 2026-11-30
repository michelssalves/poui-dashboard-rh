/** Contrato das mensagens do WebChannel (U_DashRhIni / U_DashRhDia no Protheus). */

/** DEMITIDO: demitido no mês até a data; só aparece na lista, fora do HC e das situações. */
export type Situacao = 'ATIVO' | 'FERIAS' | 'ATESTADO' | 'INSS' | 'RETIREE' | 'DEMITIDO';
export type Programa = '' | 'APRENDIZ' | 'ESTAGIARIO' | 'PCD';

export interface Envelope<T> {
  sucesso: boolean;
  mensagem: string;
  dados?: T;
}

export interface DadosInicio {
  filial: string;
  usuario: string;
  /** Data base do Protheus (AAAAMMDD): data de referência inicial. */
  dataBase: string;
}

export interface Indicadores {
  totalEmpresa: number;
  hc: number;
  budget: number;
  diferenca: number;
  ativo: number;
  ferias: number;
  atestado: number;
  inss: number;
  retiree: number;
  aprendizes: number;
  estagiarios: number;
  pcd: number;
  specialPrograms: number;
  officers: number;
  cmp: number;
  onLeave: number;
  /** Demitidos do dia 1 do mês até a data (fonte anterior a 25/11/2026 não manda). */
  demitidosMes?: number;
  /**
   * OGMO, no mês da data de referência: quem teve vínculo em algum dia do mês (admitidos e
   * demitidos no mês entram), menos quem passou o mês inteiro afastado (férias não tiram).
   */
  ogmo?: number;
  ogmoAdmitidos?: number;
  ogmoDemitidos?: number;
  ogmoAfastadosMes?: number;
  /** Primeiro e último dia do mês do OGMO (AAAAMMDD). */
  ogmoInicio?: string;
  ogmoFim?: string;
}

export interface Departamento {
  codigo: string;
  descricao: string;
  hc: number;
  budget: number;
  diferenca: number;
  ativo: number;
  ferias: number;
  atestado: number;
  inss: number;
  retiree: number;
}

export interface Pessoa {
  matricula: string;
  nome: string;
  admissao: string;
  centroCusto: string;
  descCusto: string;
  departamento: string;
  descDepto: string;
  funcao: string;
  situacao: Situacao;
  programa: Programa;
  officer: boolean;
  tipoAusencia: string;
  descAusencia: string;
  /** AAAAMMDD ou vazio. */
  inicio: string;
  fim: string;
  /** Duração da ausência em dias; null = sem data fim. */
  duracao: number | null;
  /** Dias de ausência até a data de referência. */
  diasNaData: number | null;
  /** Data da demissão (AAAAMMDD) do demitido no mês; vazio para quem está na empresa. */
  demissao?: string;
}

export interface Opcao {
  value: string;
  label: string;
}

export interface DadosDia {
  data: string;
  indicadores: Indicadores;
  departamentos: Departamento[];
  pessoas: Pessoa[];
  opcoes: {
    centrosCusto: Opcao[];
    departamentos: Opcao[];
    funcoes: Opcao[];
    /** Áreas (QB_XAREA do departamento na data); fonte antigo no RPO não manda. */
    areas?: Opcao[];
  };
}

export interface FiltroDia {
  data: string;
  centrosCusto: string[];
  departamentos: string[];
  funcoes: string[];
  areas: string[];
  /** Matrícula (começo) ou parte do nome; vazio = todos. */
  busca: string;
}
