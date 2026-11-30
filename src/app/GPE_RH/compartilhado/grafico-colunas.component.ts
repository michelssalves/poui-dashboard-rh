import { AfterViewInit, Component, ElementRef, EventEmitter, Input, NgZone, OnChanges, OnDestroy, Output } from '@angular/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { ECharts, EChartsCoreOption, init, use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

/** Série do gráfico; cor é variável do tema ("--color-11") ou hex. */
export interface SerieColunas {
  label: string;
  data: number[];
  cor: string;
}

export interface CliqueColuna {
  serie: string;
  categoria: string;
}

/** Série fantasma, empilhada por cima, que só carrega o rótulo do topo da coluna. */
const SERIE_TOPO = '__topo';

/**
 * Gráfico de colunas em ECharts direto (o mesmo que o po-chart usa por dentro e já vem no pacote do PO-UI).
 * Padrão das telas PO-UI (26/11/2026, mesmo componente da tela de entradas × endereçamento): número em
 * cada coluna, rótulo opcional acima da coluna e a imagem do gráfico para o Excel (`imagem()`).
 */
@Component({
  selector: 'app-grafico-colunas',
  standalone: true,
  template: '',
  styles: [':host { display: block; width: 100%; }']
})
export class GraficoColunasComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() categorias: string[] = [];
  @Input() series: SerieColunas[] = [];
  @Input() empilhado = false;
  @Input() legenda = true;
  @Input() altura = 280;
  /** Texto acima de cada coluna (mesma ordem das categorias); vazio não escreve nada. */
  @Input() topo: string[] = [];
  /** Linha extra na dica de cada coluna (mesma ordem das categorias). */
  @Input() dicaExtra: string[] = [];
  @Output() clique = new EventEmitter<CliqueColuna>();

  private grafico?: ECharts;
  private observador?: ResizeObserver;

  constructor(private readonly elemento: ElementRef<HTMLElement>, private readonly zona: NgZone) {}

  ngAfterViewInit(): void {
    const host = this.elemento.nativeElement;

    host.style.height = `${this.altura}px`;
    this.zona.runOutsideAngular(() => {
      this.grafico = init(host, undefined, { renderer: 'canvas' });
      this.grafico.on('click', parametros => {
        if (parametros.seriesName !== SERIE_TOPO) {
          this.zona.run(() => this.clique.emit({ serie: String(parametros.seriesName), categoria: String(parametros.name) }));
        }
      });
      this.observador = new ResizeObserver(() => this.grafico?.resize());
      this.observador.observe(host);
    });
    this.desenhar();
  }

  ngOnChanges(): void {
    this.desenhar();
  }

  ngOnDestroy(): void {
    this.observador?.disconnect();
    this.grafico?.dispose();
  }

  /** PNG do gráfico (2x, fundo branco) para o Excel; null se ainda não foi desenhado. */
  imagem(): { dataUrl: string; largura: number; altura: number } | null {
    if (!this.grafico) {
      return null;
    }

    return {
      dataUrl: this.grafico.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' }),
      largura: this.grafico.getWidth(),
      altura: this.grafico.getHeight()
    };
  }

  private desenhar(): void {
    if (this.grafico) {
      this.zona.runOutsideAngular(() => this.grafico?.setOption(this.opcoes(), { notMerge: true }));
    }
  }

  private opcoes(): EChartsCoreOption {
    const texto = corDoTema('--color-neutral-dark-70', '#4a5c73');
    const fonte = getComputedStyle(document.body).fontFamily;
    const comTopo = this.topo.some(rotulo => !!rotulo);

    const barras = this.series.map(serie => ({
      type: 'bar',
      name: serie.label,
      stack: this.empilhado ? 'total' : undefined,
      // Zero vira vazio: sem "0" escrito em pedaço sem altura.
      data: serie.data.map(valor => valor || null),
      itemStyle: { color: corDoTema(serie.cor, serie.cor) },
      barMaxWidth: 56,
      label: {
        show: true,
        position: this.empilhado ? 'inside' : 'top',
        color: this.empilhado ? '#ffffff' : texto,
        fontWeight: 600
      },
      emphasis: { focus: 'series' }
    }));

    // Barra de altura zero no topo da pilha: o rótulo "top" dela fica logo acima da coluna inteira.
    const topo = comTopo
      ? [{
          type: 'bar',
          name: SERIE_TOPO,
          stack: this.empilhado ? 'total' : undefined,
          data: this.categorias.map(() => 0),
          silent: true,
          tooltip: { show: false },
          itemStyle: { color: 'transparent' },
          label: {
            show: true,
            position: 'top',
            color: texto,
            fontSize: 11,
            fontWeight: 600,
            formatter: (parametros: { dataIndex: number }) => this.topo[parametros.dataIndex] ?? ''
          }
        }]
      : [];

    return {
      textStyle: { fontFamily: fonte },
      animationDuration: 400,
      grid: { left: 8, right: 8, top: comTopo ? 36 : 24, bottom: this.legenda ? 36 : 8, containLabel: true },
      legend: this.legenda
        ? { bottom: 0, data: this.series.map(serie => serie.label), textStyle: { color: texto }, icon: 'roundRect' }
        : { show: false },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (itens: Array<{ seriesName: string; value: number | null; marker: string; dataIndex: number; name: string }>) => {
          const visiveis = itens.filter(item => item.seriesName !== SERIE_TOPO);
          const indice = visiveis[0]?.dataIndex ?? 0;
          const linhas = visiveis.map(item => `${item.marker}${item.seriesName}: <b>${(item.value ?? 0).toLocaleString('pt-BR')}</b>`);

          if (this.dicaExtra[indice]) {
            linhas.push(this.dicaExtra[indice]);
          }

          return [`<b>${visiveis[0]?.name ?? ''}</b>`, ...linhas].join('<br>');
        }
      },
      xAxis: {
        type: 'category',
        data: this.categorias,
        axisTick: { show: false },
        // Todas as categorias, quebrando a linha se não couber ("3 a 5 dias", "Pendente").
        axisLabel: { color: texto, interval: 0, overflow: 'break', width: 72 }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: texto },
        splitLine: { lineStyle: { color: corDoTema('--color-neutral-light-20', '#e6e9ec') } }
      },
      series: [...barras, ...topo]
    };
  }
}

/** Valor de uma variável CSS do tema (ex.: "--color-11"); hex ou variável ausente cai no padrão. */
function corDoTema(cor: string, padrao: string): string {
  if (!cor.startsWith('--')) {
    return cor;
  }

  return getComputedStyle(document.documentElement).getPropertyValue(cor).trim() || padrao;
}
