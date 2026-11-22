import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { mensagemDeErro } from '../nucleo/api';
import { Plano } from '../planos/plano';
import { PlanoServico } from '../planos/plano-servico';
import {
  Beneficiario,
  StatusBeneficiario,
  formatarCpf,
  formatarData
} from './beneficiario';
import { BeneficiarioForm } from './beneficiario-form';
import { BeneficiarioServico } from './beneficiario-servico';

@Component({
  selector: 'app-beneficiarios-lista',
  imports: [BeneficiarioForm],
  templateUrl: './beneficiarios-lista.html',
  styleUrl: './beneficiarios-lista.css'
})
export class BeneficiariosLista {
  private readonly servico = inject(BeneficiarioServico);
  private readonly planoServico = inject(PlanoServico);
  private readonly destroyRef = inject(DestroyRef);

  private requisicaoLista?: Subscription;

  protected readonly beneficiarios = signal<Beneficiario[]>([]);
  protected readonly planos = signal<Plano[]>([]);
  protected readonly carregando = signal(true);
  protected readonly erro = signal<string | null>(null);
  protected readonly sucesso = signal<string | null>(null);

  protected readonly pagina = signal(1);
  protected readonly tamanho = signal(10);
  protected readonly total = signal(0);
  protected readonly filtroStatus = signal<StatusBeneficiario | ''>('');
  protected readonly filtroPlanoId = signal('');

  protected readonly formularioAberto = signal(false);
  protected readonly editando = signal<Beneficiario | null>(null);
  protected readonly confirmandoExclusaoId = signal<string | null>(null);
  protected readonly excluindoId = signal<string | null>(null);

  protected readonly mapaDePlanos = computed(
    () => new Map(this.planos().map((plano) => [plano.id, plano.nome]))
  );
  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.tamanho()))
  );
  protected readonly temFiltrosAtivos = computed(
    () => this.filtroStatus() !== '' || this.filtroPlanoId() !== ''
  );

  protected readonly formatarCpf = formatarCpf;
  protected readonly formatarData = formatarData;

  constructor() {
    this.carregarPlanos();
    this.carregar();
  }

  protected nomeDoPlano(planoId: string): string {
    return this.mapaDePlanos().get(planoId) ?? 'Plano indisponível';
  }

  protected carregarPlanos(): void {
    this.planoServico
      .listar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (planos) => this.planos.set(planos),
        error: () => {
          // O bloco de planos já exibe erro se a API estiver fora.
        }
      });
  }

  protected carregar(): void {
    this.requisicaoLista?.unsubscribe();
    this.carregando.set(true);
    this.erro.set(null);

    const status = this.filtroStatus();
    const planoId = this.filtroPlanoId();

    this.requisicaoLista = this.servico
      .listar({
        pagina: this.pagina(),
        tamanho: this.tamanho(),
        status: status || null,
        plano_id: planoId || null
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resposta) => {
          this.beneficiarios.set(resposta.dados);
          this.pagina.set(resposta.pagina);
          this.tamanho.set(resposta.tamanho);
          this.total.set(resposta.total);
          this.carregando.set(false);
        },
        error: (resposta: HttpErrorResponse) => {
          this.erro.set(mensagemDeErro(resposta));
          this.carregando.set(false);
        }
      });
  }

  protected alterarFiltroStatus(valor: string): void {
    this.filtroStatus.set(valor as StatusBeneficiario | '');
    this.pagina.set(1);
    this.carregar();
  }

  protected alterarFiltroPlano(valor: string): void {
    this.filtroPlanoId.set(valor);
    this.pagina.set(1);
    this.carregar();
  }

  protected alterarTamanho(valor: string): void {
    const novoTamanho = Number(valor);
    if (novoTamanho >= 1 && novoTamanho <= 100) {
      this.tamanho.set(novoTamanho);
      this.pagina.set(1);
      this.carregar();
    }
  }

  protected limparFiltros(): void {
    this.filtroStatus.set('');
    this.filtroPlanoId.set('');
    this.pagina.set(1);
    this.carregar();
  }

  protected irParaPagina(novaPagina: number): void {
    if (novaPagina < 1 || novaPagina > this.totalPaginas() || novaPagina === this.pagina()) {
      return;
    }
    this.pagina.set(novaPagina);
    this.carregar();
  }

  protected abrirCriacao(): void {
    this.sucesso.set(null);
    this.editando.set(null);
    this.formularioAberto.set(true);
  }

  protected abrirEdicao(beneficiario: Beneficiario): void {
    this.sucesso.set(null);
    this.editando.set(beneficiario);
    this.formularioAberto.set(true);
  }

  protected fecharFormulario(): void {
    this.formularioAberto.set(false);
    this.editando.set(null);
  }

  protected aoSalvar(): void {
    const eraEdicao = this.editando() !== null;
    this.formularioAberto.set(false);
    this.editando.set(null);
    this.sucesso.set(
      eraEdicao ? 'Beneficiário atualizado com sucesso.' : 'Beneficiário cadastrado com sucesso.'
    );
    this.carregar();
  }

  protected pedirConfirmacaoExclusao(id: string): void {
    this.erro.set(null);
    this.sucesso.set(null);
    this.confirmandoExclusaoId.set(id);
  }

  protected cancelarExclusao(): void {
    this.confirmandoExclusaoId.set(null);
  }

  protected confirmarExclusao(beneficiario: Beneficiario): void {
    this.excluindoId.set(beneficiario.id);
    this.erro.set(null);
    this.sucesso.set(null);

    this.servico
      .excluir(beneficiario.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.excluindoId.set(null);
          this.confirmandoExclusaoId.set(null);
          this.sucesso.set(`Beneficiário "${beneficiario.nome_completo}" excluído.`);

          if (this.beneficiarios().length === 1 && this.pagina() > 1) {
            this.pagina.set(this.pagina() - 1);
          }

          this.carregar();
        },
        error: (resposta: HttpErrorResponse) => {
          this.excluindoId.set(null);
          this.confirmandoExclusaoId.set(null);
          this.erro.set(mensagemDeErro(resposta));
        }
      });
  }
}
