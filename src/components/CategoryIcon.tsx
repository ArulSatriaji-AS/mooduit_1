import React from 'react';
import {
  ShoppingCart,
  Car,
  Film,
  Utensils,
  HeartPulse,
  GraduationCap,
  Receipt,
  ShoppingBag,
  LayoutGrid,
  Briefcase,
  Gift,
  Store,
  TrendingUp,
  HandHeart,
  PlusCircle,
  CreditCard,
  Target,
  ShieldAlert,
  PiggyBank,
  Landmark,
  Wallet,
} from 'lucide-react';

export interface CategoryDef {
  id: string;
  label: string;
  labelEn: string;
}

export const EXPENSE_CATEGORIES: CategoryDef[] = [
  { id: 'Kebutuhan', label: 'Kebutuhan', labelEn: 'Needs' },
  { id: 'Hiburan', label: 'Hiburan', labelEn: 'Entertainment' },
  { id: 'Belanja', label: 'Belanja', labelEn: 'Shopping' },
];

export const INCOME_CATEGORIES: CategoryDef[] = [
  { id: 'Gaji', label: 'Gaji', labelEn: 'Salary' },
  { id: 'Usaha', label: 'Usaha', labelEn: 'Business' },
  { id: 'Bonus', label: 'Bonus', labelEn: 'Bonus' },
];

export const POCKET_ICON_KEYS = [
  'ShieldAlert',
  'TrendingUp',
  'PiggyBank',
  'Landmark',
  'Wallet',
] as const;

export type PocketIconKey = (typeof POCKET_ICON_KEYS)[number];

export function getCategoryIconComponent(
  category?: string,
  type?: string
): React.ComponentType<{ className?: string; strokeWidth?: number; size?: number }> {
  const norm = String(category || '').trim().toLowerCase();
  const isIncome =
    type === 'pemasukan' || type === 'income';

  if (norm === 'saldo awal dompet') return Wallet;
  if (norm === 'target impian' || norm.includes('target')) return Target;

  // Core 3 Expense categories & legacy aliases
  if (norm === 'kebutuhan' || norm === 'needs') return ShoppingBag;
  if (norm === 'belanja' || norm === 'shopping') return ShoppingCart;
  if (norm.includes('hiburan') || norm.includes('entertain') || norm.includes('nonton') || norm.includes('game')) return Film;
  if (norm.includes('kebutuhan pokok') || norm.includes('pokok') || norm.includes('grocer') || norm.includes('essential')) return ShoppingBag;
  if (norm.includes('transport') || norm.includes('bensin') || norm.includes('ojek') || norm.includes('kendaraan')) return Car;
  if (norm.includes('makan') || norm.includes('minum') || norm.includes('food') || norm.includes('drink') || norm.includes('kopi') || norm.includes('kuliner')) return Utensils;
  if (norm.includes('kesehatan') || norm.includes('health') || norm.includes('obat') || norm.includes('dokter') || norm.includes('medis')) return HeartPulse;
  if (norm.includes('pendidikan') || norm.includes('educat') || norm.includes('kuliah') || norm.includes('sekolah') || norm.includes('kursus')) return GraduationCap;
  if (norm.includes('tagihan') || norm.includes('bill') || norm.includes('listrik') || norm.includes('wifi') || norm.includes('internet') || norm.includes('utang') || norm.includes('cicilan')) return Receipt;
  if (norm.includes('belanja') || norm.includes('fashion')) return ShoppingCart;
  if (norm.includes('kebutuhan')) return ShoppingBag;

  // Income categories
  if (norm.includes('gaji') || norm.includes('upah') || norm.includes('salary') || norm.includes('wage')) return Briefcase;
  if (norm.includes('bonus') || norm.includes('thr')) return Gift;
  if (norm.includes('usaha') || norm.includes('business') || norm.includes('jualan') || norm.includes('omzet')) return Store;
  if (norm.includes('investasi') || norm.includes('invest') || norm.includes('saham') || norm.includes('crypto') || norm.includes('dividen')) return TrendingUp;
  if (norm.includes('pemberian') || norm.includes('hadiah') || norm.includes('gift') || norm.includes('donasi') || norm.includes('transfer masuk')) return HandHeart;

  if (norm === 'lainnya' || norm === 'others' || norm === 'other') {
    return isIncome ? PlusCircle : LayoutGrid;
  }

  return isIncome ? PlusCircle : LayoutGrid;
}

export const CategoryIcon: React.FC<{
  category?: string;
  type?: string;
  className?: string;
  strokeWidth?: number;
  size?: number;
}> = ({ category, type, className = 'w-5 h-5', strokeWidth = 1.75, size }) => {
  const Icon = getCategoryIconComponent(category, type);
  return <Icon className={className} strokeWidth={strokeWidth} size={size} aria-hidden="true" />;
};

export function getPocketIconComponent(
  iconName?: string
): React.ComponentType<{ className?: string; strokeWidth?: number; size?: number }> {
  const raw = String(iconName || '').trim();
  const lower = raw.toLowerCase();

  if (raw === 'ShieldAlert' || lower.includes('shield') || lower.includes('darurat') || raw === '🚨' || raw === '🛡️') {
    return ShieldAlert;
  }
  if (raw === 'TrendingUp' || lower.includes('trend') || lower.includes('saham') || lower.includes('invest') || raw === '📈' || raw === '₿') {
    return TrendingUp;
  }
  if (raw === 'PiggyBank' || lower.includes('piggy') || lower.includes('tabung') || raw === '🪙' || raw === '💰' || raw === '🎯') {
    return PiggyBank;
  }
  if (raw === 'Landmark' || lower.includes('bank') || lower.includes('landmark') || raw === '🏦' || raw === '🏠' || raw === '🎓') {
    return Landmark;
  }
  if (raw === 'Wallet' || lower.includes('wallet') || lower.includes('dompet') || raw === '💳' || raw === '💎' || raw === '✈️' || raw === '🚗') {
    return Wallet;
  }
  return PiggyBank;
}

export const PocketIcon: React.FC<{
  name?: string;
  className?: string;
  strokeWidth?: number;
  size?: number;
}> = ({ name, className = 'w-5 h-5', strokeWidth = 1.75, size }) => {
  const Icon = getPocketIconComponent(name);
  return <Icon className={className} strokeWidth={strokeWidth} size={size} aria-hidden="true" />;
};
