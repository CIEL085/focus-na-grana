import {
  Bell,
  CalendarDays,
  Copy,
  Download,
  Inbox,
  Monitor,
  Moon,
  Ellipsis,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sun,
  Trash,
  Utensils,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';

import foxIdle from '@/assets/mascot/fox-idle.png';
import {
  Badge,
  BottomSheet,
  BottomSheetContent,
  BrandMark,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Chip,
  CountUp,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerContent,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  EmptyState,
  FormField,
  IconButton,
  Input,
  Kbd,
  Label,
  PageHeader,
  ProgressBar,
  ProgressRing,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  SpiralLoader,
  Stagger,
  StaggerItem,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  Tooltip,
  useTheme,
  type ThemePreference,
} from '@/components/ui';
import { useUiPreferences, type ReducedMotionPreference } from '@/stores/ui-preferences';

/* Formatadores só desta vitrine (números neutros, sem moeda: dinheiro é formatado por src/lib). */
const formatInteger = (v: number) => v.toLocaleString('pt-BR');
const formatPercent = (v: number) => `${v}%`;

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {description ? <p className="text-muted mt-1 max-w-[65ch] text-sm">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <span className="text-muted w-28 shrink-0 text-xs font-medium">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

const swatches = [
  ['bg-base', 'Base'],
  ['bg-surface', 'Surface'],
  ['bg-elevated', 'Elevated'],
  ['bg-brand-200', 'Brand 200'],
  ['bg-brand-400', 'Brand 400'],
  ['bg-brand-500', 'Brand 500'],
  ['bg-brand-600', 'Brand 600'],
  ['bg-success', 'Success'],
  ['bg-warning', 'Warning'],
  ['bg-danger', 'Danger'],
  ['bg-info', 'Info'],
] as const;

const themeOptions = [
  { value: 'dark', label: 'Escuro', icon: <Moon aria-hidden /> },
  { value: 'light', label: 'Claro', icon: <Sun aria-hidden /> },
  { value: 'system', label: 'Sistema', icon: <Monitor aria-hidden /> },
] as const;

const motionOptions = [
  { value: 'system', label: 'Sistema' },
  { value: 'normal', label: 'Normal' },
  { value: 'reduce', label: 'Reduzida' },
] as const;

interface DemoForm {
  description: string;
  amount: string;
  category: string;
  note: string;
}

function DemoRhfForm() {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<DemoForm>({ defaultValues: { description: '', amount: '', category: '', note: '' } });

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        void handleSubmit(async () => {
          await new Promise((resolve) => setTimeout(resolve, 900));
          toast({ title: 'Formulário válido', description: 'O React Hook Form recebeu tudo certo.', tone: 'success' });
        })(event);
      }}
    >
      <FormField label="Descrição" required error={errors.description?.message}>
        <Input
          placeholder="Ex.: Mercado do mês"
          {...register('description', { required: 'Conte o que foi esse gasto.' })}
        />
      </FormField>
      <FormField label="Valor" description="Em reais, só números." required error={errors.amount?.message}>
        <Input
          inputMode="decimal"
          leading="R$"
          placeholder="0,00"
          className="tabular"
          {...register('amount', {
            required: 'Informe o valor.',
            pattern: { value: /^\d+(,\d{1,2})?$/, message: 'Use só números, com vírgula para centavos.' },
          })}
        />
      </FormField>
      <FormField label="Categoria" required error={errors.category?.message}>
        <Controller
          control={control}
          name="category"
          rules={{ required: 'Escolha uma categoria.' }}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                <SelectValue placeholder="Escolha uma categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="alimentacao">Alimentação</SelectItem>
                <SelectItem value="moradia">Moradia</SelectItem>
                <SelectItem value="transporte">Transporte</SelectItem>
                <SelectItem value="lazer">Lazer</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      <FormField label="Observação" description="Opcional.">
        <Textarea placeholder="Algo para lembrar depois" rows={1} {...register('note')} />
      </FormField>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={isSubmitting}>
          {isSubmitting ? 'Validando…' : 'Validar formulário'}
        </Button>
      </div>
    </form>
  );
}

