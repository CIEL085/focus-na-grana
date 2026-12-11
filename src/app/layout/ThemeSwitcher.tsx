import { Monitor, Moon, Sun } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  IconButton,
  isThemePreference,
  SegmentedControl,
  useTheme,
  type ThemePreference,
} from '@/components/ui';

const options = [
  { value: 'dark', label: 'Escuro', icon: <Moon aria-hidden />, iconOnly: true },
  { value: 'light', label: 'Claro', icon: <Sun aria-hidden />, iconOnly: true },
  { value: 'system', label: 'Sistema', icon: <Monitor aria-hidden />, iconOnly: true },
] as const;

/** Alternador rápido de tema (Escuro / Claro / Sistema). */
export function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();
  return (
    <SegmentedControl<ThemePreference>
      label="Tema"
      size="sm"
      options={options}
      value={preference}
      onValueChange={setPreference}
    />
  );
}

/** Versão compacta para o celular: um botão que abre o menu de tema. */
export function ThemeMenu() {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const Icon = preference === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="Tema" size="md">
          <Icon aria-hidden />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => {
            if (isThemePreference(value)) setPreference(value);
          }}
        >
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
