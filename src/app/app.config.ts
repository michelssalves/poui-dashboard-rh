import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, LOCALE_ID, importProvidersFrom, provideZoneChangeDetection } from '@angular/core';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';

// Sem Router de proposito: a tela roda dentro do Protheus (FwCallApp) e toda troca de dados passa
// pelo WebChannel. O Router, sem rota para casar na navegacao inicial, dava NG04002 nas outras
// telas FwCallApp e deixava a tela travada. O HttpClient fica so porque componentes do PO-UI
// (po-icon, po-multiselect) o injetam; a tela nao faz chamada HTTP.

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideHttpClient(),
    importProvidersFrom(BrowserAnimationsModule),
    { provide: LOCALE_ID, useValue: 'pt-BR' }
  ]
};
