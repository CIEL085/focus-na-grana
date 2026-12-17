import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Card,
  cn,
  PageHeader,
  SegmentedControl,
  Switch,
  useTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '@/components/ui';
import { AccountSection } from '@/features/auth/AccountSection';
import { AutomationsSection } from '@/features/automations/AutomationsSection';
import { isApiMode } from '@/services/config';
import { useMascot } from '@/stores/mascot';
import {
  useReducedMotionEffective,
  useUiPreferences,
  type ReducedMotionPreference,
  type TipsFrequency,
} from '@/stores/ui-preferences';

import { DataSection } from './DataSection';
import { ProfileSection } from './ProfileSection';

/** /configuracoes (§4.10): perfil, aparência, Fox e dados. */
export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Configurações" description="Seu perfil, a cara do app, o Fox, os alertas e os seus dados." />
      {isApiMode ? (
        <Section id="conta" title="Conta" description="Com qual e-mail você entrou, sair e excluir a conta.">
          <AccountSection />
        </Section>
      ) : null}
      <Section id="perfil" title="Perfil" description="Como o app te chama e como conta o seu mês.">
        <ProfileSection />
      </Section>
      <Section id="aparencia" title="Aparência" description="Tema e animações. Vale na hora, neste navegador.">
        <AppearanceSection />
      </Section>
      <Section id="fox" title="Fox, o mascote" description="Ele dá dicas e comemora com você, sem julgamento.">
        <FoxSection />
      </Section>
      <Section
        id="automacoes"
        title="Alertas e automações"
        description="Avisos de vencimento, dicas do Fox por IA e rentabilidade. Rodam no servidor, e o app funciona sem elas."
      >
        <AutomationsSection />
      </Section>
      <Section
        id="dados"
        title="Dados"
        description={
          isApiMode ? 'Seus dados ficam guardados na sua conta.' : 'Seus dados ficam guardados neste navegador.'
        }
      >
        <DataSection />
      </Section>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <Card className="grid gap-5 p-5 md:p-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
        <header>
          <h2 id={id} className="font-display text-lg font-semibold">
            {title}
          </h2>
          <p className="text-muted mt-1 text-sm">{description}</p>
        </header>
        <div className="min-w-0">{children}</div>
      </Card>
    </section>
  );
}

// -------------------------------------------------------------- aparência

const THEME_OPTIONS: readonly { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'dark', label: 'Escuro', hint: 'Preto com laranja' },
  { value: 'light', label: 'Claro', hint: 'Off-white quente' },
  { value: 'system', label: 'Sistema', hint: 'Segue o aparelho' },
];

const MOTION_OPTIONS = [
  { value: 'system', label: 'Sistema' },
  { value: 'reduce', label: 'Reduzida' },
] as const satisfies readonly { value: ReducedMotionPreference; label: string }[];

/** Mini-app desenhado com os tokens do tema pedido (o `data-theme` aninhado troca as variáveis). */
function ThemeMiniature({ theme, className }: { theme: ResolvedTheme; className?: string }) {
  return (
    <div data-theme={theme} className={cn('bg-canvas flex h-full gap-1.5 p-2', className)}>
      <div className="bg-surface border-border flex w-5 flex-col items-center gap-1 rounded-md border py-1.5">
        <span className="bg-brand-500 size-2 rounded-full" />
        <span className="bg-muted/40 h-0.5 w-2.5 rounded-full" />
        <span className="bg-muted/40 h-0.5 w-2.5 rounded-full" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="bg-primary/80 h-1 w-1/2 rounded-full" />
        <div className="bg-surface border-border shadow-card flex flex-1 flex-col justify-between rounded-md border p-1.5">
          <span className="bg-muted/50 h-0.5 w-2/3 rounded-full" />
          <span className="bg-brand-500 h-1.5 w-1/3 rounded-full" />
        </div>
      </div>
    </div>
  );
}

