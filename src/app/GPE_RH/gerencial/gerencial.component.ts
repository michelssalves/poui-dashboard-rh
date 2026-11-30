import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PoButtonModule,
  PoFieldModule,
  PoModalModule,
  PoMultiselectFilterMode,
  PoMultiselectOption,
  PoNotificationService,
  PoProgressModule,
  PoSelectOption,
  PoTableColumn,
  PoTableLiterals,
  PoTableModule
} from '@po-ui/ng-components';
import type { WebChannelStatus } from '../../../main';
import { ArrastarRolagemDirective } from './arrastar-rolagem.directive';
import { COLUNAS, DefinicaoColuna, SITUACOES_MES } from './colunas';
import { AbaExcel, CabecalhoExcel, exportarExcel } from './exportar-excel';
import { LinhaRh, RhInicioEnvelope, RhMesEnvelope, RhValor, TIPOS_GERENCIAL } from './gerencial.model';
import { ItemColuna, ListaColunasComponent, mesmaOrdem, ordenarItens, paraOrdemSalva } from './lista-colunas.component';
import {
  apagarOrdem,
  apagarVisiveis,
  gravarOrdem,
  lerOrdem,
  lerVisiveis,
  temVisiveisSalvas,
  visiveisPadrao
} from './preferencias';

/** Tempo sem resposta de um mês até desistir da consulta. */
const ESPERA_MES_MS = 120_000;

/** Duração da contagem dos totais ao fim da consulta. */
const CONTAGEM_MS = 400;

/** Menor altura da tabela, para telas baixas não esmagarem a grade. */
const ALTURA_MINIMA_TABELA = 280;

/** Altura da tabela na foto do dia, que fica no meio do quadro (gráficos acima, departamentos abaixo). */
const ALTURA_TABELA_DIA = 480;

/** Tempo sem a abertura do relatório até avisar (fonte do quadro desatualizado no RPO, ou mensagem perdida). */
const ESPERA_INICIO_MS = 30_000;

/** Maior período de uma consulta: um pedido ao Protheus por mês. */
const MAX_MESES = 12;

const TODAS = 'T';
const DEMITIDOS = 'D';

/** Foto do dia (dentro do quadro, que comanda a consulta) ou mês a mês (aba própria, com filtros). */
export type ModoGerencial = 'dia' | 'mes';

/** Uma consulta ao AdvPL: um mês (AAAAMM) ou, na foto do dia, a data (AAAAMMDD). */
interface Pedido {
  periodo: string;
  data?: string;
}

/** Medição de cada mês carregado (só console.table), para acompanhar períodos grandes. */
interface Medicao {
  periodo: string;
  linhas: number;
  tamanhoKb: number;
  historicosSeg: number;
  montagemSeg: number;
  idaVoltaSeg: number;
}

interface Total {
  titulo: string;
  valor: number;
  /** Valor mostrado durante a contagem; termina igual a `valor`. */
  exibido: number;
  /** Linha miúda abaixo do número. */
  detalhe?: string;
  /** Situação que o cartão aplica na tabela ao ser clicado; sem ela o cartão só informa. */
  filtro?: string;
}

/** Títulos curtos dos cartões de situação: o nome completo fica no filtro "Situação". */
const TITULOS_CARTAO: Record<string, string> = {
  FERIAS: 'Férias',
  'AFASTADO TEMP.': 'Afastados',
  'ATESTADO MEDICO': 'Atestado'
};

/**
 * Tabela do relatório gerencial de funcionários (U_GerRhMes), com gerenciador de colunas, filtro
 * por código de área e Excel.
 *
 * - Foto do dia: fica dentro do quadro do dia. O quadro manda consultar a data (consultarData) e diz
 *   quais matrículas o cartão escolhido deixa na tabela; os cartões e os gráficos são dele.
 * - Mês a mês: aba própria, com os meses, os cartões de totais e o filtro de situação.
 */
