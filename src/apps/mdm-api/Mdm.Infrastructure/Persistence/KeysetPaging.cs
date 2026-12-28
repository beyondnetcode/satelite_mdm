using System.Globalization;
using System.Linq.Expressions;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Continuación de un listado tras una posición (ADR-0261): el campo de orden y, a igualdad, el <c>Id</c>.</summary>
internal static class KeysetPaging
{
    /// <summary>
    /// <c>campo &gt; clave, o campo = clave e id &gt; último id</c> (con <c>&lt;</c> si es descendente). La compara el motor, con la
    /// misma intercalación con que ordena.
    /// </summary>
    public static Expression<Func<TRow, bool>> Beyond<TRow, TKey>(Expression<Func<TRow, TKey>> key, (string Key, Guid Id) after, bool descending)
    {
        var (field, row, id) = (key.Body, key.Parameters[0], after.Id);
        Expression last;
        Expression compared = field;
        Expression against;
        if (typeof(TKey) == typeof(string))
        {
            var text = after.Key;
            last = Captured(() => text);
            compared = Expression.Call(typeof(string), nameof(string.Compare), null, field, last);
            against = Expression.Constant(0);
        }
        else
        {
            var instant = DateTimeOffset.ParseExact(after.Key, "O", CultureInfo.InvariantCulture);
            last = Captured(() => instant);
            against = last;
        }

        var beyond = descending ? Expression.LessThan(compared, against) : Expression.GreaterThan(compared, against);
        var nextId = Expression.GreaterThan(
            Expression.Call(Expression.Property(row, "Id"), nameof(Guid.CompareTo), null, Captured(() => id)),
            Expression.Constant(0));
        return Expression.Lambda<Func<TRow, bool>>(Expression.OrElse(beyond, Expression.AndAlso(Expression.Equal(field, last), nextId)), row);
    }

    /// <summary>Un valor capturado viaja como parámetro de la consulta; una constante iría en el texto SQL.</summary>
    private static Expression Captured<T>(Expression<Func<T>> value) => value.Body;
}
