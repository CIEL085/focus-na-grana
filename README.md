# Focus na Grana

> Finanças pessoais com dashboards, cartões 3D, projeção do saldo, carteira de investimentos, metas configuráveis
> e o **Fox**, uma raposa que reage à sua saúde financeira e dá dicas.

**Status:** Fase 1 em andamento. É um front-end completo com **dados 100% fictícios**, sem backend.
A Fase 2 vai ligar o Supabase (banco e autenticação) e o N8N (automações).

<!-- Screenshots nos temas Escuro e Claro entram aqui na Etapa 6. -->

## O que ele faz

- **Carteira × Despesas**: quanto você tem nas contas, quanto falta pagar no mês e quanto deve sobrar.
- **Cartões 3D** com tilt, reflexo e flip, além de fatura e parcelas futuras por ciclo de fechamento.
- **Lançamentos**: despesas fixas e dívidas, gastos variáveis com filtros combináveis e ganhos.
- **Projeção** de 6, 12 e 24 meses com simulador de cenários.
- **Investimentos** e indicador de reserva de emergência.
- **Metas** com aporte manual, mensal ou vinculado a investimentos ou a uma dívida, e marcos comemorados pelo Fox.
- **Personalização** de categorias, tags, cores e ícones.
- Temas **Escuro, Claro e Sistema**, e layout responsivo do celular ao desktop.

## Stack

React 19 + TypeScript (Vite) · Tailwind CSS + shadcn/ui · Motion · React Router · Zustand · TanStack Query ·
Recharts · React Hook Form + Zod · date-fns · Lucide

## Como rodar

Precisa do Node 22.12 ou mais novo (exigência do Vite 8).

```bash
npm install
npm run dev        # abre em http://localhost:5173
```

| Comando                | O que faz                                  |
| ---------------------- | ------------------------------------------ |
| `npm run build`        | Checa os tipos e gera a versão de produção |
| `npm run typecheck`    | TypeScript estrito                         |
| `npm run lint`         | ESLint sem nenhum aviso                    |
| `npm run format:check` | Prettier                                   |
| `npm test`             | Testes (Vitest) das regras de cálculo      |

Os dados fictícios são gerados na primeira abertura e ficam no navegador (`localStorage`). Para recomeçar do
zero, use **Configurações → Dados → Restaurar dados de exemplo**. Em desenvolvimento há páginas extras:
`/dev/ui` (componentes), além do botão
**Cenários do Fox** para forçar cada estado do mascote.

## Como rodar com Supabase (Fase 2)

Sem nenhuma configuração o app roda em **modo demonstração** (dados no navegador). Com as variáveis abaixo ele usa o
Supabase de verdade (login, dados por pessoa, RLS). Valores só em `.env.local` (nunca no Git); o modelo está em `.env.example`.

**Local (Docker no WSL).** Sobe um Supabase inteiro na sua máquina:

```bash
npm run db:start:local   # sobe o Supabase no WSL (aplica as migrations na primeira vez)
npm run db:reset:local   # recria o banco do zero (migrations + seed); CUIDADO: apaga tudo
node scripts/with-env.mjs --local npx vite   # app apontando para o Supabase local (--local lê .env.supabase-local)
npm run test:db          # suíte de contrato contra o Supabase local
```

O Supabase local tem Studio em http://127.0.0.1:54323 e a caixa de e-mails (confirmação de cadastro) em http://127.0.0.1:54324.
Conta de teste do seed: `alex@exemplo.test` / `teste1234`. Se vários agentes dividem o mesmo banco, não use `db:reset:local`:
aplique só as migrations novas com `supabase migration up --local --include-all`.

**Remoto.** Preencha `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_DB_URL` no `.env.local` e use `npm run db:push`
(aplica as migrations) e `npm run db:lint`. A chave `service_role` nunca vai para o navegador.

## Como o código está organizado

- `src/features/<tela>`: uma pasta por tela (dashboard, cartões, lançamentos, projeção, metas...).
- `src/services`: a única porta para os dados. Hoje é a implementação mock em `localStorage`; na Fase 2 entra a do
  Supabase com a mesma interface. Componentes nunca importam os mocks direto.
- `src/lib`: regras puras e testadas (dinheiro em centavos, fatura por ciclo, projeção, score, ritmo de meta).
- `src/components`: design system (`ui`), cartão 3D (`card3d`) e o Fox (`mascot`).
- Contratos e decisões: [docs/CONTRATOS.md](docs/CONTRATOS.md).

## Segurança e privacidade

- Este repositório é público. Todos os dados de exemplo são fictícios.
- Dos cartões, o app guarda só os **4 últimos dígitos**. Nunca guarda o número completo, o CVV ou a validade.
- Variáveis de ambiente futuras ficam só em `.env.example`, com valores vazios.

## Documentação

- [Planejamento](docs/PLANEJAMENTO.md)
- [Contratos e decisões](docs/CONTRATOS.md)
- [Banco de dados (Fase 2)](docs/fase-2/BANCO.md)
- [Checklist da Fase 1](docs/CHECKLIST.md)
- [Ferramentas do projeto](docs/FERRAMENTAS.md)

## Licença

[MIT](LICENSE)