/** Vitrine do design system (só em desenvolvimento, rota /dev/ui). Confira tudo nos dois temas. */
export function UiShowcasePage() {
  const { preference, setPreference } = useTheme();
  const reducedMotion = useUiPreferences((s) => s.reducedMotion);
  const setReducedMotion = useUiPreferences((s) => s.setReducedMotion);
  const mascotEnabled = useUiPreferences((s) => s.mascotEnabled);
  const setMascotEnabled = useUiPreferences((s) => s.setMascotEnabled);

  const [chips, setChips] = useState(['ifood', 'mercado', 'restaurante']);
  const [selected, setSelected] = useState<string[]>(['Alimentação']);
  const [count, setCount] = useState(12840);
  const [progress, setProgress] = useState(64);
  const [period, setPeriod] = useState<'6' | '12' | '24'>('12');
  const [staggerKey, setStaggerKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(true);
  const [showColumns, setShowColumns] = useState(true);

  return (
    <div className="flex flex-col gap-12">
      <PageHeader
        title="Design system"
        description="Todos os componentes de src/components/ui com seus estados. Troque o tema e a intensidade das animações aqui para conferir."
        actions={
          <>
            <SegmentedControl<ThemePreference>
              label="Tema"
              size="sm"
              options={themeOptions}
              value={preference}
              onValueChange={setPreference}
            />
            <SegmentedControl<ReducedMotionPreference>
              label="Animações"
              size="sm"
              options={motionOptions}
              value={reducedMotion}
              onValueChange={setReducedMotion}
            />
          </>
        }
      />

      <Section title="Tokens" description="Cores do tema ativo. Nenhum componente usa cor fixa.">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-11">
          {swatches.map(([cls, name]) => (
            <div key={cls} className="flex flex-col gap-1.5">
              <div className={`${cls} border-border h-12 rounded-input border`} />
              <span className="text-muted text-xs">{name}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-baseline gap-6">
          <span className="font-display text-4xl font-semibold tracking-[-0.02em]">Outfit</span>
          <span className="text-base">Inter para texto e interface</span>
          <span className="font-display tabular text-2xl font-semibold">1.234.567,89</span>
          <span className="text-brand-text text-sm font-medium">Texto laranja pequeno (brand-text)</span>
        </div>
      </Section>

      <Section
        title="Botões"
        description="Hover: escala 1.03 + glow. Clique: 0.97. Sem escala com animações reduzidas."
      >
        <Card>
          <CardContent className="flex flex-col gap-4">
            <Row label="Variantes">
              <Button>Primário</Button>
              <Button variant="secondary">Secundário</Button>
              <Button variant="outline">Contorno</Button>
              <Button variant="ghost">Fantasma</Button>
              <Button variant="danger" icon={<Trash aria-hidden />}>
                Excluir
              </Button>
            </Row>
            <Row label="Tamanhos">
              <Button size="sm">Pequeno</Button>
              <Button size="md">Médio</Button>
              <Button size="lg">Grande</Button>
            </Row>
            <Row label="Com ícone">
              <Button icon={<Plus aria-hidden />}>Novo gasto</Button>
              <Button variant="secondary" icon={<Download aria-hidden />}>
                Exportar
              </Button>
            </Row>
            <Row label="Carregando">
              <Button loading>Salvando…</Button>
              <Button variant="secondary" loading>
                Carregando
              </Button>
              <Button
                variant="outline"
                loading={loading}
                icon={<RefreshCw aria-hidden />}
                onClick={() => {
                  setLoading(true);
                  setTimeout(() => {
                    setLoading(false);
                  }, 1500);
                }}
              >
                Clique para carregar
              </Button>
            </Row>
            <Row label="Desabilitado">
              <Button disabled>Primário</Button>
              <Button variant="secondary" disabled>
                Secundário
              </Button>
              <Button variant="danger" disabled>
                Excluir
              </Button>
            </Row>
            <Row label="asChild (link)">
              <Button asChild variant="outline">
                <Link to="/">Ir para o Dashboard</Link>
              </Button>
            </Row>
            <Row label="IconButton">
              <IconButton label="Editar">
                <Pencil aria-hidden />
              </IconButton>
              <IconButton label="Notificações" variant="secondary">
                <Bell aria-hidden />
              </IconButton>
              <IconButton label="Adicionar" variant="primary" size="lg">
                <Plus aria-hidden />
              </IconButton>
              <IconButton label="Buscar" variant="outline" size="sm">
                <Search aria-hidden />
              </IconButton>
              <IconButton label="Carregando" loading variant="secondary">
                <Bell aria-hidden />
              </IconButton>
              <IconButton label="Desabilitado" disabled>
                <Trash aria-hidden />
              </IconButton>
            </Row>
          </CardContent>
        </Card>
      </Section>

      <Section
        title="Formulários"
        description="FormField liga label, descrição e erro ao controle por aria. Pronto para React Hook Form."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Estados dos campos</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <FormField label="Padrão" description="Texto de apoio do campo.">
                <Input placeholder="Digite algo" />
              </FormField>
              <FormField label="Com ícone">
                <Input leading={<Search aria-hidden />} placeholder="Buscar lançamentos" />
              </FormField>
              <FormField label="Com erro" error="Esse valor não pode ser negativo.">
                <Input defaultValue="-50" className="tabular" />
              </FormField>
              <FormField label="Desabilitado" disabled>
                <Input defaultValue="Não editável" />
              </FormField>
              <FormField label="Select">
                <Select defaultValue="12">
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="6">6 meses</SelectItem>
                    <SelectItem value="12">12 meses</SelectItem>
                    <SelectItem value="24">24 meses</SelectItem>
                    <SelectItem value="36" disabled>
                      36 meses (indisponível)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Textarea com erro" error="Escreva pelo menos 10 caracteres.">
                <Textarea defaultValue="Curto" />
              </FormField>
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <Checkbox
                    id="cb-1"
                    checked={checked}
                    onCheckedChange={(v) => {
                      setChecked(v === true);
                    }}
                  />
                  <Label htmlFor="cb-1">Entra no total da carteira</Label>
                </div>
                <div className="flex items-center gap-2.5">
                  <Checkbox id="cb-2" checked="indeterminate" />
                  <Label htmlFor="cb-2">Seleção parcial</Label>
                </div>
                <div className="flex items-center gap-2.5">
                  <Checkbox id="cb-3" disabled />
                  <Label htmlFor="cb-3">Desabilitado</Label>
                </div>
                <div className="flex items-center gap-2.5">
                  <Switch id="sw-1" checked={mascotEnabled} onCheckedChange={setMascotEnabled} />
                  <Label htmlFor="sw-1">Mostrar o Fox</Label>
                </div>
                <div className="flex items-center gap-2.5">
                  <Switch id="sw-2" disabled />
                  <Label htmlFor="sw-2">Switch desabilitado</Label>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>React Hook Form</CardTitle>
              <CardDescription>Envie vazio para ver os erros; preencha para ver o loading e o toast.</CardDescription>
            </CardHeader>
            <CardContent>
              <DemoRhfForm />
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Chips, badges e atalhos">
        <Card>
          <CardContent className="flex flex-col gap-4">
            <Row label="Selecionáveis">
              {['Alimentação', 'Transporte', 'Lazer', 'Saúde'].map((name) => (
                <Chip
                  key={name}
                  selected={selected.includes(name)}
                  onSelectedChange={(on) => {
                    setSelected((prev) => (on ? [...prev, name] : prev.filter((n) => n !== name)));
                  }}
                >
                  {name}
                </Chip>
              ))}
              <Chip selected={false} onSelectedChange={() => undefined} disabled>
                Desabilitado
              </Chip>
            </Row>
            <Row label="Removíveis">
              {chips.map((tag) => (
                <Chip
                  key={tag}
                  icon={<Utensils aria-hidden />}
                  onRemove={() => {
                    setChips((prev) => prev.filter((t) => t !== tag));
                  }}
                >
                  {tag}
                </Chip>
              ))}
              {chips.length === 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setChips(['ifood', 'mercado', 'restaurante']);
                  }}
                >
                  Restaurar tags
                </Button>
              ) : null}
            </Row>
            <Row label="Os dois + cor">
              <Chip
                size="sm"
                dotColor="var(--info)"
                selected
                onSelectedChange={() => undefined}
                onRemove={() => undefined}
                removeLabel="Remover filtro Cartão"
              >
                Cartão
              </Chip>
              <Chip size="sm" icon={<ShoppingCart aria-hidden />}>
                Só leitura
              </Chip>
            </Row>
            <Row label="Badges">
              <Badge>Neutro</Badge>
              <Badge tone="brand">Novo</Badge>
              <Badge tone="success">Pago</Badge>
              <Badge tone="warning">Vence hoje</Badge>
              <Badge tone="danger">Atrasado</Badge>
              <Badge tone="info">Investimento</Badge>
            </Row>
            <Row label="Kbd">
              <span className="flex items-center gap-1">
                <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd>
              </span>
              <span className="text-muted text-sm">busca ·</span>
              <Kbd>N</Kbd>
              <span className="text-muted text-sm">lançamento rápido</span>
            </Row>
          </CardContent>
        </Card>
      </Section>

      <Section title="Cards">
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Card padrão</CardTitle>
              <CardDescription>Cabeçalho, conteúdo e rodapé.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="font-display tabular text-3xl font-semibold">
                <CountUp value={count} format={formatInteger} />
              </p>
            </CardContent>
            <CardFooter>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCount(Math.round(Math.random() * 50000));
                }}
              >
                Sortear número
              </Button>
            </CardFooter>
          </Card>
          <Card interactive tabIndex={0}>
            <CardHeader>
              <CardTitle>Card interativo</CardTitle>
              <CardDescription>Realça a borda no hover e no foco.</CardDescription>
            </CardHeader>
            <CardContent className="text-muted text-sm">Use quando o card inteiro leva a outra tela.</CardContent>
          </Card>
          <Card aria-busy>
            <CardHeader>
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Skeleton className="h-8 w-1/2" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section
        title="Sobreposições"
        description="Modais e drawers entram com spring e backdrop blur. Esc fecha e o foco volta ao gatilho."
      >
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">Abrir modal</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Excluir a categoria Lazer?</DialogTitle>
                  <DialogDescription>
                    Os lançamentos continuam salvos e passam para “Sem categoria”. Você pode desfazer depois.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="ghost">Cancelar</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button
                      variant="danger"
                      onClick={() => {
                        toast({
                          title: 'Categoria excluída',
                          tone: 'default',
                          action: { label: 'Desfazer', altText: 'Desfazer exclusão', onClick: () => undefined },
                        });
                      }}
                    >
                      Excluir categoria
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Drawer>
              <DialogTrigger asChild>
                <Button variant="secondary">Abrir drawer</Button>
              </DialogTrigger>
              <DrawerContent>
                <DialogHeader>
                  <DialogTitle>Filtros</DialogTitle>
                  <DialogDescription>Combine filtros para encontrar lançamentos.</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-4">
                  <FormField label="Texto">
                    <Input leading={<Search aria-hidden />} placeholder="Buscar" />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Chip selected onSelectedChange={() => undefined}>
                      Este mês
                    </Chip>
                    <Chip selected={false} onSelectedChange={() => undefined}>
                      Mês passado
                    </Chip>
                  </div>
                </div>
                <div className="mt-auto flex gap-2 pt-6">
                  <DialogClose asChild>
                    <Button block>Aplicar filtros</Button>
                  </DialogClose>
                </div>
              </DrawerContent>
            </Drawer>

            <BottomSheet>
              <DialogTrigger asChild>
                <Button variant="secondary">Abrir bottom sheet</Button>
              </DialogTrigger>
              <BottomSheetContent>
                <DialogHeader>
                  <DialogTitle>Dica do Fox</DialogTitle>
                  <DialogDescription>Arraste a alça para baixo para fechar.</DialogDescription>
                </DialogHeader>
                <p className="text-sm leading-relaxed">
                  Separar um valor fixo logo que o salário cai deixa a reserva de emergência crescendo sem esforço.
                </p>
                <DialogClose asChild>
                  <Button className="mt-6" block>
                    Boa ideia
                  </Button>
                </DialogClose>
              </BottomSheetContent>
            </BottomSheet>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" icon={<Ellipsis aria-hidden />}>
                  Menu
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Lançamento</DropdownMenuLabel>
                <DropdownMenuItem>
                  <Pencil aria-hidden /> Editar
                  <DropdownMenuShortcut>E</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <Copy aria-hidden /> Duplicar
                </DropdownMenuItem>
                <DropdownMenuItem disabled>
                  <CalendarDays aria-hidden /> Mover de mês
                </DropdownMenuItem>
                <DropdownMenuCheckboxItem checked={showColumns} onCheckedChange={setShowColumns}>
                  Mostrar colunas extras
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive>
                  <Trash aria-hidden /> Excluir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip content="Tooltip com atraso de 300ms">
              <Button variant="ghost">Passe o mouse</Button>
            </Tooltip>
          </CardContent>
          <CardFooter className="flex-wrap">
            <span className="text-muted mr-2 text-xs font-medium">Toasts:</span>
            <Button size="sm" variant="ghost" onClick={() => toast({ title: 'Configurações salvas' })}>
              Padrão
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => toast({ title: 'Conta paga', description: 'Aluguel marcado como pago.', tone: 'success' })}
            >
              Sucesso
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                toast({ title: 'Fatura vence amanhã', description: 'Cartão Roxinho, final 4821.', tone: 'warning' })
              }
            >
              Aviso
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                toast({ title: 'Não deu para salvar', description: 'Tente de novo em instantes.', tone: 'danger' })
              }
            >
              Erro
            </Button>
            <Button size="sm" variant="ghost" onClick={() => toast({ title: 'Projeção atualizada', tone: 'info' })}>
              Info
            </Button>
          </CardFooter>
        </Card>
      </Section>

      <Section title="Navegação">
        <Card>
          <CardContent className="flex flex-col gap-6">
            <Tabs defaultValue="lista">
              <TabsList>
                <TabsTrigger value="lista">Lista</TabsTrigger>
                <TabsTrigger value="calendario">
                  <CalendarDays aria-hidden /> Calendário
                </TabsTrigger>
                <TabsTrigger value="resumo">Resumo</TabsTrigger>
                <TabsTrigger value="off" disabled>
                  Desabilitada
                </TabsTrigger>
              </TabsList>
              <TabsContent value="lista" className="text-muted text-sm">
                Conteúdo da aba Lista. Use as setas para trocar de aba.
              </TabsContent>
              <TabsContent value="calendario" className="text-muted text-sm">
                Conteúdo da aba Calendário.
              </TabsContent>
              <TabsContent value="resumo" className="text-muted text-sm">
                Conteúdo da aba Resumo.
              </TabsContent>
            </Tabs>
            <Row label="Segmented">
              <SegmentedControl<'6' | '12' | '24'>
                label="Horizonte da projeção"
                options={[
                  { value: '6', label: '6 meses' },
                  { value: '12', label: '12 meses' },
                  { value: '24', label: '24 meses' },
                ]}
                value={period}
                onValueChange={setPeriod}
              />
            </Row>
          </CardContent>
        </Card>
      </Section>

      <Section
        title="Progresso e carregamento"
        description="Skeleton com shimmer, espiral de 4 pás, barra e anel animados."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent className="flex flex-col gap-5">
              <div className="flex items-end gap-6">
                <SpiralLoader size="xs" />
                <SpiralLoader size="sm" />
                <SpiralLoader size="md" />
                <SpiralLoader size="lg" />
                <SpiralLoader size="xl" />
                <SpiralLoader size="lg" tone="muted" />
              </div>
              <div className="flex flex-col gap-3">
                <ProgressBar label="Meta" value={progress} />
                <ProgressBar label="Uso do cartão" value={progress} tone="warning" size="sm" />
                <ProgressBar label="Saúde" value={progress} tone="success" size="sm" />
                <ProgressBar label="Estouro" value={140} tone="danger" size="sm" valueText="140% do orçamento" />
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="self-start"
                onClick={() => {
                  setProgress(Math.round(Math.random() * 100));
                }}
              >
                Sortear progresso
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-6">
              <ProgressRing label="Progresso da meta" value={progress}>
                <span className="font-display text-lg font-semibold">
                  <CountUp value={progress} format={formatPercent} duration={0.9} />
                </span>
              </ProgressRing>
              <ProgressRing label="Score" value={82} size={72} thickness={6} tone="success">
                <span className="tabular text-sm font-semibold">82</span>
              </ProgressRing>
              <ProgressRing label="Reserva" value={30} size={56} thickness={5} tone="info" />
              <div className="flex w-full flex-col gap-2">
                <Skeleton className="h-10 w-full" />
                <div className="flex gap-2">
                  <Skeleton className="size-10 rounded-full" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-3 w-3/5" />
                    <Skeleton className="h-3 w-2/5" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Listas em cascata" description="Stagger de 40ms. Com animações reduzidas fica só o fade.">
        <div className="flex flex-col gap-3">
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            icon={<RefreshCw aria-hidden />}
            onClick={() => {
              setStaggerKey((k) => k + 1);
            }}
          >
            Repetir entrada
          </Button>
          <Stagger key={staggerKey} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {['Moradia', 'Alimentação', 'Transporte', 'Lazer', 'Saúde', 'Educação', 'Assinaturas', 'Outros'].map(
              (name) => (
                <StaggerItem key={name}>
                  <Card className="p-4 text-sm font-medium">{name}</Card>
                </StaggerItem>
              ),
            )}
          </Stagger>
        </div>
      </Section>

      <Section title="Estado vazio, cabeçalho e marca">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <EmptyState
              illustration={<img src={foxIdle} alt="" width={120} height={120} className="size-30 object-contain" />}
              title="Nenhum cartão por aqui ainda"
              description="Cadastre seu primeiro cartão para ver a fatura, o limite e as parcelas futuras."
              action={<Button icon={<Plus aria-hidden />}>Cadastrar cartão</Button>}
            />
          </Card>
          <Card>
            <EmptyState
              illustration={<Inbox aria-hidden className="text-muted size-10" />}
              title="Nada encontrado"
              description="Nenhum lançamento combina com esses filtros."
              action={<Button variant="outline">Limpar filtros</Button>}
            />
          </Card>
          <Card className="lg:col-span-2">
            <CardContent className="flex flex-col gap-6">
              <PageHeader
                title="Cartões"
                description="Exemplo de PageHeader com ações à direita (no celular elas quebram para baixo)."
                actions={
                  <>
                    <Button variant="secondary">Exportar</Button>
                    <Button icon={<Plus aria-hidden />}>Novo cartão</Button>
                  </>
                }
              />
              <div className="flex items-center gap-4">
                <BrandMark className="text-brand-500 size-12" title="Focus na Grana" />
                <BrandMark className="text-primary size-8" />
                <BrandMark className="text-muted size-6" />
                <span className="text-muted text-xs">BrandMark provisório (até chegar a logo oficial)</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>
    </div>
  );
}
