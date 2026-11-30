import { COLUNAS } from './colunas';

/**
 * Colunas que cada usuário deixou visíveis na tabela (o Excel sai com elas). Fica no localStorage
 * do navegador embutido, separado pelo código do usuário do Protheus, porque a mesma máquina pode
 * ser usada por mais de uma pessoa.
 *
 * O localStorage pode não existir ou falhar (perfil sem gravação, cota): aí a tela segue com o
 * padrão e só não lembra a escolha.
 */
const VERSAO = 'v2';

/**
 * Colunas que entraram na v2 (as da foto do dia vindas do quadro, 25/11/2026). Quem salvou a
 * escolha na v1 as recebe uma vez, conforme o padrão delas; depois vale o que gravar na v2.
 */
const NOVAS_V2 = COLUNAS.filter(c => c.local).map(c => c.campo);

export function visiveisPadrao(): string[] {
  return COLUNAS.filter(c => c.padrao === 'visivel').map(c => c.campo);
}

export function lerVisiveis(usuario: string): string[] {
  try {
    const texto = localStorage.getItem(chave(usuario)) ?? migrarV1(usuario);

    if (!texto) {
      return visiveisPadrao();
    }

    const conhecidos = new Set(COLUNAS.map(c => c.campo));
    const salvas = JSON.parse(texto) as unknown;

    return Array.isArray(salvas)
      ? salvas.filter((campo): campo is string => typeof campo === 'string' && conhecidos.has(campo))
      : visiveisPadrao();
  } catch {
    return visiveisPadrao();
  }
}

export function gravarVisiveis(usuario: string, visiveis: string[]): void {
  try {
    localStorage.setItem(chave(usuario), JSON.stringify(visiveis));
  } catch {
    // Sem localStorage a tela continua funcionando; só não lembra a escolha.
  }
}

export function apagarVisiveis(usuario: string): void {
  try {
    localStorage.removeItem(chave(usuario));
  } catch {
    // idem gravarVisiveis
  }
}

/** Escolha gravada na v1, com as colunas novas da v2 que nascem visíveis; null se não havia escolha. */
function migrarV1(usuario: string): string | null {
  const chaveV1 = `gerencial-rh:v1:${usuario || 'sem-usuario'}`;
  const texto = localStorage.getItem(chaveV1);

  if (!texto) {
    return null;
  }

  const salvas = JSON.parse(texto) as unknown;
  const padrao = new Set(visiveisPadrao());
  const migradas = Array.isArray(salvas)
    ? JSON.stringify([...salvas, ...NOVAS_V2.filter(campo => padrao.has(campo) && !salvas.includes(campo))])
    : null;

  if (migradas) {
    localStorage.setItem(chave(usuario), migradas);
  }

  localStorage.removeItem(chaveV1);

  return migradas;
}

function chave(usuario: string): string {
  return `gerencial-rh:${VERSAO}:${usuario || 'sem-usuario'}`;
}

/**
 * Ordem e marcação das colunas escolhidas pelo usuário ("+campo" marcada, "-campo" não), da tabela ou
 * do Excel (janelas "Colunas da tabela" e "Colunas do Excel", mesmo padrão do relatório de entradas do
 * estoque). Sem nada salvo (null) vale o padrão: na tabela, as colunas padrão; no Excel, as visíveis
 * da tabela.
 */
export type ListaColunas = 'tabela' | 'excel';

export function lerOrdem(usuario: string, lista: ListaColunas): string[] | null {
  try {
    const salvas = JSON.parse(localStorage.getItem(chaveOrdem(usuario, lista)) ?? 'null') as unknown;

    return Array.isArray(salvas) ? salvas.filter((item): item is string => typeof item === 'string') : null;
  } catch {
    return null;
  }
}

export function gravarOrdem(usuario: string, lista: ListaColunas, ordem: string[]): boolean {
  try {
    localStorage.setItem(chaveOrdem(usuario, lista), JSON.stringify(ordem));
    return true;
  } catch {
    return false;
  }
}

export function apagarOrdem(usuario: string, lista: ListaColunas): void {
  try {
    localStorage.removeItem(chaveOrdem(usuario, lista));
  } catch {
    // idem gravarVisiveis
  }
}

/** Existe escolha de colunas no formato antigo (só as visíveis, do gerenciador do po-table)? */
export function temVisiveisSalvas(usuario: string): boolean {
  try {
    return localStorage.getItem(chave(usuario)) !== null || localStorage.getItem(`gerencial-rh:v1:${usuario || 'sem-usuario'}`) !== null;
  } catch {
    return false;
  }
}

function chaveOrdem(usuario: string, lista: ListaColunas): string {
  return `gerencial-rh:${lista}:v1:${usuario || 'sem-usuario'}`;
}
