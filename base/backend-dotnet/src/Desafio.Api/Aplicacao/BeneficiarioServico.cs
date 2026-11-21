using Desafio.Api.Dominio;
using Desafio.Api.Infraestrutura;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Desafio.Api.Aplicacao;

public class BeneficiarioServico(AppDbContext db)
{
    private const string CodigoViolacaoDeUnicidade = "23505";

    public async Task<Beneficiario> ObterAsync(Guid id, CancellationToken cancellationToken)
    {
        return await db.Beneficiarios.FirstOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new NaoEncontradoException("Beneficiario não encontrado");
    }

    public async Task<Beneficiario>CriarAsync(BeneficiarioRequestDados dados, CancellationToken cancellationToken)
    {
        var beneficiario =  new Beneficiario(dados.NomeCompleto, dados.Cpf, dados.DataNascimento, dados.PlanoId);

        await GarantirPlanoExistenteAsync(beneficiario.PlanoId, cancellationToken);
        await GarantirCpfUnicoAsync(beneficiario.Cpf, cancellationToken);

        db.Beneficiarios.Add(beneficiario);
        await SalvarAsync(cancellationToken);
        return beneficiario;
    }

    public async Task<Beneficiario> AtualizarAsync(Guid id, AtualizarBeneficiarioDados dados, CancellationToken cancellationToken)
    {
        var beneficiario = await ObterAsync(id, cancellationToken);

        beneficiario.Atualizar(dados.NomeCompleto, dados.DataNascimento, dados.PlanoId, dados.Status);
        await GarantirPlanoExistenteAsync(beneficiario.PlanoId, cancellationToken);
        await SalvarAsync(cancellationToken);

        return beneficiario;
    }

    public async Task ExcluirAsync(Guid id, CancellationToken cancellationToken)
    {
        var beneficiario = await ObterAsync(id, cancellationToken);

        beneficiario.Excluir();
        await SalvarAsync(cancellationToken);
    }

    private async Task GarantirCpfUnicoAsync(string cpf, CancellationToken cancellationToken)
    {
        var conflito = await db.Beneficiarios
              .IgnoreQueryFilters()
              .AsNoTracking()
              .Where(b => b.Cpf == cpf)
              .FirstOrDefaultAsync(cancellationToken);

        if (conflito is null) 
        {
            return;
        }

        throw new ConflitoException(
              "Já existe um beneficiário cadastrado com esse CPF",
              [new DetalheErro("cpf", "duplicado")]);
    }

    private async Task SalvarAsync(CancellationToken cancellationToken)
    {
          try
          {
              await db.SaveChangesAsync(cancellationToken);
          }
          catch(DbUpdateException excecao) when (EhViolacaoDeUnicidade(excecao))
          {
            throw new ConflitoException("Já existe um beneficiário cadastrado com esse CPF");
          }
    }

    private static bool EhViolacaoDeUnicidade(DbUpdateException excecao) =>
        excecao.InnerException is PostgresException postgres &&
        postgres.SqlState == CodigoViolacaoDeUnicidade;
    

    private async Task GarantirPlanoExistenteAsync(Guid planoId, CancellationToken cancellationToken)
    {
        var exists = await db.Planos.AnyAsync(p => p.Id == planoId, cancellationToken);

        if (!exists)
        {
            throw new NaoProcessavelException("Plano não encontrado", [new DetalheErro("plano_id", "inexistente")]);
        }

    }
}

public sealed record BeneficiarioRequestDados(
    string? NomeCompleto,
    string? Cpf,
    DateOnly? DataNascimento,
    Guid? PlanoId);

public sealed record AtualizarBeneficiarioDados(
    string? NomeCompleto,
    DateOnly? DataNascimento,
    Guid? PlanoId,
    StatusBeneficiario? Status);