@Component({
  selector: 'rh-gerencial',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PoTableModule,
    PoFieldModule,
    PoButtonModule,
    PoModalModule,
    PoProgressModule,
    ArrastarRolagemDirective,
    ListaColunasComponent
  ],
  templateUrl: './gerencial.component.html',
  styleUrls: ['./gerencial.component.css']
})
export class GerencialComponent implements OnInit, OnChanges, OnDestroy {
  @Input({ required: true }) modo: ModoGerencial = 'mes';
  /** Foto do dia: matrículas do cartão escolhido no quadro (null = todos na empresa). */
  @Input() matriculas: Set<string> | null = null;
  /** Foto do dia: colunas locais (ausência, programa) por matrícula, vindas do quadro do dia. */
  @Input() extras: Map<string, LinhaRh> | null = null;
  /** Quantas linhas a tabela mostra depois dos filtros (o quadro usa no título da lista). */
  /**
   * Topo e abas extras do Excel que a tela de fora monta (no quadro do dia: indicadores, gráficos e
   * departamentos). Sem ela, o Excel sai só com a tabela e um título padrão.
   */
  @Input() excelDaTela: (() => { cabecalho: CabecalhoExcel; abas: AbaExcel[] }) | null = null;
  @Output() readonly exibidas = new EventEmitter<number>();

  private areaTabela?: ElementRef<HTMLElement>;

  /** A área só existe depois da abertura (fica dentro do *ngIf): ajusta a altura quando ela aparece. */
  @ViewChild('areaTabela') private set refAreaTabela(area: ElementRef<HTMLElement> | undefined) {
    const apareceu = area !== undefined && this.areaTabela === undefined;

    this.areaTabela = area;

    if (apareceu) {
      setTimeout(() => this.ajustarAlturaTabela());
    }
  }

  protected iniciado = false;
  protected erroInicio: string | null = null;

  /** Meses da consulta (MM/AAAA). */
  protected mesDe = '';
  protected mesAte = '';
  /** Filtros na tela, sobre o que já foi carregado (não pedem nada ao Protheus). */
  protected busca = '';
  protected situacao = TODAS;
  protected areas: string[] = [];
  protected opcoesArea: PoMultiselectOption[] = [];
  protected readonly modoFiltro = PoMultiselectFilterMode.contains;
  protected readonly opcoesSituacao: PoSelectOption[] = [
    // Valor vazio o po-select trata como "nada escolhido" e mostra a caixa em branco.
    { label: 'Todos os funcionários', value: TODAS },
    ...Object.entries(SITUACOES_MES).map(([value, label]) => ({ label, value })),
    { label: 'Demitidos no mês', value: DEMITIDOS }
  ];

  protected colunasTabela: PoTableColumn[] = [];
  /** Janelas "Colunas da tabela" e "Colunas do Excel": cópias editadas até aplicar/salvar. */
  protected colunasTabelaEdicao: ItemColuna[] = [];
  protected colunasExcel: ItemColuna[] = [];
  protected readonly literaisTabela: PoTableLiterals = {
    noData: 'Nenhum funcionário para mostrar.'
  };
  protected linhas: LinhaRh[] = [];
  protected linhasExibidas: LinhaRh[] = [];
  /** Já houve consulta concluída: distingue "ainda não consultou" de "consultou e não veio nada". */
  protected consultou = false;
  protected alturaTabela = ALTURA_TABELA_DIA;
  protected totais: Total[] = [];
  /** Período da última consulta (mês a mês), para o resumo acima da tabela. */
  protected periodoConsultado = '';
  /** Colunas que o nível de acesso do usuário esconde (só para avisar na tela). */
  protected colunasBloqueadas = 0;

  protected consultando = false;
  protected exportando = false;
  protected progresso = 0;
  protected textoProgresso = '';

  protected usuario = '';
  /** Colunas que o AdvPL liberou para este usuário (nível de acesso). */
  private permitidas: string[] = [];
  /** Ordem e visibilidade das colunas da tabela (só as disponíveis para o usuário). */
  private layoutTabela: ItemColuna[] = [];
  /** Data pedida pelo quadro antes da abertura do relatório ou durante outra consulta. */
  private dataPendente = '';
  private medicoes: Medicao[] = [];
  private fila: Pedido[] = [];
  private totalPedidos = 0;
  private pedidoAtual: Pedido | null = null;
  private enviadoEm = 0;
  private cancelado = false;
  private esperaMes?: ReturnType<typeof setTimeout>;
  private esperaInicio?: ReturnType<typeof setTimeout>;
  private quadroContagem = 0;

  private readonly statusListener = (event: Event): void => {
    this.processarMensagem((event as CustomEvent<WebChannelStatus>).detail);
  };

  constructor(private readonly notificacao: PoNotificationService) {}

