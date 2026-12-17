# Agente `auth` — Etapa 2: Autenticação

Branch `feat/fase-2-auth`. Telas de entrar/cadastro/senha, sessão do Supabase, rotas protegidas, sair e excluir conta.
**Tudo isso só existe no modo `api`** (`isApiMode`). No modo demonstração (`mock`) as rotas de auth redirecionam para
`/`, o guard deixa o app abrir e nenhuma chamada ao Supabase é feita (o app abre sem `.env.local`).

## O que foi feito e por quê

| Peça            | Onde                                                                              | Decisão                                                                                                                                                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regras puras    | `src/features/auth/auth-logic.ts`                                                 | Tudo que dá para testar sem navegador mora aqui: `safeRedirectPath`, `loginPathFor`, `decideGuard`, `shouldClearCache`, schemas Zod, `authErrorMessage`, confirmação do "EXCLUIR".                                                                               |
| Sessão          | `AuthProvider.tsx`, `auth-context.ts` (`useAuth`)                                 | `getSession` + `onAuthStateChange`. Dentro do callback só se muda estado (a doc do Supabase avisa que chamar a API ali pode travar). Guarda `recovery` (evento `PASSWORD_RECOVERY`) e `leftOnPurpose`. Ao sair ou trocar de usuário chama `queryClient.clear()`. |
| Guard           | `RequireAuth.tsx` (layout route)                                                  | Só chama `decideGuard` e traduz o resultado (esperar / redirecionar / `<Outlet/>`). Três tipos: `app`, `guest`, `recovery`.                                                                                                                                      |
| Rotas           | `src/app/routes.tsx`                                                              | No modo api: `/entrar`, `/cadastro`, `/esqueci-senha` (guest) e `/redefinir-senha` (recovery) fora do `RootLayout`; todo o app dentro de `RequireAuth kind="app"`. No mock: os 4 caminhos viram `<Navigate to="/">`.                                             |
| Telas           | `LoginPage`, `SignUpPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `AuthShell` | Fox + marca + `Card` do design system, só tokens. Formulários com React Hook Form + `zodResolver`, `FormField` (erro com `role="alert"`), `ErrorBox` para erro geral.                                                                                            |
| Conta           | `AccountSection.tsx` + 7 linhas em `SettingsPage.tsx`                             | E-mail logado, **Sair**, **Excluir minha conta** (diálogo, digitar `EXCLUIR`, `rpc('delete_account')`, toast no erro, depois `signOut`).                                                                                                                         |
| Sair na sidebar | `SidebarSignOut.tsx` + 5 linhas em `Sidebar.tsx`                                  | Botão no rodapé da sidebar (só modo api).                                                                                                                                                                                                                        |
| Provedor        | `src/app/providers.tsx`                                                           | `AuthProvider` só é montado quando `isApiMode`.                                                                                                                                                                                                                  |

### Detalhes que valem a aula

- **`?voltar=` sem open redirect.** `safeRedirectPath` só aceita string que começa com `/` e não com `//` nem `/\`
  (o navegador trata `\` como `/`), sem caracteres de controle. Qualquer outra coisa vira `/`.
- **Guard como função pura.** `decideGuard({ apiMode, status, kind, from, voltar, leftOnPurpose })` devolve
  `allow | wait | redirect`. Fica testável sem React; o componente é só cola.
- **Sair não guarda a tela.** Sessão expirada vai para `/entrar?voltar=/onde/estava`; quem clica em "Sair"
  (`leftOnPurpose`) vai para `/entrar` limpo.
- **`signOut({ scope: 'local' })`.** O padrão do Supabase (`global`) derrubaria a conta em _todos_ os aparelhos, e na
  exclusão de conta o usuário já não existe no servidor; `local` não chama a API.
- **Cadastro com e-mail já existente:** o Supabase responde como se tivesse criado (para não revelar quem tem conta);
  a tela mostra "Confira seu e-mail" do mesmo jeito. Só `user_already_exists` (quando o projeto devolve) tem mensagem própria.
- **Esqueci a senha:** a resposta é a mesma exista a conta ou não.
- **Senha:** mínimo 8 (cadastro e redefinição), máximo 72 (limite do bcrypt, senão seria cortada em silêncio). No login
  não se exige 8, para contas antigas.
- **Link mágico:** `signInWithOtp` com `emailRedirectTo = origem + voltar`. Usa o padrão `shouldCreateUser: true`, então
  um e-mail novo também cria conta por esse caminho (o trigger do banco monta perfil e catálogos igual ao cadastro).
- **Mensagens de erro** vêm do `error.code` do Supabase (estável), traduzidas em `authErrorMessage`; nunca aparece texto técnico.

## Arquivos

Novos: `src/features/auth/` (`auth-logic.ts` + `.test.ts`, `auth-context.ts`, `AuthProvider.tsx`, `RequireAuth.tsx`,
`AuthShell.tsx`, `LoginPage.tsx`, `SignUpPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`,
`AccountSection.tsx`, `SidebarSignOut.tsx`).
Alterados (mínimo): `src/app/routes.tsx`, `src/app/providers.tsx`, `src/app/layout/Sidebar.tsx`,
`src/features/settings/SettingsPage.tsx` (seção "Conta" logo abaixo do `PageHeader`, para não colidir com mudanças
nas seções de baixo).

## O que o orquestrador precisa configurar no painel do Supabase

Authentication → **URL Configuration**:

- **Site URL:** domínio de produção (ex.: `https://<dominio-de-producao>`). Em desenvolvimento, `http://localhost:5173`.
- **Redirect URLs** (o app usa `/`, `/redefinir-senha` e o `voltar` do link mágico, que pode ser qualquer rota interna,
  então use curinga):
  - `http://localhost:5173/**`
  - `https://<dominio-de-producao>/**`
  - Nada além disso (sem `*` solto, sem domínios de preview da Vercel, a menos que sejam necessários).

Authentication → **Sign In / Providers → Email:**

- **Enable Email provider:** ligado (senha e link mágico usam o mesmo provedor).
- **Confirm email:** ligado (cadastro mostra "Confira seu e-mail"; sem isso o `signUp` já devolve sessão).
- **Minimum password length:** 8. (Opcional: exigir letras e números.)
- **Secure password change / reauthentication:** opcional; a tela de redefinição usa só `updateUser({ password })`.
- Limites de e-mail/tentativas: deixar os padrões. O SMTP padrão do Supabase tem limite baixo de e-mails por hora; para
  uso real, configurar SMTP próprio.
- Google: **desligado** (fica para depois).

Authentication → **Email Templates** (opcional, pt-BR): _Confirm signup_, _Magic Link_ e _Reset Password_. Manter
`{{ .ConfirmationURL }}`. Sugestões de assunto: "Confirme seu e-mail no Focus na Grana", "Seu link de acesso ao Focus na
Grana", "Crie uma nova senha no Focus na Grana".

Banco (outro agente): a RPC `delete_account()` precisa existir, ser `SECURITY DEFINER`, apagar só `auth.uid()` e ter
`EXECUTE` apenas para `authenticated`. A tela chama `supabase.rpc('delete_account')` sem argumentos e trata erro com toast.

## Como testar

1. **Modo demonstração:** sem `.env.local`, `npm run dev`. O app abre; `/entrar`, `/cadastro`, `/esqueci-senha` e
   `/redefinir-senha` voltam para `/`; Configurações não mostra "Conta"; a sidebar não tem "Sair".
2. **Modo api** (com `.env.local` do projeto Supabase de desenvolvimento e a configuração acima):
   - Abrir `/configuracoes` sem sessão → vai para `/entrar?voltar=%2Fconfiguracoes`; entrar volta para `/configuracoes`.
   - `?voltar=//evil.com` ou `https://evil.com` → depois de entrar cai em `/`.
   - Logado, abrir `/entrar` → vai para `/`.
   - Cadastro com senha curta → mensagem de 8 caracteres; senhas diferentes → "As senhas não são iguais."; cadastro ok →
     "Confira seu e-mail"; o link do e-mail entra no app.
   - "Esqueci minha senha" → e-mail → link abre `/redefinir-senha` com o formulário; salvar leva para `/`.
     Abrir `/redefinir-senha` sem link → "Link inválido ou vencido".
   - Aba "Link por e-mail" no login → e-mail → link entra.
   - Configurações → Conta: mostra o e-mail; "Sair" vai para `/entrar`; "Excluir…" só habilita com `EXCLUIR`.
   - Trocar de conta (sair e entrar com outra): nada da conta anterior aparece (cache limpo).
3. `npm run typecheck && npm run lint && npm test && npm run build` (verdes). Testes novos: 15, em
   `src/features/auth/auth-logic.test.ts` (validador do `voltar`, guard, cache, schemas, erros).

Verificado no navegador (sem Supabase real, variáveis falsas): mock redireciona `/entrar` → `/`; api sem sessão leva
`/configuracoes` → `/entrar?voltar=%2Fconfiguracoes`, validação mostra as mensagens e os links preservam o `voltar`.
O fluxo completo com e-mail real depende da configuração do painel acima e ficou para o orquestrador.

## Pendências e observações

- **Não testado de ponta a ponta com um Supabase real** (e-mail de confirmação, link mágico, recuperação, `delete_account`).
- `@supabase/supabase-js` entra no bundle principal mesmo no mock (o `AuthProvider` é importado estaticamente em
  `providers.tsx`), mas nada é executado nele. Se o peso incomodar, trocar por `lazy` + `Suspense` no provedor.
- Dados do cache de outra conta ficam protegidos por `queryClient.clear()`; o **store local do mock** (`localStorage`)
  não é tocado (só existe no mock).
- Nome de exibição no cadastro não foi pedido; o perfil (nome) continua em Configurações → Perfil.
- Sem botão de mostrar/ocultar senha e sem Google (fora do escopo).
- Nenhuma dependência nova.
