import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <main class="public-home" aria-labelledby="brand-title">
      <div class="public-home__content">
        <img src="/logo.svg" width="88" height="88" alt="">
        <h1 id="brand-title">DevPrado</h1>
        <p>Portfólio e desenvolvimento web de Cristiano Prado.</p>
        <p class="public-home__description">
          Projetos em Angular e um workspace para organizar tarefas, agenda e chamados de suporte.
        </p>
        <a routerLink="/dashboard">Entrar no DevPrado</a>
      </div>
    </main>
  `,
})
export class Home {}