  ngOnInit(): void {
    this.usarMesAnterior();
    window.addEventListener('dashboardRhStatus', this.statusListener);

    // Sem a abertura, a tabela ficaria esperando para sempre; o quadro continua funcionando.
    this.esperaInicio = setTimeout(() => {
      if (!this.iniciado && !this.erroInicio) {
        this.erroInicio = 'O Protheus não respondeu à abertura da tabela. Feche a tela e abra de novo; '
          + 'se continuar, confira se o fonte do dashboard no Protheus está atualizado.';
      }
    }, ESPERA_INICIO_MS);
  }

  ngOnChanges(mudancas: SimpleChanges): void {
    if (mudancas['extras'] && this.linhas.length > 0) {
      this.preencherExtras();
    }

    if (mudancas['matriculas'] || mudancas['extras']) {
      this.aplicarFiltroTabela();
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('dashboardRhStatus', this.statusListener);
    clearTimeout(this.esperaMes);
    clearTimeout(this.esperaInicio);
    cancelAnimationFrame(this.quadroContagem);
  }

  /**
   * A tabela do mês a mês ocupa o que sobra da janela abaixo dela (o po-table precisa da altura em
   * px). Pública: o quadro chama ao mostrar a aba, porque escondida ela não tem posição.
   */
  @HostListener('window:resize')
  ajustarAlturaTabela(): void {
    const topo = this.areaTabela?.nativeElement.getBoundingClientRect().top;

    if (this.modo === 'dia' || topo === undefined || this.areaTabela?.nativeElement.offsetParent === null) {
      return;
    }

    this.alturaTabela = Math.max(ALTURA_MINIMA_TABELA, Math.floor(window.innerHeight - topo - 16));

    // O p-height é só o corpo: cabeçalho e engrenagem do po-table vêm por cima. Depois de
    // desenhar, desconta o que passou da janela.
    setTimeout(() => {
      const sobra = document.documentElement.scrollHeight - window.innerHeight;

      if (sobra > 0) {
        this.alturaTabela = Math.max(ALTURA_MINIMA_TABELA, this.alturaTabela - sobra);
      }
    });
  }

  /** Foto do dia: o quadro consultou a data (AAAAMMDD) e a tabela acompanha. */
  consultarData(data: string): void {
    // Antes da abertura do relatório, ou com outra data ainda carregando (a resposta não diz de
    // qual pedido é): guarda e consulta depois, só a última.
    if (!this.iniciado || this.consultando) {
      this.dataPendente = data;
      return;
    }

    this.fila = [{ periodo: data.substring(0, 6), data }];
    this.iniciarConsulta();
  }

  protected consultarMeses(): void {
    const de = this.paraAaaaMm(this.mesDe);
    const ate = this.paraAaaaMm(this.mesAte);

    if (!de || !ate) {
      this.notificacao.warning('Informe os meses no formato MM/AAAA.');
      return;
    }

    if (ate < de) {
      this.notificacao.warning('O mês final é anterior ao inicial.');
      return;
    }

    const meses = this.mesesEntre(de, ate);

    if (meses.length > MAX_MESES) {
      this.notificacao.warning(`Escolha até ${MAX_MESES} meses.`);
      return;
    }

    // Um pedido por mês: ~1.700 funcionários por mês em PRD (outubro/2026).
    this.fila = meses.map(periodo => ({ periodo }));
    this.periodoConsultado = de === ate
      ? `Período ${this.formatarPeriodo(de)}`
      : `Período ${this.formatarPeriodo(de)} a ${this.formatarPeriodo(ate)}`;
    this.iniciarConsulta();
  }

  private iniciarConsulta(): void {
    this.linhas = [];
    this.linhasExibidas = [];
    this.totais = [];
    this.medicoes = [];
    this.totalPedidos = this.fila.length;
    this.cancelado = false;
    this.consultando = true;
    this.progresso = 0;

    this.enviarProximo();
  }

  protected cancelar(): void {
    this.cancelado = true;
    this.textoProgresso = 'Cancelando depois do mês em andamento...';
  }

  /** Clique no cartão: aplica a situação dele na tabela; clicar de novo volta para todas. */
  protected escolherTotal(total: Total): void {
    if (!total.filtro || this.consultando) {
      return;
    }

    this.situacao = this.situacao === total.filtro ? TODAS : total.filtro;
    this.aplicarFiltroTabela();
  }

  /** Cartão destacado: o da situação escolhida (o de Funcionários vale para "todas"). */
  protected totalAtivo(total: Total): boolean {
    return !!total.filtro && total.filtro === this.situacao;
  }

  /** Busca, código de área, situação (mês a mês) e o cartão do quadro (dia) filtram o que já está na tela. */
  protected aplicarFiltroTabela(): void {
    const termo = this.busca.trim().toUpperCase();
    const areas = new Set(this.areas ?? []);

    this.linhasExibidas = this.linhas.filter(linha => {
      if (termo && !String(linha['NOME'] ?? '').toUpperCase().includes(termo)
        && !String(linha['MATRICULA'] ?? '').includes(termo)) {
        return false;
      }

      if (areas.size > 0 && !areas.has(String(linha['COD_AREA'] ?? ''))) {
        return false;
      }

      if (this.modo === 'dia') {
        return !this.matriculas || this.matriculas.has(String(linha['MATRICULA'] ?? ''));
      }

      if (this.situacao === DEMITIDOS) {
        return linha['SITUACAO'] === 'DEMITIDO';
      }

      return this.situacao === TODAS || linha['SITUACAO'] === this.situacao;
    });

    this.exibidas.emit(this.linhasExibidas.length);
  }

  protected async exportar(): Promise<void> {
    const porCampo = new Map(COLUNAS.map(c => [c.campo, c]));
    const colunas = this.ordenarColunasExcel()
      .filter(coluna => coluna.incluir)
      .map(coluna => porCampo.get(coluna.campo))
      .filter((coluna): coluna is DefinicaoColuna => !!coluna);
    const nomeArquivo = this.modo === 'dia'
      ? `quadro-rh_dia_${String(this.linhas[0]?.['PERIODO'] ?? '').split('/').reverse().join('')}.xlsx`
      : `quadro-rh_${this.paraAaaaMm(this.mesDe)}_a_${this.paraAaaaMm(this.mesAte)}.xlsx`;

    this.exportando = true;
    this.progresso = 0;
    this.textoProgresso = `Gerando Excel com ${this.linhasExibidas.length.toLocaleString('pt-BR')} linhas...`;

    try {
      // O Excel sai com o que a tabela mostra (filtros e colunas visíveis).
      const daTela = this.excelDaTela?.();
      const cabecalho = daTela?.cabecalho ?? {
        titulo: 'Relatório gerencial RH',
        contexto: `Gerado em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
          + (this.usuario ? ` por ${this.usuario}` : '')
      };

      await exportarExcel(this.linhasExibidas, colunas, nomeArquivo, this.modo === 'dia' ? 'Quadro do dia' : 'Gerencial',
        cabecalho, daTela?.abas ?? [], percentual => {
          this.progresso = percentual;
        });
      this.notificacao.success('Excel gerado.');
    } catch (erro) {
      console.error('[dashboard-rh] falha ao gerar o Excel', erro);
      this.notificacao.error('Não foi possível gerar o Excel. Tente um período menor.');
    } finally {
      this.exportando = false;
      this.textoProgresso = '';
    }
  }

  /** Janela "Colunas da tabela" (no lugar do gerenciador do po-table, que só move uma posição por clique). */
  protected prepararColunasTabela(): void {
    this.colunasTabelaEdicao = this.layoutTabela.map(item => ({ ...item }));
  }

  /** Volta a janela às colunas padrão da tabela; só vale ao aplicar. */
  protected restaurarColunasTabela(): void {
    this.colunasTabelaEdicao = this.layoutPadrao();
  }

  protected aplicarColunasTabela(): boolean {
    if (!this.colunasTabelaEdicao.some(coluna => coluna.incluir)) {
      this.notificacao.warning('Deixe pelo menos uma coluna visível.');
      return false;
    }

    this.layoutTabela = this.colunasTabelaEdicao.map(item => ({ ...item }));
    apagarVisiveis(this.usuario);

    if (mesmaOrdem(this.layoutTabela, this.layoutPadrao())) {
      apagarOrdem(this.usuario, 'tabela');
    } else if (!gravarOrdem(this.usuario, 'tabela', paraOrdemSalva(this.layoutTabela))) {
      this.notificacao.warning('As colunas mudaram, mas não foi possível salvar para a próxima vez.');
    }

    this.montarColunasTabela();
    return true;
  }

  protected prepararOrdemExcel(): void {
    this.colunasExcel = this.ordenarColunasExcel();
  }

  /** Volta a janela ao padrão (as colunas visíveis da tabela); só grava ao salvar. */
  protected restaurarOrdemExcel(): void {
    this.colunasExcel = this.colunasExcelPadrao();
  }

  protected salvarOrdemExcel(): boolean {
    if (!this.usuario) {
      this.notificacao.warning('Usuário não identificado. Abra a tela pelo Protheus para salvar as colunas.');
      return false;
    }

    if (!this.colunasExcel.some(coluna => coluna.incluir)) {
      this.notificacao.warning('Marque pelo menos uma coluna para sair no Excel.');
      return false;
    }

    // Igual ao padrão: apaga, e o Excel volta a seguir as colunas visíveis da tabela.
    if (mesmaOrdem(this.colunasExcel, this.colunasExcelPadrao())) {
      apagarOrdem(this.usuario, 'excel');
    } else if (!gravarOrdem(this.usuario, 'excel', paraOrdemSalva(this.colunasExcel))) {
      this.notificacao.error('Não foi possível salvar as colunas do Excel.');
      return false;
    }

    this.notificacao.success('Colunas do Excel salvas para o seu usuário.');
    return true;
  }

  protected restaurarColunas(): void {
    apagarVisiveis(this.usuario);
    apagarOrdem(this.usuario, 'tabela');
    this.layoutTabela = this.layoutPadrao();
    this.montarColunasTabela();
    this.notificacao.information('As colunas voltaram ao padrão.');
  }

  /** Campos visíveis na tabela. */
  private get visiveis(): string[] {
    return this.layoutTabela.filter(item => item.incluir).map(item => item.campo);
  }

  /** Colunas padrão, na ordem de COLUNAS, só as disponíveis para o usuário. */
  private layoutPadrao(): ItemColuna[] {
    const padrao = new Set(visiveisPadrao());

    return this.colunasDisponiveis().map(c => ({ campo: c.campo, titulo: c.titulo, incluir: padrao.has(c.campo) }));
  }

  /**
   * Layout salvo pelo usuário. Sem ele, aproveita a escolha antiga (só as visíveis, do gerenciador
   * do po-table) ou cai no padrão. Coluna nova entra no fim, visível se for padrão.
   */
  private lerLayoutTabela(): ItemColuna[] {
    const padrao = new Set(visiveisPadrao());
    const salvas = lerOrdem(this.usuario, 'tabela');

    if (salvas) {
      return ordenarItens(salvas, this.colunasDisponiveis(), campo => padrao.has(campo));
    }

    if (temVisiveisSalvas(this.usuario)) {
      const antigas = new Set(lerVisiveis(this.usuario));

      return this.colunasDisponiveis().map(c => ({ campo: c.campo, titulo: c.titulo, incluir: antigas.has(c.campo) }));
    }

    return this.layoutPadrao();
  }

  /** Padrão do Excel: as colunas visíveis da tabela marcadas, na ordem da tabela; as outras desmarcadas no fim. */
  private colunasExcelPadrao(): ItemColuna[] {
    return [
      ...this.layoutTabela.filter(item => item.incluir),
      ...this.layoutTabela.filter(item => !item.incluir)
    ].map(item => ({ ...item }));
  }

  /** Ordem do Excel salva pelo usuário ou o padrão. Coluna nova entra no fim, marcada se estiver visível na tabela. */
  private ordenarColunasExcel(): ItemColuna[] {
    const salvas = lerOrdem(this.usuario, 'excel');
    const visiveis = new Set(this.visiveis);

    return salvas
      ? ordenarItens(salvas, this.colunasDisponiveis(), campo => visiveis.has(campo))
      : this.colunasExcelPadrao();
  }

  private usarMesAnterior(): void {
    const hoje = new Date();
    const anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    const mes = `${String(anterior.getMonth() + 1).padStart(2, '0')}/${anterior.getFullYear()}`;

    this.mesDe = mes;
    this.mesAte = mes;
  }

  /** As colunas que o AdvPL liberou para o nível do usuário; as locais só na foto do dia. */
  private colunasDisponiveis(): DefinicaoColuna[] {
    return COLUNAS.filter(c => (c.local ? this.modo === 'dia' : this.permitidas.includes(c.campo)));
  }

  /** Colunas do po-table na ordem do usuário (as ocultas também vão, com visible false). */
  private montarColunasTabela(): void {
    const porCampo = new Map(COLUNAS.map(c => [c.campo, c]));

    this.colunasTabela = this.layoutTabela
      .map(item => porCampo.get(item.campo))
      .filter((coluna): coluna is DefinicaoColuna => !!coluna)
      .map(c => this.paraColunaTabela(c));
  }

  private enviarProximo(): void {
    const proximo = this.fila.shift();

    if (!proximo || this.cancelado) {
      this.finalizarConsulta();
      return;
    }

    this.pedidoAtual = proximo;
    this.enviadoEm = performance.now();
    this.textoProgresso = proximo.data
      ? `Carregando a tabela de ${this.formatarData(proximo.data)}...`
      : `Mês ${this.formatarPeriodo(proximo.periodo)} `
        + `(${this.totalPedidos - this.fila.length} de ${this.totalPedidos}) - `
        + `${this.linhas.length.toLocaleString('pt-BR')} linhas até agora`;

    const enviado = window.jsToAdvpl?.(TIPOS_GERENCIAL[this.modo].pedido, JSON.stringify(proximo)) ?? false;

    if (!enviado) {
      this.notificacao.error('WebChannel indisponível para consultar o relatório.');
      this.finalizarConsulta();
      return;
    }

    clearTimeout(this.esperaMes);
    this.esperaMes = setTimeout(() => {
      this.notificacao.error(
        `O Protheus não respondeu ${proximo.data ? 'a tabela do dia' : 'o mês ' + this.formatarPeriodo(proximo.periodo)}. `
        + 'Os dados carregados até aqui foram mantidos.'
      );
      this.finalizarConsulta();
    }, ESPERA_MES_MS);
  }

  private finalizarConsulta(): void {
    clearTimeout(this.esperaMes);

    const interrompida = this.cancelado || this.fila.length > 0;

    this.consultando = false;
    this.pedidoAtual = null;
    this.fila = [];
    this.textoProgresso = '';
    this.progresso = 100;
    this.preencherExtras();
    this.linhas = [...this.linhas];
    this.consultou = true;
    this.montarOpcoesArea();
    this.aplicarFiltroTabela();
    this.montarColunasTabela();

    if (this.modo === 'mes') {
      this.calcularTotais();
      // Os totais acabaram de aparecer acima da tabela: recalcula depois que a tela se desenhar.
      setTimeout(() => this.ajustarAlturaTabela());

      if (interrompida) {
        this.notificacao.warning(`Consulta interrompida com ${this.linhas.length.toLocaleString('pt-BR')} linhas.`);
      } else {
        this.notificacao.success(`${this.linhas.length.toLocaleString('pt-BR')} linhas carregadas.`);
      }
    }

    console.table(this.medicoes);
    this.consultarPendente();
  }

  private consultarPendente(): void {
    if (this.dataPendente) {
      const data = this.dataPendente;

      this.dataPendente = '';
      this.consultarData(data);
    }
  }

  private processarMensagem(status: WebChannelStatus): void {
    if (!status.receivedContent) {
      return;
    }

    switch (status.receivedType) {
      case TIPOS_GERENCIAL.inicio.resposta:
        this.processarInicio(status.receivedContent);
        break;
      case TIPOS_GERENCIAL[this.modo].resposta:
        this.processarMes(status.receivedContent);
        break;
      default:
        break;
    }
  }

  private processarInicio(conteudo: string): void {
    clearTimeout(this.esperaInicio);

    try {
      const envelope = JSON.parse(conteudo) as RhInicioEnvelope;

      if (!envelope.sucesso || !envelope.dados) {
        this.erroInicio = envelope.mensagem || 'O AdvPL não devolveu a lista de colunas do relatório.';
        return;
      }

      const conhecidas = new Set(COLUNAS.map(c => c.campo));
      const desconhecidas = envelope.dados.campos.filter(campo => !conhecidas.has(campo));

      // Tela e AdvPL fora de sincronia (um compilado sem o outro): melhor parar do que mostrar
      // colunas sem título.
      if (desconhecidas.length > 0) {
        this.erroInicio = `A tela não conhece as colunas ${desconhecidas.join(', ')}. `
          + 'A versão da tela e a do fonte no RPO estão diferentes.';
        return;
      }

      this.erroInicio = null;
      this.usuario = envelope.dados.usuario;
      this.permitidas = envelope.dados.campos;
      this.colunasBloqueadas = COLUNAS.filter(c => !c.local).length - this.permitidas.length;
      this.layoutTabela = this.lerLayoutTabela();
      this.iniciado = true;
      this.montarColunasTabela();
      this.consultarPendente();
    } catch {
      this.erroInicio = 'Resposta do AdvPL não é um JSON válido.';
    }
  }

  private processarMes(conteudo: string): void {
    const recebidoEm = performance.now();
    const pedido = this.pedidoAtual;

    clearTimeout(this.esperaMes);

    // Resposta que chegou depois do tempo limite: a consulta já foi encerrada.
    if (!pedido || !this.consultando) {
      return;
    }

    try {
      const envelope = JSON.parse(conteudo) as RhMesEnvelope;

      if (!envelope.sucesso) {
        this.notificacao.error(envelope.mensagem || 'O AdvPL não devolveu os dados do relatório.');
        this.finalizarConsulta();
        return;
      }

      const campos = envelope.campos ?? [];

      for (const valores of envelope.linhas ?? []) {
        this.linhas.push(this.paraLinha(campos, valores));
      }

      this.medicoes.push({
        periodo: pedido.periodo,
        linhas: envelope.total ?? 0,
        tamanhoKb: Number((conteudo.length / 1024).toFixed(1)),
        historicosSeg: envelope.tempos?.historicos ?? 0,
        montagemSeg: envelope.tempos?.montagem ?? 0,
        idaVoltaSeg: Number(((recebidoEm - this.enviadoEm) / 1000).toFixed(1))
      });
      this.progresso = Math.round(((this.totalPedidos - this.fila.length) / this.totalPedidos) * 100);
    } catch {
      this.notificacao.error('Resposta do AdvPL não é um JSON válido.');
      this.finalizarConsulta();
      return;
    }

    this.enviarProximo();
  }

  private paraLinha(campos: string[], valores: RhValor[]): LinhaRh {
    const linha: LinhaRh = {};

    campos.forEach((campo, indice) => {
      linha[campo] = valores[indice] ?? '';
    });

    for (const coluna of COLUNAS) {
      if (!(coluna.campo in linha)) {
        continue;
      }

      switch (coluna.tipo) {
        case 'D':
          linha[coluna.campo] = this.formatarData(String(linha[coluna.campo] ?? ''));
          break;
        case 'P':
          linha[coluna.campo] = this.formatarPeriodo(String(linha[coluna.campo] ?? ''));
          break;
        case 'N':
        case 'Q':
          // Um único valor não numérico numa coluna "number" quebra a renderização do po-table
          // inteiro (NG02100 no DecimalPipe): garante número aqui.
          linha[coluna.campo] = Number(linha[coluna.campo]) || 0;
          break;
        case 'S':
          linha[coluna.campo] = linha[coluna.campo] === 'S' ? 'Sim' : 'Não';
          break;
        default:
          break;
      }
    }

    return linha;
  }

  /** Foto do dia: copia as colunas locais (ausência, programa) do quadro para cada linha. */
  private preencherExtras(): void {
    if (this.modo !== 'dia') {
      return;
    }

    const locais = COLUNAS.filter(c => c.local);

    for (const linha of this.linhas) {
      const extra = this.extras?.get(String(linha['MATRICULA'] ?? ''));

      for (const coluna of locais) {
        // null em coluna numérica fica vazio no po-table (texto quebraria a tabela).
        linha[coluna.campo] = extra?.[coluna.campo] ?? (coluna.tipo === 'Q' ? null : '');
      }
    }
  }

  /** Opções do filtro de área: os códigos que vieram na consulta, com a descrição. */
  private montarOpcoesArea(): void {
    const mapa = new Map<string, string>();

    for (const linha of this.linhas) {
      const codigo = String(linha['COD_AREA'] ?? '');

      if (!mapa.has(codigo)) {
        mapa.set(codigo, String(linha['DESC_AREA'] ?? ''));
      }
    }

    this.opcoesArea = [...mapa.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([codigo, descricao]) => ({
        value: codigo,
        label: codigo ? [codigo, descricao].filter(Boolean).join(' - ') : '(sem área)'
      }));
    // Código escolhido que não veio na consulta nova sairia invisível do filtro: descarta.
    this.areas = (this.areas ?? []).filter(codigo => mapa.has(codigo));
  }

  /** O filtro de área só aparece se o nível de acesso libera a coluna. */
  protected get temArea(): boolean {
    return this.permitidas.includes('COD_AREA');
  }

  private calcularTotais(): void {
    const total = (titulo: string, valor: number): Total => ({ titulo, valor, exibido: valor });
    const funcionarios = new Set(this.linhas.map(linha => `${linha['FILIAL']}|${linha['MATRICULA']}`));
    const contar = (filtro: (linha: LinhaRh) => boolean): number => this.linhas.filter(filtro).length;

    this.totais = [
      { ...total('Funcionários', funcionarios.size), detalhe: 'distintos no período', filtro: TODAS },
      { ...total('Linhas', this.linhas.length), detalhe: 'funcionário × mês' },
      { ...total('Demitidos', contar(linha => linha['SITUACAO'] === 'DEMITIDO')), detalhe: 'no período', filtro: DEMITIDOS }
    ];

    for (const [codigo, texto] of Object.entries(SITUACOES_MES)) {
      if (codigo !== 'ATIVO') {
        this.totais.push({
          ...total(TITULOS_CARTAO[codigo] ?? texto, contar(linha => linha['SITUACAO'] === codigo)),
          detalhe: 'linhas no período',
          filtro: codigo
        });
      }
    }

    this.contarTotais();
  }

  /** Os totais sobem de zero até o valor. Quem pediu menos movimento no sistema vê o valor direto. */
  private contarTotais(): void {
    cancelAnimationFrame(this.quadroContagem);

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const inicio = performance.now();
    const passo = (agora: number): void => {
      const fracao = Math.min(1, (agora - inicio) / CONTAGEM_MS);
      // Desacelera no fim (ease-out cúbico).
      const suave = 1 - Math.pow(1 - fracao, 3);

      for (const t of this.totais) {
        t.exibido = fracao < 1 ? t.valor * suave : t.valor;
      }

      if (fracao < 1) {
        this.quadroContagem = requestAnimationFrame(passo);
      }
    };

    for (const t of this.totais) {
      t.exibido = 0;
    }

    this.quadroContagem = requestAnimationFrame(passo);
  }

  private paraColunaTabela(coluna: DefinicaoColuna): PoTableColumn {
    const base: PoTableColumn = {
      property: coluna.campo,
      label: coluna.titulo,
      visible: this.visiveis.includes(coluna.campo),
      tooltip: coluna.ajuda,
      // Colunas novas do layout do RH: destaque (classe po-text-nova no styles.css).
      color: coluna.nova ? 'nova' : undefined
    };

    switch (coluna.tipo) {
      case 'N':
        return { ...base, type: 'number', format: '1.2-2' };
      case 'Q':
        return { ...base, type: 'number', format: '1.0-2' };
      default:
        return { ...base, type: 'string' };
    }
  }

  /** AAAAMMDD -> DD/MM/AAAA; vazio continua vazio. */
  private formatarData(valor: string): string {
    if (valor.length !== 8) {
      return valor;
    }

    return `${valor.substring(6, 8)}/${valor.substring(4, 6)}/${valor.substring(0, 4)}`;
  }

  /** AAAAMM -> MM/AAAA; na foto do dia o período é a data (AAAAMMDD -> DD/MM/AAAA). */
  private formatarPeriodo(valor: string): string {
    if (valor.length === 8) {
      return this.formatarData(valor);
    }

    if (valor.length !== 6) {
      return valor;
    }

    return `${valor.substring(4, 6)}/${valor.substring(0, 4)}`;
  }

  /** MM/AAAA (ou MMAAAA, como a máscara pode devolver) -> AAAAMM; inválido devolve ''. */
  private paraAaaaMm(valor: string): string {
    const digitos = (valor ?? '').replace(/\D/g, '');

    if (digitos.length !== 6) {
      return '';
    }

    const mes = Number(digitos.substring(0, 2));

    if (mes < 1 || mes > 12) {
      return '';
    }

    return `${digitos.substring(2, 6)}${digitos.substring(0, 2)}`;
  }

  /** Todos os meses de AAAAMM até AAAAMM, inclusive. */
  private mesesEntre(de: string, ate: string): string[] {
    const meses: string[] = [];
    let ano = Number(de.substring(0, 4));
    let mes = Number(de.substring(4, 6));

    while (`${ano}${String(mes).padStart(2, '0')}` <= ate) {
      meses.push(`${ano}${String(mes).padStart(2, '0')}`);
      mes++;

      if (mes > 12) {
        mes = 1;
        ano++;
      }
    }

    return meses;
  }
}
