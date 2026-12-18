/**
 * Design system do Focus na Grana. Toda tela é montada com estes componentes.
 * Vitrine com todos os estados: rota /dev/ui (só em desenvolvimento).
 */
export { cn } from './cn';
export { springs, easeOut, durations, staggerContainer, staggerItem } from './motion';
export { usePressableClasses, usePopoverEnterClasses } from './use-motion-classes';
export { useControllableState } from './use-controllable-state';
export { useOnlineStatus } from './use-online-status';

export { ThemeProvider } from './ThemeProvider';
export {
  isThemePreference,
  THEME_STORAGE_KEY,
  useTheme,
  type ResolvedTheme,
  type ThemePreference,
} from './theme-context';

export { BrandMark } from './BrandMark';
export { SpiralLoader } from './SpiralLoader';

export { Button, IconButton, type ButtonProps, type IconButtonProps } from './Button';
export { buttonVariants, type ButtonVariantProps } from './button-variants';
export { Input, Textarea, type InputProps } from './Input';
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from './Select';
export { Checkbox } from './Checkbox';
export { Switch } from './Switch';
export { Label } from './Label';
export { FormField, type FormFieldProps } from './FormField';
export { useFormFieldControl } from './form-field-context';

export { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './Card';
export { Badge } from './Badge';
export { Chip, type ChipProps } from './Chip';
export { Kbd } from './Kbd';

export {
  BottomSheet,
  BottomSheetContent,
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
  Modal,
  type DialogProps,
} from './Dialog';
export { useDialogState } from './dialog-context';
export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './DropdownMenu';
export { Tooltip, TooltipProvider } from './Tooltip';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';
export { SegmentedControl, type SegmentedOption } from './SegmentedControl';

export { Skeleton } from './Skeleton';
export { ProgressBar, type ProgressTone } from './ProgressBar';
export { ProgressRing } from './ProgressRing';
export { CountUp } from './CountUp';
export { Stagger, StaggerItem } from './Stagger';

export { EmptyState } from './EmptyState';
export { PageHeader } from './PageHeader';

export { Toaster } from './Toast';
export { toast, dismissToast, useToast, type ToastInput, type ToastTone } from './use-toast';
