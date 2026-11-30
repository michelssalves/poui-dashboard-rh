import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PoButtonModule,
  PoFieldModule,
  PoLoadingModule,
  PoMultiselectFilterMode,
  PoNotificationService,
  PoTableColumn,
  PoTableModule
} from '@po-ui/ng-components';
import type { WebChannelStatus } from '../../../main';
import { GraficoColunasComponent, SerieColunas } from '../compartilhado/grafico-colunas.component';
import { AbaExcel, CabecalhoExcel } from '../gerencial/exportar-excel';
import { GerencialComponent } from '../gerencial/gerencial.component';
import { LinhaRh, TIPOS_GERENCIAL } from '../gerencial/gerencial.model';
import {
  DadosDia,
  DadosInicio,
  Departamento,
  Envelope,
  FiltroDia,
  Indicadores,
  Opcao,
  Pessoa
} from './dashboard.model';
import { Dica, montarDicas } from './dicas';

/** Tempo sem resposta da abertura da tela até avisar que o WebChannel provavelmente se perdeu. */
const ESPERA_INICIO_MS = 30_000;

/** Tempo sem resposta da consulta do dia até desistir. */
const ESPERA_DIA_MS = 120_000;

/** Quantos departamentos entram no gráfico HC × Budget (os de maior budget). */
const DEPTOS_NO_GRAFICO = 30;

/** Recorte da tabela da data, escolhido ao clicar num indicador. */
type Recorte = 'TODOS' | 'HC' | 'CMP' | 'SPECIAL' | 'OFFICER' | 'ONLEAVE' | 'INSS' | 'FERIAS' | 'ATESTADO' | 'RETIREE'
  | 'DEMITIDOS';

interface Cartao {
  titulo: string;
  valor: number;
  /** Cartão detalhado que abre com o cursor em cima (dicas.ts). */
  dica?: Dica;
  recorte?: Recorte;
  destaque?: 'positivo' | 'negativo';
}

/** Pessoa da foto do dia com o programa em texto (dicas e colunas locais da tabela). */
interface LinhaPessoa extends Pessoa {
  programaTexto: string;
}

const TITULO_RECORTE: Record<Recorte, string> = {
  TODOS: 'Todos (na empresa e demitidos no mês)',
  HC: 'HC',
  CMP: 'CMP Report',
  SPECIAL: 'Special Programs',
  OFFICER: 'Officers',
  ONLEAVE: 'On Leave (afastados + férias + retirees)',
  INSS: 'Afastados',
  FERIAS: 'Em férias',
  ATESTADO: 'Ausências de até 15 dias',
  RETIREE: 'Retirees',
  DEMITIDOS: 'Demitidos no mês'
};

const TEXTO_PROGRAMA: Record<string, string> = {
  APRENDIZ: 'Aprendiz',
  ESTAGIARIO: 'Estagiário',
  PCD: 'PCD'
};

