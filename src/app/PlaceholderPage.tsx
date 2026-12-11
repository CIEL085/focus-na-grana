/** Tela provisória da Etapa 0. Some quando a feature da rota for entregue. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="rounded-card border-border bg-surface shadow-card border p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted mt-2 text-sm">Em construção.</p>
    </section>
  );
}
