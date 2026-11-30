import { Indicadores, Situacao } from './dashboard.model';

/**
 * Cartão detalhado que abre ao passar o cursor num indicador: de onde o número sai (linhas com
 * soma/subtração), o número em destaque, a barra de composição e uma frase de leitura.
 */

/** Tom do valor: `menos` sai em vermelho (o que é descontado), `mais` em verde. */
export type Tom = 'neutro' | 'menos' | 'mais';

export interface LinhaDica {
  rotulo: string;
  valor: number;
  /** Texto curto ao lado do rótulo (ex.: o percentual), em fonte monoespaçada. */
  nota?: string;
  sinal?: '+' | '−';
  tom?: Tom;
}

export interface SegmentoBarra {
  rotulo: string;
  valor: number;
  /** Classe de cor do segmento (seg-1 a seg-5). */
  cor: string;
}

export interface Dica {
  titulo: string;
  linhas: LinhaDica[];
  destaqueRotulo: string;
  destaqueValor: string;
  destaqueTom: Tom;
  destaqueDetalhe?: string;
  barra?: SegmentoBarra[];
  rodape: string;
}

/** O que a dica precisa saber de cada pessoa: situação no dia e motivo da ausência. */
export interface PessoaDica {
  situacao: Situacao;
  descAusencia: string;
}

const numero = (valor: number): string => valor.toLocaleString('pt-BR');

