/** Erro geral do formulário (o que não pertence a um campo). */
export function ErrorBox({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
      {message}
    </p>
  ) : null;
}
