# Ferramentas do projeto (plugins e skills do Claude Code)

Tudo instalado **só neste projeto** em 2026-12-10, com a fonte aprovada pelo dono do projeto antes de instalar.

- Plugins: ativação em `.claude/settings.json` (`enabledPlugins` + `extraKnownMarketplaces`), que vai para o repositório.
  Quem clonar o repo e abrir no Claude Code recebe o convite para instalar os mesmos plugins.
- Skill avulsa: copiada para `.claude/skills/` (também vai para o repositório).
- Observação: o Claude Code guarda o código baixado dos plugins no cache global `~/.claude/plugins/cache/`
  (comportamento da ferramenta, não configurável). A opção `ledger=false` do ponytail foi gravada pela CLI em
  `~/.claude/settings.json` (`pluginConfigs`), porque opções de plugin ficam no nível do usuário.

| Ferramenta                           | Fonte                                                                | Versão           | Tipo                                      |
| ------------------------------------ | -------------------------------------------------------------------- | ---------------- | ----------------------------------------- |
| Hallmark                             | https://github.com/Nutlope/hallmark (Nutlope, MIT)                   | 2.0.0            | plugin                                    |
| ponytail                             | https://github.com/DietrichGebert/ponytail (Dietrich Gebert, MIT)    | 5.3.3            | plugin                                    |
| Impeccable                           | https://github.com/pbakaus/impeccable (Paul Bakaus, Apache-2.0)      | 4.13.8           | plugin                                    |
| Matt Pocock Skills                   | https://github.com/mattpocock/skills (Matt Pocock, MIT)              | 1.3.2            | plugin                                    |
| Security Audit ("Secretaria Audity") | https://github.com/cloudflare/security-audit-skill (Cloudflare, MIT) | commit `b76cf16` | skill em `.claude/skills/security-audit/` |

## O que cada uma adicionou

### Hallmark

- **Skill:** `hallmark` (design de UI que evita a "cara de IA"); modo `hallmark audit <alvo>` pontua código existente
  contra anti-padrões e devolve uma lista de correções sem editar nada.
- **Hooks:** nenhum ativo. Existe um hook de lint opcional (`scripts/install-hook.mjs`) que **não** foi instalado.
- **Rede:** `scripts/imagegen.mjs` chama a API da Together AI só se `TOGETHER_API_KEY` existir. Não vamos definir essa
  chave: imagens do projeto são do Codex.

### ponytail

- **Skill:** `ponytail` (menor solução que funciona: YAGNI, nativo primeiro, sem abstração não pedida).
- **Comandos:** `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain`, `/ponytail-help`.
- **Hooks (rodam `node`):** `SessionStart`, `SubagentStart` e `UserPromptSubmit` (ativam o modo e o injetam em subagentes).
- **Módulo "band":** painel de tarefas; o registro em CSV (`~/.config/ponytail/band/`) foi **desligado** (`ledger=false`).
  Webhook vazio: nada sai da máquina.

### Impeccable

- **Skill:** `impeccable` com 24 comandos (`/impeccable audit`, `critique`, `polish`, `typography`, `color`, `motion`…).
- **Agentes:** `impeccable-asset-producer`, `impeccable-documenter`, `impeccable-finish-reviewer`,
  `impeccable-manual-edit-applier`, `impeccable-motion-reviewer`.
- **Hooks:** `SessionStart`, `PostToolUse` (a cada `Edit`/`Write`) e `Stop`: rodam o detector de anti-padrões de design
  (binário próprio, verificado por checksum, com cache em `~/.impeccable/`).

### Matt Pocock Skills

- **27 skills, sem hooks:** `tdd`, `code-review`, `domain-modeling`, `codebase-design`, `to-spec`, `to-tickets`,
  `implement`, `implement-spec`, `diagnosing-bugs`, `triage`, `improve-codebase-architecture`, `prototype`, `research`,
  `pr`, `retro`, `wizard`, `wayfinder`, `ask-matt`, `grill-with-docs`, `setup-matt-pocock-skills`, `grill-me`,
  `grilling`, `handoff`, `teach`, `to-questionnaire`, `wait-what`, `writing-for-agents`.

### Security Audit (Cloudflare)

- **Skill:** `security-audit` — revisão de segurança com achados verificados; modos: pergunta pontual, revisão de diff
  (`diff-review/`), auditoria completa em fases (`unit-review/`), checagem de dependências (`deps/`, consulta OSV pela rede).
- **Hooks:** nenhum. Scripts `.cjs` rodam com Node só quando a skill é usada.
- A auditoria completa dispara muitos subagentes: aqui ela roda **respeitando a regra de vagas** (no máximo 2 Claude + 1 Codex).

## Como vamos usar no Focus na Grana

| Etapa              | Ferramenta                                               | Uso                                                                                                                   |
| ------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1. Fundação        | Impeccable                                               | Base do design system e tokens; `/impeccable critique` no layout e nos 3 temas                                        |
| 1. Fundação        | Matt Pocock `domain-modeling` / `to-spec`                | Fechar as regras de negócio (fatura, fechamento, parcelas, saldo, ritmo de meta) antes dos tipos                      |
| 1–5                | Matt Pocock `tdd`                                        | Cálculos de `src/lib` (fatura, projeção, score, "guarde R$ Y por mês") escritos com teste primeiro                    |
| 2–5                | Hallmark `hallmark audit`                                | Segunda opinião anti-"cara de IA" nas telas de destaque (Dashboard, cartões, metas)                                   |
| Fim de cada etapa  | Impeccable `/impeccable audit`                           | Revisão visual, contraste e acessibilidade nos temas Escuro e Claro                                                   |
| Fim de cada etapa  | ponytail `/ponytail-review`                              | Cortar código e abstrações desnecessárias em `services/` e `lib/` (não se aplica ao motion exigido pelo planejamento) |
| Antes de cada push | Security Audit (diff-review)                             | Checagem de segredos, dados reais e URLs no que vai subir para o repo público                                         |
| 6. Polimento       | Impeccable `impeccable-motion-reviewer` + Security Audit | Passada final de motion e auditoria de segurança da fase                                                              |

Os relatórios de cada etapa citam qual ferramenta foi usada.
