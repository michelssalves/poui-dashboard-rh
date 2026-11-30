import { Component } from '@angular/core';
import { DashboardComponent } from './GPE_RH/dashboard/dashboard.component';

@Component({
  selector: 'app-root',
  imports: [DashboardComponent],
  template: '<rh-dashboard></rh-dashboard>'
})
export class AppComponent {}
