import { NavLink, Outlet } from 'react-router';

const links = [
  ['/', 'Dashboard'],
  ['/cartoes', 'Cartões'],
  ['/fixas', 'Fixas'],
  ['/variaveis', 'Variáveis'],
  ['/ganhos', 'Ganhos'],
  ['/projecao', 'Projeção'],
  ['/carteira', 'Carteira'],
  ['/investimentos', 'Investimentos'],
  ['/metas', 'Metas'],
  ['/dicas', 'Dicas'],
  ['/personalizar', 'Personalizar'],
  ['/configuracoes', 'Configurações'],
] as const;

/** Layout provisório da Etapa 0. A Etapa 1 troca por sidebar/barra inferior, topbar e área do Fox. */
export function RootLayout() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-8">
      <nav aria-label="Principal" className="flex flex-wrap gap-2">
        {links.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `rounded-chip border px-3 py-1 text-sm ${
                isActive ? 'border-brand-500 bg-brand-500 text-on-brand' : 'border-border text-muted hover:text-primary'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