const percentual = (parte: number, todo: number): string =>
  todo > 0 ? `${(parte / todo * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '–';

/** Quantas pessoas por motivo numa situação, do maior para o menor; o excedente vira "Outros". */
function porMotivo(pessoas: PessoaDica[], situacao: Situacao, limite = 4): LinhaDica[] {
  const contagem = new Map<string, number>();

  for (const pessoa of pessoas) {
    if (pessoa.situacao === situacao) {
      const motivo = pessoa.descAusencia || 'Sem motivo informado';
      contagem.set(motivo, (contagem.get(motivo) ?? 0) + 1);
    }
  }

  const ordenado = [...contagem.entries()].sort((a, b) => b[1] - a[1]);
  const linhas = ordenado.slice(0, limite).map(([rotulo, valor]) => ({ rotulo, valor }));
  const resto = ordenado.slice(limite).reduce((soma, [, valor]) => soma + valor, 0);

  if (resto > 0) {
    linhas.push({ rotulo: 'Outros motivos', valor: resto });
  }

  return linhas;
}

export function montarDicas(ind: Indicadores, pessoas: PessoaDica[]): Record<string, Dica> {
  const ocupacao = percentual(ind.hc, ind.budget);
  const afastadosPorMotivo = porMotivo(pessoas, 'INSS', 3);

  return {
    HC: {
      titulo: 'Headcount na data',
      linhas: [
        { rotulo: 'Na empresa na data', valor: ind.totalEmpresa },
        { rotulo: 'Afastados (mais de 15 dias)', valor: ind.inss, sinal: '−', tom: 'menos' },
        { rotulo: 'Retirees', valor: ind.retiree, sinal: '−', tom: 'menos' },
        { rotulo: 'Trabalhando', valor: ind.ativo, nota: percentual(ind.ativo, ind.hc) },
        { rotulo: 'Em férias', valor: ind.ferias, nota: percentual(ind.ferias, ind.hc) },
        { rotulo: 'Ausência de até 15 dias', valor: ind.atestado, nota: percentual(ind.atestado, ind.hc) },
        // Informativo: quem saiu no mês até a data já não está no HC.
        ...(typeof ind.demitidosMes === 'number'
          ? [{ rotulo: 'Demitidos no mês (fora do HC)', valor: ind.demitidosMes, tom: 'menos' as Tom }]
          : [])
      ],
      destaqueRotulo: 'HC',
      destaqueValor: numero(ind.hc),
      destaqueTom: 'neutro',
      destaqueDetalhe: `${percentual(ind.hc, ind.totalEmpresa)} de quem está na empresa`,
      barra: [
        { rotulo: 'Trabalhando', valor: ind.ativo, cor: 'seg-1' },
        { rotulo: 'Férias', valor: ind.ferias, cor: 'seg-2' },
        { rotulo: 'Ausência ≤ 15 dias', valor: ind.atestado, cor: 'seg-3' },
        { rotulo: 'Afastados', valor: ind.inss, cor: 'seg-4' },
        { rotulo: 'Retirees', valor: ind.retiree, cor: 'seg-5' }
      ],
      rodape: 'Férias e ausências que ainda não passaram de 15 dias continuam no HC.'
    },
    BUDGET: {
      titulo: 'Quantidade orçada',
      linhas: [
        { rotulo: 'Budget do mês (BUDHEAD)', valor: ind.budget },
        { rotulo: 'HC na data', valor: ind.hc },
        { rotulo: 'Posições não ocupadas', nota: 'budget − HC', valor: Math.max(ind.budget - ind.hc, 0), tom: ind.budget > ind.hc ? 'menos' : 'neutro' }
      ],
      destaqueRotulo: 'Ocupação do budget',
      destaqueValor: ocupacao,
      destaqueTom: ind.hc > ind.budget ? 'menos' : 'mais',
      destaqueDetalhe: `${numero(ind.hc)} de ${numero(ind.budget)} posições`,
      barra: [
        { rotulo: 'HC', valor: Math.min(ind.hc, ind.budget), cor: 'seg-1' },
        { rotulo: 'Não ocupadas', valor: Math.max(ind.budget - ind.hc, 0), cor: 'seg-2' },
        { rotulo: 'Acima do budget', valor: Math.max(ind.hc - ind.budget, 0), cor: 'seg-4' }
      ],
      rodape: 'Orçamento anual da rotina BUDHEAD (Budget × Head Count), coluna do mês da data, com os filtros da tela. Não usa as vagas do Salesforce.'
    },
    DIFERENCA: {
      titulo: 'HC × Budget',
      linhas: [
        { rotulo: 'HC na data', valor: ind.hc },
        { rotulo: 'Budget do mês', valor: ind.budget, sinal: '−', tom: 'menos' }
      ],
      destaqueRotulo: 'Diferença',
      destaqueValor: `${ind.diferenca > 0 ? '+' : ''}${numero(ind.diferenca)}`,
      destaqueTom: ind.diferenca < 0 ? 'menos' : 'mais',
      destaqueDetalhe: `${percentual(Math.abs(ind.diferenca), ind.budget)} do budget`,
      rodape: ind.diferenca < 0
        ? 'Negativo: há menos gente que o orçado na BUDHEAD.'
        : 'Positivo: o quadro passou do orçado.'
    },
    CMP: {
      titulo: 'CMP Report',
      linhas: [
        { rotulo: 'HC na data', valor: ind.hc },
        { rotulo: 'Aprendizes', valor: ind.aprendizes, sinal: '−', tom: 'menos' },
        { rotulo: 'Estagiários', valor: ind.estagiarios, sinal: '−', tom: 'menos' },
        { rotulo: 'PCD', valor: ind.pcd, sinal: '−', tom: 'menos' },
        { rotulo: 'Officers (diretores)', valor: ind.officers, sinal: '−', tom: 'menos' }
      ],
      destaqueRotulo: 'CMP Report',
      destaqueValor: numero(ind.cmp),
      destaqueTom: 'mais',
      destaqueDetalhe: `${percentual(ind.cmp, ind.hc)} do HC`,
      barra: [
        { rotulo: 'CMP', valor: ind.cmp, cor: 'seg-1' },
        { rotulo: 'Special Programs', valor: ind.specialPrograms, cor: 'seg-3' },
        { rotulo: 'Officers', valor: ind.officers, cor: 'seg-4' }
      ],
      rodape: 'HC − Special Programs − Officers.'
    },
    SPECIAL: {
      titulo: 'Special Programs',
      linhas: [
        { rotulo: 'Aprendizes', valor: ind.aprendizes, nota: percentual(ind.aprendizes, ind.specialPrograms) },
        { rotulo: 'Estagiários', valor: ind.estagiarios, nota: percentual(ind.estagiarios, ind.specialPrograms) },
        { rotulo: 'PCD', valor: ind.pcd, nota: percentual(ind.pcd, ind.specialPrograms) }
      ],
      destaqueRotulo: 'Special Programs',
      destaqueValor: numero(ind.specialPrograms),
      destaqueTom: 'neutro',
      destaqueDetalhe: `${percentual(ind.specialPrograms, ind.hc)} do HC`,
      barra: [
        { rotulo: 'Aprendizes', valor: ind.aprendizes, cor: 'seg-1' },
        { rotulo: 'Estagiários', valor: ind.estagiarios, cor: 'seg-2' },
        { rotulo: 'PCD', valor: ind.pcd, cor: 'seg-3' }
      ],
      rodape: 'Só quem está no HC. Cada pessoa conta uma vez: aprendiz, depois estagiário, depois PCD.'
    },
    OFFICER: {
      titulo: 'Officers',
      linhas: [
        { rotulo: 'Diretores no HC', valor: ind.officers }
      ],
      destaqueRotulo: 'Officers',
      destaqueValor: numero(ind.officers),
      destaqueTom: 'neutro',
      destaqueDetalhe: `${percentual(ind.officers, ind.hc)} do HC`,
      rodape: 'Diretores não empregados (categoria eSocial 721/722). Regra em validação com o RH.'
    },
    ONLEAVE: {
      titulo: 'On Leave na data',
      linhas: [
        { rotulo: 'Afastados (mais de 15 dias)', valor: ind.inss },
        ...afastadosPorMotivo.map(linha => ({ ...linha, rotulo: `· ${linha.rotulo}` })),
        { rotulo: 'Em férias', valor: ind.ferias },
        { rotulo: 'Retirees', valor: ind.retiree },
        ...porMotivo(pessoas, 'RETIREE', 3).map(linha => ({ ...linha, rotulo: `· ${linha.rotulo}` }))
      ],
      destaqueRotulo: 'On Leave',
      destaqueValor: numero(ind.onLeave),
      destaqueTom: 'menos',
      destaqueDetalhe: `${percentual(ind.onLeave, ind.totalEmpresa)} de quem está na empresa`,
      barra: [
        { rotulo: 'Afastados', valor: ind.inss, cor: 'seg-4' },
        { rotulo: 'Férias', valor: ind.ferias, cor: 'seg-2' },
        { rotulo: 'Retirees', valor: ind.retiree, cor: 'seg-5' }
      ],
      rodape: 'Afastado: ausência que já passou de 15 dias corridos na data (ou sem data fim). '
        + 'Retirees: aposentadoria por invalidez e suspensões (017, 019 e C23).'
    },
    RETIREE: {
      titulo: 'Retirees',
      linhas: porMotivo(pessoas, 'RETIREE'),
      destaqueRotulo: 'Retirees',
      destaqueValor: numero(ind.retiree),
      destaqueTom: 'neutro',
      destaqueDetalhe: `${percentual(ind.retiree, ind.totalEmpresa)} de quem está na empresa`,
      rodape: 'Aposentadoria por invalidez e suspensões de contrato (tipos 017, 019 e C23). Não somam nos afastados.'
    },
    ATESTADO: {
      titulo: 'Ausências de até 15 dias',
      linhas: porMotivo(pessoas, 'ATESTADO'),
      destaqueRotulo: 'Ausências curtas',
      destaqueValor: numero(ind.atestado),
      destaqueTom: 'neutro',
      destaqueDetalhe: `${percentual(ind.atestado, ind.hc)} do HC`,
      rodape: 'Ainda não passaram de 15 dias corridos na data: continuam no HC.'
    },
    OGMO: {
      titulo: `OGMO (${mesAno(ind.ogmoInicio ?? '')})`,
      linhas: [
        { rotulo: 'Com vínculo em algum dia do mês', valor: (ind.ogmo ?? 0) + (ind.ogmoAfastadosMes ?? 0) },
        { rotulo: 'Afastados o mês inteiro', valor: ind.ogmoAfastadosMes ?? 0, sinal: '−', tom: 'menos' },
        { rotulo: 'Admitidos no mês (já contam)', valor: ind.ogmoAdmitidos ?? 0 },
        { rotulo: 'Demitidos no mês (já contam)', valor: ind.ogmoDemitidos ?? 0 }
      ],
      destaqueRotulo: 'Colaboradores no mês',
      destaqueValor: numero(ind.ogmo ?? 0),
      destaqueTom: 'neutro',
      destaqueDetalhe: `de ${dataCurta(ind.ogmoInicio ?? '')} a ${dataCurta(ind.ogmoFim ?? '')}`,
      rodape: 'Mês da data de referência. Basta 1 dia ativo no mês para contar; férias não tiram ninguém.'
    }
  };
}

/** AAAAMMDD -> MM/AAAA. */
function mesAno(data: string): string {
  return /^\d{8}$/.test(data ?? '') ? `${data.slice(4, 6)}/${data.slice(0, 4)}` : '';
}

/** AAAAMMDD -> DD/MM. */
function dataCurta(data: string): string {
  return /^\d{8}$/.test(data ?? '') ? `${data.slice(6, 8)}/${data.slice(4, 6)}` : '';
}
