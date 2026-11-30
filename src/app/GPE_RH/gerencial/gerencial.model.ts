/** Contrato das mensagens do relatório gerencial no WebChannel (U_GerRhIni / U_GerRhMes no Protheus). */

/** null = sem valor numa coluna numérica (ex.: dias de uma ausência que não existe). */
export type RhValor = string | number | null;

export type LinhaRh = Record<string, RhValor>;

export interface RhInicioEnvelope {
  sucesso: boolean;
  mensagem: string;
  dados?: {
    filial: string;
    usuario: string;
    nivel: number;
    campos: string[];
  };
}

export interface RhMesEnvelope {
  sucesso: boolean;
  mensagem: string;
  periodo?: string;
  campos?: string[];
  total?: number;
  linhas?: RhValor[][];
  tempos?: { historicos: number; montagem: number };
}

/**
 * Tipos das mensagens. A foto do dia e o mês a mês usam o mesmo U_GerRhMes, mas com tipos de
 * resposta diferentes: as duas tabelas ficam na mesma tela e cada uma só lê a sua.
 */
export const TIPOS_GERENCIAL = {
  inicio: { pedido: 'gerencialInicio', resposta: 'gerencialRhInicio' },
  dia: { pedido: 'consultarFoto', resposta: 'gerencialRhFoto' },
  mes: { pedido: 'consultarMes', resposta: 'gerencialRhMes' }
} as const;
