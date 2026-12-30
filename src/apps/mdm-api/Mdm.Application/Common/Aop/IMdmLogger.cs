namespace Mdm.Application.Common.Aop;

/// <summary>
/// Elige el adaptador de trazas de MDM al decorar un manejador con <c>[LoggerAspect(Type = typeof(IMdmLogger), …)]</c>
/// (D-087). Lo implementa Infrastructure. Nunca se escriben los valores de los argumentos: solo su nombre y su tipo.
/// </summary>
public interface IMdmLogger : BeyondNetCode.Shell.Aop.Aspects.ILogger;
