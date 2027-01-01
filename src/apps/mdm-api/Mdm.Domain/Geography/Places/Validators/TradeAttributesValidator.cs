using System.Text.RegularExpressions;

namespace Mdm.Domain.Geography.Places;

/// <summary>Las funciones y el código IATA. Que una función ya no se asigne a mano lo dice la raíz: es un valor conocido.</summary>
internal sealed partial class TradeAttributesValidator(ValueObject<TradeData> subject) : AbstractRuleValidator<ValueObject<TradeData>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        if (data.Functions.Count == 0 || data.Functions.Distinct().Count() != data.Functions.Count)
        {
            AddBrokenRule(nameof(TradeData.Functions), PlaceErrors.FunctionsInvalid);
        }

        if (data.IataCode is not null && !Iata().IsMatch(data.IataCode))
        {
            AddBrokenRule(nameof(TradeData.IataCode), PlaceErrors.IataInvalid);
        }
    }

    [GeneratedRegex("^[A-Z]{3}\\z", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex Iata();
}
