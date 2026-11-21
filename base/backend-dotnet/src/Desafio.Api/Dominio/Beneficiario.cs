using System.Text.RegularExpressions;

namespace Desafio.Api.Dominio;

public enum StatusBeneficiario
{
    ATIVO,
    INATIVO,
}

public partial class Beneficiario
{
    private Beneficiario() { }

    public Beneficiario(string? nomeCompleto, string? cpf, DateOnly? dataNascimento, Guid? planoId)
    {
        Id = Guid.NewGuid();
        Status = StatusBeneficiario.ATIVO;
        DataCadastro = DateTime.UtcNow;

        // O CPF só é validado aqui: depois de criado ele não muda (SPEC: o PUT ignora o cpf).
        cpf = cpf?.Trim() ?? string.Empty;
        var detalhes = new List<DetalheErro>();

        if (cpf.Length == 0)
        {
            detalhes.Add(new DetalheErro("cpf", "obrigatorio"));
        }
        else if (!FormatoDoCpf().IsMatch(cpf))
        {
            detalhes.Add(new DetalheErro("cpf", "formato_invalido"));
        }

        Cpf = cpf;
        DefinirDados(nomeCompleto, dataNascimento, planoId, detalhes);
    }

    public Guid Id { get; private set; }

    public string NomeCompleto { get; private set; } = null!;

    public string Cpf { get; private set; } = null!;

    public DateOnly DataNascimento { get; private set; }

    public StatusBeneficiario Status { get; private set; }

    public Guid PlanoId { get; private set; }

    public Plano? Plano { get; set; }

    public DateTime DataCadastro { get; private set; }

    // Os campos que o cliente pode editar. Usado na criação e, depois, no PUT.
    public void DefinirDados(string? nomeCompleto, DateOnly? dataNascimento, Guid? planoId) =>
        DefinirDados(nomeCompleto, dataNascimento, planoId, []);

    // Recebe a lista de erros já encontrados (o CPF, na criação) para devolver todos juntos.
    private void DefinirDados(
        string? nomeCompleto,
        DateOnly? dataNascimento,
        Guid? planoId,
        List<DetalheErro> detalhes)
    {
        nomeCompleto = nomeCompleto?.Trim() ?? string.Empty;

        if (nomeCompleto.Length == 0)
        {
            detalhes.Add(new DetalheErro("nome_completo", "obrigatorio"));
        }
        else if (nomeCompleto.Length is < 3 or > 120)
        {
            detalhes.Add(new DetalheErro("nome_completo", "tamanho_invalido"));
        }

        if (dataNascimento is null)
        {
            detalhes.Add(new DetalheErro("data_nascimento", "obrigatorio"));
        }
        else if (dataNascimento >= DateOnly.FromDateTime(DateTime.UtcNow))
        {
            detalhes.Add(new DetalheErro("data_nascimento", "precisa_ser_passada"));
        }

        if (planoId is null || planoId == Guid.Empty)
        {
            detalhes.Add(new DetalheErro("plano_id", "obrigatorio"));
        }

        if (detalhes.Count > 0)
        {
            throw new ValidacaoException("Dados do beneficiário inválidos", detalhes);
        }

        NomeCompleto = nomeCompleto;
        DataNascimento = dataNascimento!.Value;
        PlanoId = planoId!.Value;
    }

    [GeneratedRegex("^[0-9]{11}$")]
    private static partial Regex FormatoDoCpf();
}
