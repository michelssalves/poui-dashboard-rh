import type {
  DadosDia,
  Departamento,
  FiltroDia,
  Indicadores,
  Opcao,
  Pessoa,
  Programa,
  Situacao
} from '../app/GPE_RH/dashboard/dashboard.model';
import { COLUNAS } from '../app/GPE_RH/gerencial/colunas';
import { RhValor, TIPOS_GERENCIAL } from '../app/GPE_RH/gerencial/gerencial.model';

/**
 * Simulador do Protheus para a demonstração: responde às mesmas mensagens do WebChannel que o
 * AdvPL responderia (abertura, foto do dia e as duas tabelas do relatório gerencial), com
 * funcionários fictícios gerados de forma determinística (a mesma data sempre devolve a mesma foto).
 * Simula também o nível de acesso: o salário (nível 9) só sai quando NIVEL_DEMO >= 9.
 */
const NIVEL_DEMO = 9;

export function instalar(): void {
  window.jsToAdvpl = (tipo: string, conteudo: string): boolean => {
    setTimeout(() => responder(tipo, conteudo), 250);
    return true;
  };

  responder('jstoadvplPar1', '');
}

function responder(tipo: string, conteudo: string): void {
  if (tipo === 'jstoadvplPar1') {
    const hoje = new Date();
    const dataBase = `${hoje.getFullYear()}${String(hoje.getMonth() + 1).padStart(2, '0')}${String(hoje.getDate()).padStart(2, '0')}`;

    window.advplToJs?.('dashboardRhInicio', JSON.stringify({
      sucesso: true,
      mensagem: '',
      dados: { filial: '01', usuario: 'demo', dataBase }
    }));
  } else if (tipo === 'consultarDia') {
    const filtro = JSON.parse(conteudo) as FiltroDia;

    window.advplToJs?.('dashboardRhDia', JSON.stringify({
      sucesso: true,
      mensagem: '',
      dados: montarDia(filtro)
    }));
  } else if (tipo === TIPOS_GERENCIAL.inicio.pedido) {
    window.advplToJs?.(TIPOS_GERENCIAL.inicio.resposta, JSON.stringify({
      sucesso: true,
      mensagem: '',
      dados: { filial: '01', usuario: 'demo', nivel: NIVEL_DEMO, campos: camposPermitidos() }
    }));
  } else if (tipo === TIPOS_GERENCIAL.dia.pedido || tipo === TIPOS_GERENCIAL.mes.pedido) {
    const { periodo, data } = JSON.parse(conteudo) as { periodo: string; data?: string };
    const campos = camposPermitidos();
    const itens = data ? gerarTabelaDia(data) : gerarTabelaMes(periodo);
    const linhas: RhValor[][] = itens.map(item => campos.map(campo => item[campo] ?? ''));
    const resposta = data ? TIPOS_GERENCIAL.dia.resposta : TIPOS_GERENCIAL.mes.resposta;

    window.advplToJs?.(resposta, JSON.stringify({
      sucesso: true,
      mensagem: '',
      periodo,
      campos,
      total: linhas.length,
      linhas,
      tempos: { historicos: 0.4, montagem: 0.2 }
    }));
  }
}

function camposPermitidos(): string[] {
  return COLUNAS.filter(c => !c.local).map(c => c.campo).filter(campo => campo !== 'SALARIO' || NIVEL_DEMO >= 9);
}

const AREAS = [
  { cod: 'OPS', desc: 'OPERACOES' },
  { cod: 'MNT', desc: 'MANUTENCAO' },
  { cod: 'ADM', desc: 'ADMINISTRATIVO' }
];
const SITUACAO_TABELA: Record<Situacao, string> = {
  DEMITIDO: 'DEMITIDO',
  ATIVO: 'ATIVO',
  FERIAS: 'FERIAS',
  ATESTADO: 'AUSENCIA ATE 15 DIAS',
  INSS: 'AFASTADO',
  RETIREE: 'RETIREE'
};

