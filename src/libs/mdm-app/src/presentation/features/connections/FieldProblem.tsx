/** El aviso de un paso que no es un campo de texto (los de texto llevan el suyo). */
export function FieldProblem({ text }: { readonly text: string | undefined }) {
  if (text === undefined) return null;
  return (
    <p role="alert" className="text-body-medium text-error">
      {text}
    </p>
  );
}