@Component({
  selector: 'rh-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PoButtonModule,
    GraficoColunasComponent,
    PoFieldModule,
    PoLoadingModule,
    PoTableModule,
    GerencialComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {
  @ViewChild('gerencialDia') private gerencialDia?: GerencialComponent;
  @ViewChild('graficoDeptos') private graficoDeptos?: GraficoColunasComponent;

  protected iniciando = true;
  protected consultando = false;
  protected erroInicio: string | null = null;
  protected filial = '';
  private usuario = '';

  /** Filtros (data no formato do po-datepicker: AAAA-MM-DD). */
  protected dataRef = '';
  protected centrosCusto: string[] = [];
  protected departamentos: string[] = [];
  protected funcoes: string[] = [];
  protected areas: string[] = [];
  protected busca = '';
  protected readonly modoFiltro = PoMultiselectFilterMode.contains;

  protected opcoesCC: Opcao[] = [];
  protected opcoesDepto: Opcao[] = [];
  protected opcoesFuncao: Opcao[] = [];
  protected opcoesArea: Opcao[] = [];

  /** Resultado da última consulta. */
  protected dataConsultada = '';
  protected indicadores: Indicadores | null = null;
  protected cartoes: Cartao[] = [];
  protected deptos: Departamento[] = [];
  private pessoas: LinhaPessoa[] = [];

  /**
   * Cards escolhidos: cada clique liga ou desliga um card e a tabela mostra a soma deles (ex.: HC +
   * On Leave). "Todos" e "Demitidos no mês" são escolhas únicas.
   */
  protected recortes: Recorte[] = ['ONLEAVE'];
  /** Matrículas que o recorte deixa na tabela da data. */
  protected matriculasRecorte: Set<string> | null = null;
  /** Colunas da tabela da data que saem desta consulta (ausência e programa), por matrícula. */
  protected extrasDia: Map<string, LinhaRh> | null = null;
  /** Linhas que a tabela da data mostra (vem do componente, depois da busca e da área). */
  protected linhasNaTabela = 0;

  protected serieDeptos: SerieColunas[] = [];
  protected categoriasDeptos: string[] = [];
  /** Dica de cada coluna do gráfico: nome do departamento e a diferença HC − budget. */
  protected dicaDeptos: string[] = [];
  private maioresDeptos: Departamento[] = [];

  protected readonly colunasDeptos: PoTableColumn[] = [
    { property: 'descricao', label: 'Departamento' },
    { property: 'hc', label: 'HC', type: 'number', width: '100px' },
    { property: 'budget', label: 'Budget', type: 'number', width: '100px' },
    { property: 'diferenca', label: 'Dif.', type: 'number', width: '100px' },
    { property: 'ferias', label: 'Férias', type: 'number', width: '100px' },
    { property: 'inss', label: 'Afastados', type: 'number', width: '100px' },
    { property: 'retiree', label: 'Retirees', type: 'number', width: '100px' }
  ];

  private esperaInicio?: ReturnType<typeof setTimeout>;
  private esperaDia?: ReturnType<typeof setTimeout>;

  private readonly statusListener = (event: Event): void => {
    this.processarMensagem((event as CustomEvent<WebChannelStatus>).detail);
  };

  constructor(private readonly notificacao: PoNotificationService) {}

  ngOnInit(): void {
    if (window.dashboardRhStatus) {
      this.processarMensagem(window.dashboardRhStatus);
    }

    window.addEventListener('dashboardRhStatus', this.statusListener);

    // A primeira resposta do AdvPL às vezes não chega (ver main.ts). Sem este aviso a tela
    // ficaria em "Carregando..." para sempre.
    this.esperaInicio = setTimeout(() => {
      if (this.iniciando) {
        this.iniciando = false;
        this.erroInicio = 'O Protheus não respondeu à abertura da tela. Feche a tela e abra novamente.';
      }
    }, ESPERA_INICIO_MS);
  }

  ngOnDestroy(): void {
    window.removeEventListener('dashboardRhStatus', this.statusListener);
    clearTimeout(this.esperaInicio);
    clearTimeout(this.esperaDia);
  }

  protected consultar(): void {
    const data = (this.dataRef || '').replace(/-/g, '');

    if (!/^\d{8}$/.test(data)) {
      this.notificacao.warning('Informe a data de referência.');
      return;
    }

    const filtro: FiltroDia = {
      data,
      centrosCusto: this.centrosCusto ?? [],
      departamentos: this.departamentos ?? [],
      funcoes: this.funcoes ?? [],
      areas: this.areas ?? [],
      busca: (this.busca ?? '').trim()
    };

    if (!window.jsToAdvpl?.('consultarDia', JSON.stringify(filtro))) {
      this.notificacao.error('WebChannel indisponível para consultar.');
      return;
    }

    this.consultando = true;
    clearTimeout(this.esperaDia);
    this.esperaDia = setTimeout(() => {
      if (this.consultando) {
        this.consultando = false;
        this.notificacao.error('O Protheus não respondeu à consulta. Tente de novo.');
      }
    }, ESPERA_DIA_MS);
  }

  protected limparFiltros(): void {
    this.centrosCusto = [];
    this.departamentos = [];
    this.funcoes = [];
    this.areas = [];
    this.busca = '';
    this.consultar();
  }

  protected escolherRecorte(recorte?: Recorte): void {
    if (!recorte) {
      return;
    }

    if (recorte === 'TODOS' || recorte === 'DEMITIDOS') {
      this.recortes = [recorte];
    } else {
      const cards = this.recortes.filter(r => r !== 'TODOS' && r !== 'DEMITIDOS');

      this.recortes = cards.includes(recorte) ? cards.filter(r => r !== recorte) : [...cards, recorte];

      // Desligou o último card: volta para todos.
      if (this.recortes.length === 0) {
        this.recortes = ['TODOS'];
      }
    }

    this.aplicarRecorte();
  }

  protected recorteAtivo(recorte?: Recorte): boolean {
    return !!recorte && this.recortes.includes(recorte);
  }

  /** Só aquele recorte está escolhido (desabilita o botão que o escolheria de novo). */
  protected recorteUnico(recorte: Recorte): boolean {
    return this.recortes.length === 1 && this.recortes[0] === recorte;
  }

  /** A tabela da data mostra só as matrículas do recorte (em "todos", as dos filtros da consulta). */
  protected aplicarRecorte(): void {
    this.matriculasRecorte = new Set(
      this.pessoas.filter(p => this.recortes.some(r => this.noRecorte(p, r))).map(p => p.matricula)
    );
  }


  protected tituloRecorte(): string {
    return this.recortes.map(r => TITULO_RECORTE[r]).join(' + ');
  }

  /** Fecha a tela pelo FwCallApp (tipo "close", tratado pelo próprio framework). */
  protected sair(): void {
    if (!window.jsToAdvpl?.('close', '')) {
      this.notificacao.error('WebChannel indisponível para fechar a tela.');
    }
  }

  private noRecorte(p: LinhaPessoa, recorte: Recorte): boolean {
    const noHc = p.situacao === 'ATIVO' || p.situacao === 'FERIAS' || p.situacao === 'ATESTADO';

    switch (recorte) {
      case 'HC':
        return noHc;
      case 'CMP':
        return noHc && !p.programa && !p.officer;
      case 'SPECIAL':
        return noHc && !!p.programa;
      case 'OFFICER':
        return noHc && p.officer;
      case 'ONLEAVE':
        return p.situacao === 'INSS' || p.situacao === 'FERIAS' || p.situacao === 'RETIREE';
      case 'DEMITIDOS':
        return p.situacao === 'DEMITIDO';
      case 'INSS':
      case 'FERIAS':
      case 'ATESTADO':
      case 'RETIREE':
        return p.situacao === recorte;
      default:
        return true;
    }
  }

  private processarMensagem(status: WebChannelStatus): void {
    if (!status.receivedType || status.receivedContent === undefined) {
      return;
    }

    if (status.receivedType === 'dashboardRhInicio') {
      this.receberInicio(status.receivedContent);
    } else if (status.receivedType === 'dashboardRhDia') {
      this.receberDia(status.receivedContent);
    }
  }

  private receberInicio(conteudo: string): void {
    const envelope = this.lerEnvelope<DadosInicio>(conteudo);

    clearTimeout(this.esperaInicio);
    this.iniciando = false;

    if (!envelope?.sucesso || !envelope.dados) {
      this.erroInicio = envelope?.mensagem || 'Resposta inválida do Protheus na abertura da tela.';
      return;
    }

    this.filial = envelope.dados.filial;
    this.usuario = envelope.dados.usuario;
    this.dataRef = this.paraIso(envelope.dados.dataBase);
    this.consultar();

    // Abertura do relatório gerencial (colunas liberadas pelo nível de acesso), que as duas tabelas
    // esperam. Vai depois da primeira resposta: a primeira mensagem do WebChannel é a que se perde.
    if (!window.jsToAdvpl?.(TIPOS_GERENCIAL.inicio.pedido, '')) {
      this.notificacao.error('WebChannel indisponível para abrir o relatório gerencial.');
    }
  }

  private receberDia(conteudo: string): void {
    const envelope = this.lerEnvelope<DadosDia>(conteudo);

    clearTimeout(this.esperaDia);
    this.consultando = false;

    if (!envelope?.sucesso || !envelope.dados) {
      this.notificacao.error(envelope?.mensagem || 'Resposta inválida do Protheus.');
      return;
    }

    const dados = envelope.dados;

    this.dataConsultada = this.paraIso(dados.data);
    // On Leave = afastados + férias + retirees (pedido do RH em 25/11/2026: retirees não têm card próprio).
    dados.indicadores.onLeave = dados.indicadores.inss + dados.indicadores.ferias + dados.indicadores.retiree;
    this.indicadores = dados.indicadores;
    this.deptos = dados.departamentos.filter(d => d.hc > 0 || d.budget > 0 || d.retiree > 0 || d.inss > 0);
    this.opcoesCC = dados.opcoes.centrosCusto;
    this.opcoesDepto = dados.opcoes.departamentos;
    this.opcoesFuncao = dados.opcoes.funcoes;
    this.opcoesArea = dados.opcoes.areas ?? [];

    this.pessoas = dados.pessoas.map(p => ({
      ...p,
      programaTexto: [TEXTO_PROGRAMA[p.programa] ?? '', p.officer ? 'Officer' : ''].filter(Boolean).join(' / ')
    }));
    this.extrasDia = this.montarExtras(this.pessoas);

    this.montarCartoes(dados.indicadores, this.pessoas);
    this.montarGraficos(this.deptos);
    this.aplicarRecorte();
    // A tabela da data vem do relatório gerencial (U_GerRhMes), pedida só agora: uma mensagem por vez.
    this.gerencialDia?.consultarData(dados.data);
  }

  /** Colunas locais da tabela da data (ver colunas.ts do gerencial), por matrícula. */
  private montarExtras(pessoas: LinhaPessoa[]): Map<string, LinhaRh> {
    // po-table: coluna 'number' com valor não numérico quebra a tabela inteira; null fica vazio.
    const numero = (valor: number | null | undefined): number | null =>
      valor === null || valor === undefined ? null : Number(valor);

    return new Map(pessoas.map(p => [p.matricula, {
      INICIO_AUS: this.paraData(p.inicio),
      FIM_AUS: this.paraData(p.fim),
      DIAS_NA_DATA: numero(p.diasNaData),
      DURACAO_AUS: numero(p.duracao),
      PROGRAMA: p.programaTexto
    }]));
  }

  private montarCartoes(ind: Indicadores, pessoas: LinhaPessoa[]): void {
    const dicas = montarDicas(ind, pessoas);

    this.cartoes = [
      { titulo: 'HC', valor: ind.hc, dica: dicas['HC'], recorte: 'HC' },
      { titulo: 'Budget', valor: ind.budget, dica: dicas['BUDGET'] },
      {
        titulo: 'Diferença', valor: ind.diferenca, dica: dicas['DIFERENCA'],
        destaque: ind.diferenca >= 0 ? 'positivo' : 'negativo'
      },
      { titulo: 'CMP Report', valor: ind.cmp, dica: dicas['CMP'], recorte: 'CMP' },
      { titulo: 'Special', valor: ind.specialPrograms, dica: dicas['SPECIAL'], recorte: 'SPECIAL' },
      { titulo: 'Officers', valor: ind.officers, dica: dicas['OFFICER'], recorte: 'OFFICER' },
      { titulo: 'On Leave', valor: ind.onLeave, dica: dicas['ONLEAVE'], recorte: 'ONLEAVE' },
      { titulo: 'Ausência ≤ 15d', valor: ind.atestado, dica: dicas['ATESTADO'], recorte: 'ATESTADO' }
    ];

    // OGMO só com o número vindo do Protheus (fonte do quadro anterior ao card não manda).
    if (typeof ind.ogmo === 'number') {
      this.cartoes.push({ titulo: 'OGMO', valor: ind.ogmo, dica: dicas['OGMO'] });
    }
  }

  /** Largura de cada segmento da barra da dica, em % do total. */
  protected larguraSegmento(valor: number, barra: { valor: number }[]): number {
    const total = barra.reduce((soma, segmento) => soma + segmento.valor, 0);

    return total > 0 ? valor / total * 100 : 0;
  }

  /** HC × Budget dos departamentos de maior budget (o gráfico ocupa a largura toda). */
  private montarGraficos(deptos: Departamento[]): void {
    const maiores = [...deptos].sort((a, b) => b.budget - a.budget).slice(0, DEPTOS_NO_GRAFICO);

    this.maioresDeptos = maiores;
    this.categoriasDeptos = maiores.map(d => d.codigo || 'S/ DEPTO');
    this.serieDeptos = [
      { label: 'HC', data: maiores.map(d => d.hc), cor: '--color-01' },
      { label: 'Budget', data: maiores.map(d => d.budget), cor: '--color-10' }
    ];
    this.dicaDeptos = maiores.map(d =>
      `${d.descricao || 'Sem departamento'}<br>Diferença: <b>${d.diferenca.toLocaleString('pt-BR')}</b>`);
  }

  /**
   * Topo e abas extras do Excel da tabela (padrão das telas, 26/11/2026: o Excel do quadro sai com
   * tudo o que a tela mostra): indicadores com o detalhe de cada card, o gráfico com a tabela dele e a
   * tabela por departamento. Arrow function: a tabela chama sem saber de onde vem.
   */
  protected readonly excelDaTela = (): { cabecalho: CabecalhoExcel; abas: AbaExcel[] } => {
    const abas: AbaExcel[] = [this.abaIndicadores()];
    const imagem = this.graficoDeptos?.imagem();

    if (imagem) {
      abas.push({
        nome: 'Gráficos',
        larguras: [16, 36, 10, 10, 11],
        secoes: [{
          titulo: `HC × Budget por departamento (${this.categoriasDeptos.length} maiores budgets)`,
          cabecalho: ['Departamento', 'Descrição', 'HC', 'Budget', 'Diferença'],
          formatos: ['@', '@', '#,##0', '#,##0', '#,##0'],
          linhas: this.maioresDeptos.map(d => [d.codigo || 'S/ DEPTO', d.descricao, d.hc, d.budget, d.diferenca]),
          total: true,
          imagem
        }]
      });
    }

    abas.push({
      nome: 'Por departamento',
      larguras: [16, 36, 10, 10, 11, 10, 11, 14, 11, 10],
      secoes: [{
        titulo: 'Por departamento',
        cabecalho: ['Departamento', 'Descrição', 'HC', 'Budget', 'Diferença', 'Ativos', 'Férias', 'Ausência ≤ 15d', 'Afastados', 'Retirees'],
        formatos: ['@', '@', ...Array(8).fill('#,##0')],
        linhas: this.deptos.map(d => [
          d.codigo || 'S/ DEPTO', d.descricao, d.hc, d.budget, d.diferenca, d.ativo, d.ferias, d.atestado, d.inss, d.retiree
        ]),
        total: true
      }]
    });

    return { cabecalho: this.cabecalhoExcel(), abas };
  };

  /** Filial, data, filtros da consulta, cards escolhidos, quando e por quem. */
  private cabecalhoExcel(): CabecalhoExcel {
    const agora = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    // Até 3 escolhidos aparecem pelo código; acima disso, só a quantidade.
    const lista = (rotulo: string, valores: string[]) =>
      valores.length === 0 ? '' : `${rotulo}: ${valores.length > 3 ? `${valores.length} selecionados` : valores.join(', ')}`;
    const partes = [
      `Filial ${this.filial}`,
      `Foto do dia ${this.paraData(this.dataConsultada.replace(/-/g, ''))}`,
      lista('Centros de custo', this.centrosCusto),
      lista('Departamentos', this.departamentos),
      lista('Funções', this.funcoes),
      lista('Áreas', this.areas),
      this.busca.trim() ? `Matrícula/nome "${this.busca.trim()}"` : '',
      `Tabela: ${this.tituloRecorte()}`,
      `Gerado em ${agora}${this.usuario ? ` por ${this.usuario}` : ''}`
    ];

    return { titulo: 'Quadro de funcionários', contexto: partes.filter(parte => !!parte).join('   ·   ') };
  }

  /**
   * Aba "Indicadores": cada card (linha em destaque) seguido do detalhe da dica dele, como aparece ao
   * passar o mouse: as linhas da conta, o número em destaque e a frase de leitura.
   */
  private abaIndicadores(): AbaExcel {
    const linhas: Array<Array<string | number | null>> = [];
    const destaques: number[] = [];

    for (const cartao of this.cartoes) {
      destaques.push(linhas.length);
      linhas.push([cartao.titulo, cartao.valor, '', null, '']);

      const dica = cartao.dica;

      if (!dica) {
        continue;
      }

      for (const linha of dica.linhas) {
        linhas.push(['', null, linha.rotulo, linha.sinal === '−' ? -linha.valor : linha.valor, linha.nota ?? '']);
      }

      linhas.push(['', null, dica.destaqueRotulo, null, [dica.destaqueValor, dica.destaqueDetalhe].filter(Boolean).join(' · ')]);
      linhas.push(['', null, dica.rodape, null, '']);
    }

    return {
      nome: 'Indicadores',
      larguras: [22, 10, 60, 12, 34],
      secoes: [{
        titulo: 'Indicadores do dia',
        cabecalho: ['Indicador', 'Valor', 'Detalhe', 'Quantidade', 'Observação'],
        formatos: ['@', '#,##0', '@', '#,##0', '@'],
        linhas,
        destaques
      }]
    };
  }

  private lerEnvelope<T>(conteudo: string): Envelope<T> | null {
    try {
      return JSON.parse(conteudo) as Envelope<T>;
    } catch (erro) {
      console.error('[dashboard-rh] resposta não é JSON', erro, conteudo);
      return null;
    }
  }

  /** AAAAMMDD → DD/MM/AAAA (vazio continua vazio). */
  private paraData(data: string): string {
    return /^\d{8}$/.test(data ?? '') ? `${data.slice(6, 8)}/${data.slice(4, 6)}/${data.slice(0, 4)}` : '';
  }

  /** AAAAMMDD → AAAA-MM-DD (vazio continua vazio). */
  private paraIso(data: string): string {
    return /^\d{8}$/.test(data ?? '') ? `${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6, 8)}` : '';
  }
}