/** Linha do relatório gerencial com os dados de uma pessoa da foto do dia. */
/** Área fictícia da pessoa, fixa pela matrícula (quadro e tabela concordam). */
function areaDa(p: Pessoa): { cod: string; desc: string } {
  return AREAS[Number(p.matricula) % AREAS.length];
}

function linhaGerencial(p: Pessoa, i: number, periodo: string): Record<string, RhValor> {
  const area = areaDa(p);

  return {
    PERIODO: periodo, FILIAL: '01', MATRICULA: p.matricula, NOME: p.nome, ADMISSAO: p.admissao,
    CC: p.centroCusto, DESC_CC: p.descCusto, CARGO: p.funcao, FUNCAO: p.funcao,
    SITUACAO: SITUACAO_TABELA[p.situacao], AUSENCIA: p.descAusencia, DEMISSAO: p.demissao ?? '',
    MOTIVO: p.demissao ? 'Voluntario' : '', TIPO_RESC: '',
    ULT_MOV: '20250101', MULT_PPR: 1 + (i % 3) * 0.5, JORNADA: '220', SINDICATO: 'SINDICATO DEMONSTRACAO',
    SALARIO: 3500 + (i % 20) * 450, CPF: `000000000${String(i % 100).padStart(2, '0')}`, RG: `12345${i}`,
    SEXO: i % 2 ? 'Feminino' : 'Masculino', RACA_COR: ['Branca', 'Parda', 'Preta', 'Amarela'][i % 4],
    NASCIMENTO: `19${80 + (i % 20)}0615`, ESCOLARIDADE: 'SUPERIOR COMPLETO', CBO: '25205', CBO2002: '252105',
    DEFICIENTE: p.programa === 'PCD' ? 'S' : 'N', COTA_DEF: p.programa === 'PCD' ? 'S' : 'N',
    COD_DPTO: p.departamento, DESC_DPTO: p.descDepto, COD_DIRET: 'DIR01', DESC_DIRET: 'DIRETORIA DIR01',
    COD_DEPTO: p.departamento, DESC_DEPTO: p.descDepto, COD_AREA: area.cod, DESC_AREA: area.desc,
    NATURALIDADE: i % 2 ? 'CURITIBA' : 'LONDRINA', NACIONALIDADE: 'BRASIL', MUNICIPIO: 'LONDRINA'
  };
}

/** Tabela da data: as mesmas pessoas da foto do dia (sem filtro: o quadro filtra pelo recorte). */
function gerarTabelaDia(data: string): Array<Record<string, RhValor>> {
  const dia = montarDia({ data, centrosCusto: [], departamentos: [], funcoes: [], areas: [], busca: '' });

  return dia.pessoas.map((p, i) => linhaGerencial(p, i, data));
}

/** Mês a mês: a foto do último dia do mês, com a situação no mês e alguns demitidos. */
function gerarTabelaMes(periodo: string): Array<Record<string, RhValor>> {
  const ultimo = new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(4, 6)), 0).getDate();
  const data = `${periodo}${String(ultimo).padStart(2, '0')}`;
  const situacaoMes: Record<Situacao, string> = {
    ATIVO: 'ATIVO', FERIAS: 'FERIAS', ATESTADO: 'ATESTADO MEDICO', INSS: 'AFASTADO TEMP.', RETIREE: 'AFASTADO TEMP.',
    DEMITIDO: 'DEMITIDO'
  };

  return montarDia({ data, centrosCusto: [], departamentos: [], funcoes: [], areas: [], busca: '' }).pessoas.map((p, i) => {
    const demitido = i % 97 === 5;

    return {
      ...linhaGerencial(p, i, periodo),
      SITUACAO: demitido ? 'DEMITIDO' : situacaoMes[p.situacao],
      AUSENCIA: '',
      DEMISSAO: demitido ? `${periodo}20` : '',
      MOTIVO: demitido ? 'Voluntario' : ''
    };
  });
}

