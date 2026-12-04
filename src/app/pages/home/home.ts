import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <main class="home">
      <img src="/logo.svg" alt="" width="56" height="56">
      <h1>DevPrado</h1>
      <p class="subtitle">Desenvolvimento web por Cristiano Prado</p>
      <p>
        Sou desenvolvedor web e assistente de TI. No DevPrado, desenvolvo sites e aplicações
        com Angular, com foco em soluções para a rotina das empresas.
      </p>
      <nav aria-label="Links do DevPrado">
        <a href="https://github.com/Cris-Prado">Ver projetos no GitHub</a>
        <a routerLink="/login">Entrar no sistema</a>
      </nav>
    </main>
  `,
  styles: `
    .home {
      display: grid;
      align-content: center;
      justify-items: start;
      gap: 1rem;
      min-height: 100svh;
      height: auto;
      padding: clamp(1.5rem, 8vw, 8rem);
    }

    h1 {
      font-size: clamp(2.75rem, 10vw, 6rem);
      line-height: 1;
    }

    p {
      max-width: 55ch;
    }

    .subtitle {
      font-size: 1.25rem;
      font-weight: 600;
    }

    nav {
      display: flex;
      flex-wrap: wrap;
      gap: 1.25rem;
    }

    a {
      text-decoration: underline;
      text-underline-offset: 0.25em;
    }
  `,
})
export class Home {}
