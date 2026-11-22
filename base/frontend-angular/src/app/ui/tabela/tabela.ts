import { Component, Directive, ViewEncapsulation, input } from '@angular/core';

@Component({
  selector: 'app-tabela',
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="app-tabela-container" [attr.aria-busy]="pendente() || null">
      <div class="app-tabela-scroll">
        <table class="app-tabela">
          <ng-content />
        </table>
      </div>
      @if (pendente()) {
        <div class="app-tabela-pendente" aria-hidden="true"></div>
      }
    </div>
  `,
  styles: `
    app-tabela {
      display: block;
    }

    app-tabela .app-tabela-container {
      position: relative;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #fff;
      overflow: hidden;
    }

    app-tabela .app-tabela-scroll {
      overflow-x: auto;
    }

    app-tabela .app-tabela {
      width: 100%;
      border-collapse: collapse;
    }

    app-tabela .app-tabela-pendente {
      position: absolute;
      inset: 0;
      background: rgba(255, 255, 255, 0.55);
      pointer-events: none;
    }

    app-tabela thead[appTabelaCabecalho] {
      background: #f8fafc;
    }

    app-tabela th[appTabelaCabecalhoCelula] {
      text-align: left;
      padding: 0.72rem 0.75rem;
      border-bottom: 1px solid #e2e8f0;
      font-size: 0.75rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      white-space: nowrap;
    }

    app-tabela th[appTabelaCabecalhoCelula].alinhar-direita {
      text-align: right;
    }

    app-tabela tr[appTabelaLinha] {
      border-bottom: 1px solid #e2e8f0;
      transition: background 0.12s;
    }

    app-tabela tbody tr[appTabelaLinha]:last-child {
      border-bottom: none;
    }

    app-tabela tbody tr[appTabelaLinha]:hover {
      background: #f8fafc;
    }

    app-tabela tr[appTabelaLinha].ativa {
      background: #eff6ff;
    }

    app-tabela td[appTabelaCelula] {
      text-align: left;
      padding: 0.72rem 0.75rem;
      vertical-align: middle;
      color: #1e293b;
    }

    app-tabela td[appTabelaCelula].variante-destaque {
      font-weight: 500;
      color: #0f172a;
    }

    app-tabela td[appTabelaCelula].variante-mono {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: #334155;
    }

    app-tabela td[appTabelaCelula].variante-acoes {
      text-align: right;
      white-space: nowrap;
    }

    app-tabela .tabela-estado-celula {
      padding: 2.25rem 1rem;
      text-align: center;
      color: #64748b;
      background: #f8fafc;
    }

    app-tabela .tabela-estado-celula p {
      margin: 0 0 0.75rem;
    }

    app-tabela .tabela-estado-celula p:last-child {
      margin-bottom: 0;
    }

    app-tabela .tabela-estado-celula.erro {
      color: #991b1b;
      background: #fef2f2;
    }
  `
})
export class Tabela {
  readonly pendente = input(false);
}

@Directive({
  selector: 'thead[appTabelaCabecalho]'
})
export class TabelaCabecalho {}

@Component({
  selector: 'tbody[appTabelaCorpo]',
  template: `
    @if (carregando()) {
      <tr>
        <td [attr.colspan]="colunas()" class="tabela-estado-celula">
          <p>{{ mensagemCarregando() }}</p>
        </td>
      </tr>
    } @else if (erro()) {
      <tr>
        <td [attr.colspan]="colunas()" class="tabela-estado-celula erro">
          <p>{{ erro() }}</p>
        </td>
      </tr>
    } @else if (vazio()) {
      <tr>
        <td [attr.colspan]="colunas()" class="tabela-estado-celula">
          <ng-content select="[tabelaVazio]">
            <p>{{ mensagemVazio() }}</p>
          </ng-content>
        </td>
      </tr>
    } @else {
      <ng-content />
    }
  `
})
export class TabelaCorpo {
  readonly colunas = input.required<number>();
  readonly carregando = input(false);
  readonly erro = input<string | null>(null);
  readonly vazio = input(false);
  readonly mensagemCarregando = input('Carregando...');
  readonly mensagemVazio = input('Nenhum registro encontrado.');
}

@Directive({
  selector: 'tr[appTabelaLinha]',
  host: {
    '[class.ativa]': 'ativa()'
  }
})
export class TabelaLinha {
  readonly ativa = input(false);
}

@Directive({
  selector: 'th[appTabelaCabecalhoCelula]',
  host: {
    '[class.alinhar-direita]': "alinhar() === 'direita'"
  }
})
export class TabelaCabecalhoCelula {
  readonly alinhar = input<'esquerda' | 'direita'>('esquerda');
}

@Directive({
  selector: 'td[appTabelaCelula]',
  host: {
    '[class.variante-destaque]': "variante() === 'destaque'",
    '[class.variante-mono]': "variante() === 'mono'",
    '[class.variante-acoes]': "variante() === 'acoes'"
  }
})
export class TabelaCelula {
  readonly variante = input<'padrao' | 'destaque' | 'mono' | 'acoes'>('padrao');
}