const DEPTOS: Opcao[] = [
  { value: 'OPE', label: 'OPERACOES' },
  { value: 'MAN', label: 'MANUTENCAO' },
  { value: 'LOG', label: 'LOGISTICA' },
  { value: 'FIN', label: 'FINANCEIRO' },
  { value: 'TI', label: 'TECNOLOGIA' },
  { value: 'RH', label: 'RECURSOS HUMANOS' }
];
const CCS: Opcao[] = [
  { value: '1001', label: 'OPERACAO DE PATIO' },
  { value: '1002', label: 'OFICINA' },
  { value: '2001', label: 'ADMINISTRATIVO' }
];
const FUNCOES: Opcao[] = [
  { value: '00101', label: 'OPERADOR' },
  { value: '00102', label: 'MECANICO' },
  { value: '00201', label: 'ANALISTA' },
  { value: '00301', label: 'APRENDIZ' },
  { value: '00302', label: 'ESTAGIARIO' },
  { value: '00901', label: 'DIRETOR' }
];
const PESOS_DEPTO = [40, 25, 15, 8, 7, 5];
const BUDGET_DEPTO = [520, 320, 200, 95, 90, 60];
const NOMES = ['ANA', 'BRUNO', 'CARLA', 'DIEGO', 'ELISA', 'FABIO', 'GABRIELA', 'HUGO', 'ISABEL', 'JOAO',
  'KARINA', 'LUCAS', 'MARINA', 'NELSON', 'OLIVIA', 'PAULO', 'RAFAELA', 'SERGIO', 'TATIANA', 'VITOR'];
const SOBRENOMES = ['SOUZA', 'LIMA', 'REIS', 'NUNES', 'ROCHA', 'MELO', 'DIAS', 'PINTO', 'COSTA', 'VIEIRA',
  'ALVES', 'PRADO', 'MOURA', 'CARDOSO', 'TEIXEIRA'];
const TOTAL = 1280;

