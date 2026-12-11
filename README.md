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

> Os scripts entram na Etapa 0 do setup do front-end.

```bash
npm install
npm run dev
```

## Segurança e privacidade

- Este repositório é público. Todos os dados de exemplo são fictícios.
- Dos cartões, o app guarda só os **4 últimos dígitos**. Nunca guarda o número completo, o CVV ou a validade.
- Variáveis de ambiente futuras ficam só em `.env.example`, com valores vazios.

## Documentação

- [Planejamento](docs/PLANEJAMENTO.md)
- [Checklist da Fase 1](docs/CHECKLIST.md)
- [Ferramentas do projeto](docs/FERRAMENTAS.md)

## Licença

[MIT](LICENSE)
