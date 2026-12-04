import { Component } from '@angular/core';

@Component({
  selector: 'app-chamados',
  imports: [],
  templateUrl: './chamados.html',
  styleUrl: './chamados.css',
})
export class Chamados {
  readonly priorities = ['alta', 'media', 'baixa'];
  
}