function AppearanceSection() {
  const { preference, setPreference } = useTheme();
  const motionPreference = useUiPreferences((s) => s.reducedMotion);
  const setReducedMotion = useUiPreferences((s) => s.setReducedMotion);
  const reduced = useReducedMotionEffective();
  const systemReduces = motionPreference === 'system' && reduced;

  return (
    <div className="grid gap-6">
      <fieldset>
        <legend className="mb-3 text-sm font-medium">Tema</legend>
        <div className="grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
          {THEME_OPTIONS.map((option) => (
            <label key={option.value} className="group cursor-pointer">
              <input
                type="radio"
                name="tema"
                value={option.value}
                checked={preference === option.value}
                onChange={() => {
                  setPreference(option.value);
                }}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'rounded-input border-border relative block aspect-[4/3] overflow-hidden border-2',
                  'transition-[border-color,box-shadow] duration-150 group-hover:border-brand-500/50',
                  'peer-checked:border-brand-500 peer-checked:shadow-glow',
                  'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
                )}
              >
                {option.value === 'system' ? (
                  <span className="absolute inset-0 grid grid-cols-2">
                    <ThemeMiniature theme="dark" className="pr-0.5" />
                    <ThemeMiniature theme="light" className="pl-0.5" />
                  </span>
                ) : (
                  <ThemeMiniature theme={option.value} className="absolute inset-0" />
                )}
              </span>
              <span className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                {preference === option.value ? <Check aria-hidden className="text-brand-text size-4" /> : null}
                {option.label}
              </span>
              <span className="text-muted hidden text-xs sm:block">{option.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" aria-hidden>
          Animações
        </span>
        <SegmentedControl
          label="Animações"
          options={MOTION_OPTIONS}
          value={motionPreference}
          onValueChange={setReducedMotion}
          className="self-start"
        />
        <p className="text-muted text-xs leading-relaxed">
          {motionPreference === 'reduce'
            ? 'Reduzida: sem deslocamentos nem efeitos de escala, só transições curtas.'
            : systemReduces
              ? 'Seu aparelho pede menos movimento, então as animações já estão reduzidas.'
              : 'Sistema: animações completas, a menos que o aparelho peça menos movimento.'}
        </p>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- Fox

const TIPS_OPTIONS: readonly { value: TipsFrequency; label: string }[] = [
  { value: 'low', label: 'Poucas' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Muitas' },
];

function FoxSection() {
  const enabled = useUiPreferences((s) => s.mascotEnabled);
  const setEnabled = useUiPreferences((s) => s.setMascotEnabled);
  const tipsFrequency = useUiPreferences((s) => s.tipsFrequency);
  const setTipsFrequency = useUiPreferences((s) => s.setTipsFrequency);
  const { reactTo } = useMascot();

  return (
    <div className="grid gap-5">
      <label className="flex items-center gap-4">
        <img
          src={enabled ? FOX_POSES.happy : FOX_POSES.sleeping}
          alt=""
          width={56}
          height={56}
          className="size-14 shrink-0 object-contain"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Mostrar o Fox</span>
          <span className="text-muted block text-xs">
            {enabled
              ? 'Ele fica no canto da tela com dicas e reações.'
              : 'Ele está tirando uma soneca. Pode chamar quando quiser.'}
          </span>
        </span>
        <Switch
          checked={enabled}
          onCheckedChange={(next) => {
            setEnabled(next);
            if (next) reactTo('wave', 'Voltei! Bom te ver por aqui.');
          }}
        />
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" aria-hidden>
          Frequência das dicas
        </span>
        <SegmentedControl
          label="Frequência das dicas"
          options={TIPS_OPTIONS.map((o) => ({ ...o, disabled: !enabled }))}
          value={tipsFrequency}
          onValueChange={setTipsFrequency}
          className="self-start"
        />
        <p className="text-muted text-xs">
          {enabled ? 'Quantas vezes o Fox puxa assunto sozinho.' : 'Ligue o Fox para escolher a frequência das dicas.'}
        </p>
      </div>
    </div>
  );
}