/** Gerador pseudoaleatório com semente: a mesma data gera a mesma foto. */
function gerador(semente: number): () => number {
  let s = semente % 2147483647 || 1;

  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function somarDias(aaaammdd: string, dias: number): string {
  const d = new Date(Number(aaaammdd.slice(0, 4)), Number(aaaammdd.slice(4, 6)) - 1, Number(aaaammdd.slice(6, 8)) + dias);

  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function escolherPeso(pesos: number[], sorteio: number): number {
  const total = pesos.reduce((a, b) => a + b, 0);
  let acumulado = 0;

  for (let i = 0; i < pesos.length; i++) {
    acumulado += pesos[i] / total;

    if (sorteio < acumulado) {
      return i;
    }
  }

  return pesos.length - 1;
}

function gerarPessoa(i: number, data: string, aleatorio: () => number): Pessoa {
  const iDepto = escolherPeso(PESOS_DEPTO, aleatorio());
  const cc = CCS[iDepto < 2 ? iDepto : 2];
  const sorteio = aleatorio();
  let programa: Programa = '';
  let funcao = FUNCOES[iDepto < 2 ? iDepto : 2];
  let officer = false;

  if (sorteio < 0.04) {
    programa = 'APRENDIZ';
    funcao = FUNCOES[3];
  } else if (sorteio < 0.06) {
    programa = 'ESTAGIARIO';
    funcao = FUNCOES[4];
  } else if (sorteio < 0.105) {
    programa = 'PCD';
  } else if (i < 3) {
    officer = true;
    funcao = FUNCOES[5];
  }

  let situacao: Situacao = 'ATIVO';
  let tipo = '';
  let descricao = '';
  let inicio = '';
  let fim = '';
  let duracao: number | null = null;
  const ausencia = aleatorio();

  if (ausencia < 0.06) {
    situacao = 'FERIAS';
    tipo = '001';
    descricao = 'Férias';
    duracao = 30;
    inicio = somarDias(data, -Math.floor(aleatorio() * 29));
    fim = somarDias(inicio, duracao - 1);
  } else if (ausencia < 0.095) {
    situacao = 'INSS';
    tipo = '004';
    descricao = 'Afastamento temporário por doença';
    inicio = somarDias(data, -Math.floor(16 + aleatorio() * 200));

    if (aleatorio() < 0.7) {
      duracao = null;
    } else {
      duracao = 60 + Math.floor(aleatorio() * 120);
      fim = somarDias(inicio, duracao - 1);

      if (fim < data) {
        fim = somarDias(data, 10);
        duracao = null;
      }
    }
  } else if (ausencia < 0.1) {
    situacao = 'ATESTADO';
    tipo = '004';
    descricao = 'Afastamento temporário por doença';
    duracao = 1 + Math.floor(aleatorio() * 15);
    inicio = somarDias(data, -Math.floor(aleatorio() * duracao));
    fim = somarDias(inicio, duracao - 1);
  } else if (ausencia < 0.109) {
    situacao = 'RETIREE';
    const suspensao = aleatorio() < 0.4;
    tipo = suspensao ? '019' : '017';
    descricao = suspensao ? 'Suspensão de contrato' : 'Aposentadoria por invalidez';
    inicio = somarDias(data, -Math.floor(200 + aleatorio() * 900));
  }

  const nome = `${NOMES[Math.floor(aleatorio() * NOMES.length)]} ${SOBRENOMES[Math.floor(aleatorio() * SOBRENOMES.length)]}`;
  const diasNaData = inicio
    ? Math.round((new Date(`${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6, 8)}`).getTime()
      - new Date(`${inicio.slice(0, 4)}-${inicio.slice(4, 6)}-${inicio.slice(6, 8)}`).getTime()) / 86_400_000) + 1
    : null;

  return {
    matricula: String(1000 + i).padStart(6, '0'),
    nome,
    admissao: '20200101',
    centroCusto: cc.value,
    descCusto: cc.label,
    departamento: DEPTOS[iDepto].value,
    descDepto: DEPTOS[iDepto].label,
    funcao: funcao.label,
    situacao,
    programa,
    officer,
    tipoAusencia: tipo,
    descAusencia: descricao,
    inicio,
    fim,
    duracao,
    diasNaData
  };
}

function montarDia(filtro: FiltroDia): DadosDia {
  const aleatorio = gerador(Number(filtro.data));
  const todos = Array.from({ length: TOTAL }, (_, i) => gerarPessoa(i, filtro.data, aleatorio));
  const passa = (lista: string[], codigo: string) => lista.length === 0 || lista.includes(codigo);
  const codigoFuncao = (descricao: string) => FUNCOES.find(f => f.label === descricao)?.value ?? '';
  const pessoas = todos.filter(p => passa(filtro.centrosCusto, p.centroCusto)
    && passa(filtro.departamentos, p.departamento) && passa(filtro.funcoes, codigoFuncao(p.funcao))
    && passa(filtro.areas, areaDa(p).cod)
    && (!filtro.busca || p.matricula.startsWith(filtro.busca) || p.nome.includes(filtro.busca.toUpperCase())));

  const ind: Indicadores = {
    totalEmpresa: 0, hc: 0, budget: 0, diferenca: 0, ativo: 0, ferias: 0, atestado: 0, inss: 0, retiree: 0,
    aprendizes: 0, estagiarios: 0, pcd: 0, specialPrograms: 0, officers: 0, cmp: 0, onLeave: 0,
    ogmo: 0, ogmoAdmitidos: 0, ogmoDemitidos: 0, ogmoAfastadosMes: 0, ogmoInicio: '', ogmoFim: '', demitidosMes: 0
  };
  const porDepto = new Map<string, Departamento>();

  DEPTOS.forEach((d, i) => {
    const budget = passa(filtro.departamentos, d.value) && filtro.funcoes.length === 0 && filtro.centrosCusto.length === 0
      && filtro.areas.length === 0
      ? BUDGET_DEPTO[i] : 0;

    porDepto.set(d.value, {
      codigo: d.value, descricao: d.label, hc: 0, budget, diferenca: 0,
      ativo: 0, ferias: 0, atestado: 0, inss: 0, retiree: 0
    });
  });

  // Demitidos no mês até a data: 1 a cada 90, só na lista (fora do HC e das situações).
  const dia = Number(filtro.data.slice(6, 8));

  pessoas.forEach((p, i) => {
    if (i % 90 === 7 && dia > 1) {
      p.situacao = 'DEMITIDO';
      p.demissao = `${filtro.data.slice(0, 6)}${String(1 + (i % (dia - 1))).padStart(2, '0')}`;
    }
  });

  for (const p of pessoas) {
    if (p.situacao === 'DEMITIDO') {
      ind.demitidosMes = (ind.demitidosMes ?? 0) + 1;
      continue;
    }

    const depto = porDepto.get(p.departamento)!;
    const chave = p.situacao.toLowerCase() as 'ativo' | 'ferias' | 'atestado' | 'inss' | 'retiree';
    const noHc = p.situacao !== 'INSS' && p.situacao !== 'RETIREE';

    ind.totalEmpresa++;
    ind[chave]++;
    depto[chave]++;

    if (noHc) {
      ind.hc++;
      depto.hc++;
      ind.aprendizes += p.programa === 'APRENDIZ' ? 1 : 0;
      ind.estagiarios += p.programa === 'ESTAGIARIO' ? 1 : 0;
      ind.pcd += p.programa === 'PCD' ? 1 : 0;
      ind.officers += p.officer ? 1 : 0;
    }
  }

  const departamentos = [...porDepto.values()];

  departamentos.forEach(d => {
    d.diferenca = d.hc - d.budget;
    ind.budget += d.budget;
  });

  ind.specialPrograms = ind.aprendizes + ind.estagiarios + ind.pcd;
  ind.cmp = ind.hc - ind.specialPrograms - ind.officers;
  ind.onLeave = ind.inss + ind.ferias + ind.retiree;
  ind.diferenca = ind.hc - ind.budget;

  // OGMO do mês da data: quem está na empresa, mais uns demitidos no mês, menos quem tem afastamento
  // que começou antes do mês e não tem fim (passou o mês inteiro afastado).
  const ultimo = new Date(Number(filtro.data.slice(0, 4)), Number(filtro.data.slice(4, 6)), 0).getDate();

  const inicioMes = `${filtro.data.slice(0, 6)}01`;
  const afastadosMes = pessoas.filter(p => (p.situacao === 'INSS' || p.situacao === 'RETIREE')
    && p.inicio < inicioMes && !p.fim).length;
  const demitidos = Math.round(pessoas.length * 0.012);

  ind.ogmoInicio = inicioMes;
  ind.ogmoFim = `${filtro.data.slice(0, 6)}${String(ultimo).padStart(2, '0')}`;
  ind.ogmoAfastadosMes = afastadosMes;
  ind.ogmoDemitidos = demitidos;
  ind.ogmoAdmitidos = Math.round(pessoas.length * 0.015);
  ind.ogmo = pessoas.length + demitidos - afastadosMes;

  return {
    data: filtro.data,
    indicadores: ind,
    departamentos,
    pessoas,
    opcoes: {
      centrosCusto: CCS.map(o => ({ value: o.value, label: `${o.value} - ${o.label}` })),
      departamentos: DEPTOS.map(o => ({ value: o.value, label: `${o.value} - ${o.label}` })),
      funcoes: FUNCOES.map(o => ({ value: o.value, label: `${o.value} - ${o.label}` })),
      areas: AREAS.map(o => ({ value: o.cod, label: `${o.cod} - ${o.desc}` }))
    }
  };
}
