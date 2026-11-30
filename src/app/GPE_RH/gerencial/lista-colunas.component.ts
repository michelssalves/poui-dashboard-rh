import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';

/** Uma coluna na lista de escolha: marcada (aparece/sai) ou não, na ordem da lista. */
export interface ItemColuna {
  campo: string;
  titulo: string;
  incluir: boolean;
}

/**
 * Aplica uma ordem salva ("+campo" marcada, "-campo" desmarcada) sobre as colunas disponíveis.
 * Campo que não existe mais é ignorado; coluna nova, que não existia quando o usuário salvou, entra
 * no fim com `incluirNova`.
 */
export function ordenarItens(
  salvas: string[],
  disponiveis: { campo: string; titulo: string }[],
  incluirNova: (campo: string) => boolean
): ItemColuna[] {
  const restantes = new Map(disponiveis.map(coluna => [coluna.campo, coluna]));
  const ordenadas: ItemColuna[] = [];

  for (const item of salvas) {
    const campo = item.substring(1);
    const coluna = restantes.get(campo);

    if (coluna && (item.startsWith('+') || item.startsWith('-'))) {
      ordenadas.push({ campo, titulo: coluna.titulo, incluir: item.startsWith('+') });
      restantes.delete(campo);
    }
  }

  return [
    ...ordenadas,
    ...[...restantes.values()].map(coluna => ({ campo: coluna.campo, titulo: coluna.titulo, incluir: incluirNova(coluna.campo) }))
  ];
}

/** Ordem no formato salvo no localStorage: "+campo" marcada, "-campo" desmarcada. */
export function paraOrdemSalva(itens: ItemColuna[]): string[] {
  return itens.map(item => `${item.incluir ? '+' : '-'}${item.campo}`);
}

/** As duas listas têm as mesmas colunas, na mesma ordem e com a mesma marcação? */
export function mesmaOrdem(a: ItemColuna[], b: ItemColuna[]): boolean {
  return a.length === b.length && a.every((item, i) => item.campo === b[i].campo && item.incluir === b[i].incluir);
}

/**
 * Lista de colunas com marcação e ordem: arrastar pela alça, setas de uma posição e atalhos para o
 * topo/fim. Usada nas janelas "Colunas da tabela" e "Colunas do Excel". Altera o array recebido.
 */
@Component({
  selector: 'app-lista-colunas',
  imports: [CommonModule, FormsModule, DragDropModule],
  template: `
    <ol class="ordem-colunas" cdkDropList (cdkDropListDropped)="soltar($event)">
      <li
        *ngFor="let coluna of colunas; let i = index"
        [class.oculta]="!coluna.incluir"
        cdkDrag
        cdkDragLockAxis="y"
        cdkDragBoundary=".ordem-colunas"
      >
        <span class="alca-arraste" cdkDragHandle title="Arraste para mudar a posição" aria-hidden="true">⠿</span>
        <label>
          <input type="checkbox" [(ngModel)]="coluna.incluir" [name]="prefixo + '-' + coluna.campo" />
          {{ coluna.titulo }}
        </label>
        <span class="ordem-botoes">
          <button
            type="button"
            title="Para o topo"
            [disabled]="i === 0"
            [attr.aria-label]="'Mover ' + coluna.titulo + ' para o topo'"
            (click)="mover(i, 0)"
          >⤒</button>
          <button
            type="button"
            title="Uma posição acima"
            [disabled]="i === 0"
            [attr.aria-label]="'Mover ' + coluna.titulo + ' para cima'"
            (click)="mover(i, i - 1)"
          >↑</button>
          <button
            type="button"
            title="Uma posição abaixo"
            [disabled]="i === colunas.length - 1"
            [attr.aria-label]="'Mover ' + coluna.titulo + ' para baixo'"
            (click)="mover(i, i + 1)"
          >↓</button>
          <button
            type="button"
            title="Para o fim"
            [disabled]="i === colunas.length - 1"
            [attr.aria-label]="'Mover ' + coluna.titulo + ' para o fim'"
            (click)="mover(i, colunas.length - 1)"
          >⤓</button>
        </span>
      </li>
    </ol>
  `,
  styles: `
    .ordem-colunas {
      max-height: 50vh;
      overflow-y: auto;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .ordem-colunas li {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 8px;
      border-bottom: 1px solid var(--color-neutral-light-20, #ddd);
      background: var(--color-neutral-light-00, #fff);
    }

    .ordem-colunas li.oculta {
      color: var(--color-neutral-dark-70, #6b6b6b);
    }

    .ordem-colunas label {
      flex: 1;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }

    .ordem-colunas input[type='checkbox'] {
      width: 18px;
      height: 18px;
    }

    .ordem-botoes {
      display: inline-flex;
      gap: 6px;
    }

    .ordem-botoes button {
      min-width: 36px;
      min-height: 36px;
      cursor: pointer;
    }

    /* Alça de arraste: só ela inicia o arraste, para o clique no checkbox e nas setas continuar normal. */
    .alca-arraste {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      min-height: 36px;
      font-size: 1.1rem;
      color: var(--color-neutral-mid-60, #6b7280);
      cursor: grab;
      touch-action: none;
    }

    .alca-arraste:hover {
      color: var(--color-brand-01-base);
    }

    /* Espaço vazio onde a coluna arrastada vai entrar. */
    .ordem-colunas li.cdk-drag-placeholder {
      opacity: 0.35;
      background: var(--color-brand-01-lightest);
    }

    /* As outras linhas abrem espaço suavemente enquanto se arrasta. */
    .ordem-colunas.cdk-drop-list-dragging li:not(.cdk-drag-placeholder) {
      transition: transform 150ms ease;
    }
  `
})
export class ListaColunasComponent {
  @Input({ required: true }) colunas: ItemColuna[] = [];
  /** Prefixo do name dos checkboxes, para as duas listas não colidirem. */
  @Input() prefixo = 'coluna';

  /** Setas: uma posição, ou direto para o topo/fim (destino fora da lista é ajustado). */
  protected mover(indice: number, destino: number): void {
    const alvo = Math.max(0, Math.min(destino, this.colunas.length - 1));

    if (alvo !== indice) {
      moveItemInArray(this.colunas, indice, alvo);
    }
  }

  protected soltar(evento: CdkDragDrop<ItemColuna[]>): void {
    moveItemInArray(this.colunas, evento.previousIndex, evento.currentIndex);
  }
}
