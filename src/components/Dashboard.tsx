import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "react-hot-toast";
import {
  Scan,
  Plus,
  MessageSquareText,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  Sparkles,
  Target,
  ArrowUpRight,
  X,
  Send,
  Trash2,
  Eye,
  EyeOff,
  Settings,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Gift,
  Loader2,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  ArrowLeftRight,
  ArrowDownLeft,
  Check,
} from "lucide-react";
import { useThemeLanguage } from "../context/ThemeLanguageContext";
import {
  fetchUserStreak,
  restoreStreak,
  fetchAiStreakMotivation,
  updateTransactionDB,
  deleteTransactionDB,
  safeFetchJson,
} from "../utils/api";
import { callGeminiHybrid } from "../utils/geminiClient";
import { isDobMatchingLocalToday } from "../hooks/useAutoNotifications";
import {
  MonthlyResetSettings,
  filterTransactionsByCycle,
  getDeviceLocalDate,
} from "../utils/monthlyCycle";
import {
  Wallet as WalletItem,
  WalletTransfer,
  FuturePocket,
  PocketMovement,
  WalletPresetKey,
  WALLET_GRADIENT_PRESETS,
  POCKET_ICON_OPTIONS,
  GradientDirection,
  SOLID_COLOR_PALETTE,
  GRADIENT_STYLE_OPTIONS,
  isValidHexColor,
  isValidCustomGradient,
  isValidRichGradient,
  parseWalletColorConfig,
  buildGradientColorValue,
  buildGradientCss,
  getWalletCardStyle,
  computeWalletBalance,
  computeUnassignedNetBalance,
  fetchWalletsData,
  createWalletAPI,
  updateWalletAPI,
  deleteWalletAPI,
  transferWalletsAPI,
  deleteWalletTransferAPI,
  createPocketAPI,
  updatePocketAPI,
  deletePocketAPI,
  movePocketFundsAPI,
  deletePocketMovementAPI,
} from "../utils/wallets";
import {
  DebtItem,
  loadLocalDebts,
  saveLocalDebts,
  fetchDebtsAPI,
  createDebtAPI,
  updateDebtAPI,
  deleteDebtAPI,
  payDebtAPI,
} from "../utils/debts";
import { BirthdayModal, isUserBirthdayToday } from "./BirthdayModal";
import { generateBirthdayPoster } from "../utils/birthdayPoster";
import {
  fetchAiBirthdayWish,
  getLocalBirthdayYear,
  markBirthdayYearInDb,
  sendBirthdayEmail,
  setLocalBirthdayYear,
} from "../utils/birthdayEmail";
import "./Dashboard.css";

interface ExecutedActionItem {
  action:
    | "add"
    | "edit"
    | "transfer"
    | "pocket_create"
    | "pocket_move"
    | "pocket_edit"
    | "pocket_delete"
    | "wallet_create"
    | "wallet_edit"
    | "wallet_delete"
    | "target_update"
    | "budget_update"
    | "debt_create"
    | "debt_pay"
    | "debt_delete";
  transaction?: any;
  transfer?: any;
  wallet?: any;
  pocket?: any;
  movement?: any;
  target?: any;
  budget?: any;
  debt?: any;
  paid?: number;
  wallet_name?: string | null;
  label?: string;
  previousData?: any;
  streakInfo?: { streakCount?: number; streakIncreasedToday?: boolean };
  undone?: boolean;
  isUndoing?: boolean;
}

interface PendingDeleteItem {
  transaction: any;
  status: "pending" | "confirmed" | "cancelled";
  isProcessing?: boolean;
}

interface PendingBulkActionItem {
  id?: string;
  title: string;
  description: string;
  payload: Record<string, boolean>;
  status: "pending" | "confirmed" | "cancelled";
  isProcessing?: boolean;
  snapshotId?: string;
  summary?: string;
  undone?: boolean;
  isUndoing?: boolean;
}

interface PendingApprovalItem {
  id: string;
  callId?: string;
  toolName: string;
  args: Record<string, any>;
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  isDestructive?: boolean;
  status: "pending" | "approved" | "cancelled";
  isProcessing?: boolean;
  snapshotId?: string;
  summary?: string;
  undone?: boolean;
  isUndoing?: boolean;
}

interface ChatMessage {
  text: string;
  isAi: boolean;
  isNew?: boolean;
  executedActions?: ExecutedActionItem[];
  pendingDeletes?: PendingDeleteItem[];
  pendingBulkActions?: PendingBulkActionItem[];
  pendingApprovals?: PendingApprovalItem[];
}

interface AnimatedMessageTextProps {
  text: string;
  isAi: boolean;
  animate?: boolean;
  renderMarkdown: (text: string, isAi?: boolean) => { __html: string };
  onTick?: () => void;
  onComplete?: () => void;
}

const AnimatedMessageText: React.FC<AnimatedMessageTextProps> = ({
  text,
  isAi,
  animate = false,
  renderMarkdown,
  onTick,
  onComplete,
}) => {
  const [displayedText, setDisplayedText] = React.useState<string>(animate ? "" : text);
  const doneRef = React.useRef(false);

  React.useEffect(() => {
    if (!animate) {
      setDisplayedText(text);
      return;
    }
    const tokens = text.match(/\S+\s*/g) || (text ? [text] : []);
    if (tokens.length === 0) {
      setDisplayedText("");
      return;
    }
    doneRef.current = false;
    let index = 0;
    let cancelled = false;
    setDisplayedText("");

    const timer = window.setInterval(() => {
      if (cancelled) return;
      index += 1;
      const chunk = tokens.slice(0, index).join("");
      setDisplayedText(chunk);
      onTick?.();
      if (index >= tokens.length) {
        window.clearInterval(timer);
        if (!doneRef.current) {
          doneRef.current = true;
          onComplete?.();
        }
      }
    }, 18);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [text, animate]);

  return (
    <div
      className={
        isAi
          ? "text-sm leading-relaxed text-[#0F172A] dark:text-slate-100 space-y-1.5 mb-0 break-words overflow-visible h-auto max-h-none"
          : "text-sm leading-relaxed text-white space-y-1.5 mb-0 break-words overflow-visible h-auto max-h-none"
      }
      dangerouslySetInnerHTML={renderMarkdown(displayedText || (animate ? " " : text), isAi)}
    />
  );
};

interface DashboardProps {
  onNavigate: (page: string) => void;
  saldoDanaDarurat: number;
  transactions?: any[];
  setTransactions?: React.Dispatch<React.SetStateAction<any[]>>;
  onRefreshTransactions?: () => Promise<void> | void;
  monthlyResetSettings?: MonthlyResetSettings;
  isLoading?: boolean;
  wallets?: WalletItem[];
  transfers?: WalletTransfer[];
  pockets?: FuturePocket[];
  pocketMovements?: PocketMovement[];
  onRefreshWallets?: () => Promise<void> | void;
}

const getDreamTargetName = (target: any) => String(target?.nama || target?.name || "").trim();

const getDreamTargetPrice = (target: any) =>
  Number(String(target?.harga || target?.price || "0").replace(/\D/g, ""));

const getDreamTargetCollected = (target: any, transactionList: any[]) => {
  const targetName = getDreamTargetName(target).toLowerCase();
  if (!targetName) return 0;

  return transactionList
    .filter((transaction) => {
      const category = String(transaction.kategori || transaction.category || "").toLowerCase();
      const note = String(transaction.catatan || transaction.description || "").toLowerCase();
      return (category === "target impian" || category === "tabungan") && note.includes(targetName);
    })
    .reduce((sum, transaction) => sum + (Number(transaction.nominal || transaction.amount) || 0), 0);
};

const DAILY_WELCOME_MESSAGES = [
  {
    id: "Semangat, {name}! Hari ini adalah kesempatan baru untuk membuat keputusan keuangan yang lebih baik. 🌤️",
    en: "Keep it up, {name}! Today is a fresh chance to make better financial decisions. 🌤️",
  },
  {
    id: "Halo, {name}! Sedikit lebih hemat hari ini bisa membawa kamu lebih dekat ke tujuan impian. 🎯",
    en: "Hi, {name}! Saving a little more today can bring you closer to your dream goal. 🎯",
  },
  {
    id: "Kamu hebat, {name}! Catat transaksi hari ini agar dompet tetap terarah dan tenang. ✨",
    en: "You're doing great, {name}! Log today's transactions to keep your finances clear and calm. ✨",
  },
  {
    id: "Selamat datang kembali, {name}! Yuk jaga keseimbangan antara kebutuhan, keinginan, dan tabungan. ⚖️",
    en: "Welcome back, {name}! Let's balance your needs, wants, and savings. ⚖️",
  },
  {
    id: "Pelan-pelan tetap maju, {name}. Kebiasaan kecil yang konsisten bisa membuat dompet makin sehat. 🌱",
    en: "Small steps still move you forward, {name}. Consistent habits can build healthier finances. 🌱",
  },
  {
    id: "Hari yang bagus untuk lebih bijak, {name}! Cek dulu kebutuhan sebelum belanja, ya. 🛍️",
    en: "It's a great day to spend wisely, {name}! Check what you need before buying. 🛍️",
  },
  {
    id: "Selamat menjalani hari, {name}! Sisihkan sedikit untuk masa depan sebelum menikmati sisanya. 💰",
    en: "Have a wonderful day, {name}! Set something aside for the future before enjoying the rest. 💰",
  },
  {
    id: "Ayo lanjutkan progresmu, {name}! Satu transaksi yang tercatat membuat rencana makin akurat. 📝",
    en: "Keep your progress going, {name}! Every logged transaction makes your plan more accurate. 📝",
  },
  {
    id: "Dompet yang sehat dimulai dari keputusan sederhana, {name}. Kamu pasti bisa! 💪",
    en: "Healthy finances start with simple decisions, {name}. You've got this! 💪",
  },
  {
    id: "Halo, {name}! Rayakan progres kecilmu dan tetap fokus pada tujuan besar. 🚀",
    en: "Hi, {name}! Celebrate your small wins and stay focused on the bigger goal. 🚀",
  },
  {
    id: "Hari ini, pilih satu kebiasaan baik untuk dompetmu, {name}. Mulai dari yang paling mudah. 🌟",
    en: "Choose one good money habit today, {name}. Start with the easiest one. 🌟",
  },
  {
    id: "Tetap tenang dan terarah, {name}. Keuangan yang rapi dibangun satu hari demi satu hari. 🧭",
    en: "Stay calm and focused, {name}. Organized finances are built one day at a time. 🧭",
  },
  {
    id: "Semoga harimu menyenangkan, {name}! Jangan lupa beri ruang untuk menabung dan bersenang-senang. 😊",
    en: "Hope you have a lovely day, {name}! Make room for both saving and enjoying life. 😊",
  },
  {
    id: "Konsisten lebih penting daripada sempurna, {name}. Lanjutkan langkah baikmu hari ini! 🔥",
    en: "Consistency matters more than perfection, {name}. Keep your good momentum today! 🔥",
  },
] as const;

const getDailyWelcomeMessage = (language: "id" | "en", userName: string) => {
  const today = new Date();
  const dayNumber = Math.floor(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000,
  );
  const message = DAILY_WELCOME_MESSAGES[dayNumber % DAILY_WELCOME_MESSAGES.length];

  return message[language].replace("{name}", userName);
};

export default function Dashboard({
  onNavigate,
  saldoDanaDarurat,
  transactions: propsTransactions,
  setTransactions: propsSetTransactions,
  onRefreshTransactions,
  monthlyResetSettings,
  isLoading = false,
  wallets: propsWallets,
  transfers: propsTransfers,
  pockets: propsPockets,
  pocketMovements: propsPocketMovements,
  onRefreshWallets,
}: DashboardProps) {
  const { t, language, theme } = useThemeLanguage();
  const darkMode = theme === "dark";

  // Dompet Aktif & Kantong Masa Depan state
  const [localWalletsData, setLocalWalletsData] = React.useState<{
    wallets: WalletItem[];
    transfers: WalletTransfer[];
    pockets: FuturePocket[];
    pocketMovements: PocketMovement[];
  }>({ wallets: [], transfers: [], pockets: [], pocketMovements: [] });
  const [isWalletsLoading, setIsWalletsLoading] = React.useState(false);

  const loadWalletsLocal = React.useCallback(async () => {
    const email = localStorage.getItem("userEmail") || "";
    if (!email) {
      setLocalWalletsData({ wallets: [], transfers: [], pockets: [], pocketMovements: [] });
      return;
    }
    setIsWalletsLoading(true);
    try {
      const data = await fetchWalletsData(email);
      setLocalWalletsData(data);
      localStorage.setItem("pockets_initialized", "true");
    } finally {
      setIsWalletsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!propsWallets) {
      loadWalletsLocal();
    }
    const handleUpdated = () => {
      if (onRefreshWallets) onRefreshWallets();
      else loadWalletsLocal();
    };
    window.addEventListener("walletsUpdated", handleUpdated);
    return () => window.removeEventListener("walletsUpdated", handleUpdated);
  }, [propsWallets, onRefreshWallets, loadWalletsLocal]);

  const activeWallets = propsWallets ?? localWalletsData.wallets;
  const activeTransfers = propsTransfers ?? localWalletsData.transfers;
  const activePockets = propsPockets ?? localWalletsData.pockets;
  const activePocketMovements = propsPocketMovements ?? localWalletsData.pocketMovements;

  // Wallet modal state
  const [isWalletModalOpen, setIsWalletModalOpen] = React.useState(false);
  const [editingWallet, setEditingWallet] = React.useState<WalletItem | null>(null);
  const [walletFormName, setWalletFormName] = React.useState("");
  const [walletFormPreset, setWalletFormPreset] = React.useState<WalletPresetKey>("navy");
  const [isCustomColorOpen, setIsCustomColorOpen] = React.useState(false);
  const [customColorTab, setCustomColorTab] = React.useState<"solid" | "gradient">("gradient");
  const [customSolidHex, setCustomSolidHex] = React.useState("#112F58");
  const [customSolidInput, setCustomSolidInput] = React.useState("#112F58");
  const [customGradientStops, setCustomGradientStops] = React.useState<string[]>(["#112F58", "#2563EB"]);
  const [customGradientDir, setCustomGradientDir] = React.useState<GradientDirection>("135deg");
  const [walletFormBalance, setWalletFormBalance] = React.useState("");
  const [isSavingWallet, setIsSavingWallet] = React.useState(false);

  // Transfer modal state
  const [isTransferModalOpen, setIsTransferModalOpen] = React.useState(false);
  const [transferFromId, setTransferFromId] = React.useState("");
  const [transferToId, setTransferToId] = React.useState("");
  const [transferAmount, setTransferAmount] = React.useState("");
  const [transferAdminFee, setTransferAdminFee] = React.useState("");
  const [transferNote, setTransferNote] = React.useState("");
  const [isSavingTransfer, setIsSavingTransfer] = React.useState(false);

  // Custom Pocket modal state
  const [isPocketModalOpen, setIsPocketModalOpen] = React.useState(false);
  const [editingPocket, setEditingPocket] = React.useState<FuturePocket | null>(null);
  const [pocketFormName, setPocketFormName] = React.useState("");
  const [pocketFormIcon, setPocketFormIcon] = React.useState("🏦");
  const [pocketFormBalance, setPocketFormBalance] = React.useState("");
  const [isSavingPocket, setIsSavingPocket] = React.useState(false);

  // Pocket Move (Allocate / Withdraw) modal state
  const [pocketMoveModal, setPocketMoveModal] = React.useState<{
    open: boolean;
    pocket: FuturePocket | null;
    direction: "in" | "out";
  }>({ open: false, pocket: null, direction: "in" });
  const [pocketMoveAmount, setPocketMoveAmount] = React.useState("");
  const [pocketMoveWalletId, setPocketMoveWalletId] = React.useState("");
  const [pocketMoveNote, setPocketMoveNote] = React.useState("");
  const [isSavingPocketMove, setIsSavingPocketMove] = React.useState(false);

  // Mobile horizontal auto-carousel state & refs (Dompet Aktif & Kantong Masa Depan)
  const walletCarouselRef = React.useRef<HTMLDivElement | null>(null);
  const pocketCarouselRef = React.useRef<HTMLDivElement | null>(null);
  const walletSlideIndexRef = React.useRef(0);
  const pocketSlideIndexRef = React.useRef(0);
  const walletPausedRef = React.useRef(false);
  const pocketPausedRef = React.useRef(false);
  const [walletSlideIndex, setWalletSlideIndex] = React.useState(0);
  const [pocketSlideIndex, setPocketSlideIndex] = React.useState(0);
  const [walletCarouselPaused, setWalletCarouselPaused] = React.useState(false);
  const [pocketCarouselPaused, setPocketCarouselPaused] = React.useState(false);

  const scrollCarouselToIndex = React.useCallback((container: HTMLDivElement | null, index: number) => {
    if (!container) return;
    const child = container.children[index] as HTMLElement | undefined;
    if (!child) return;
    if (index === 0) {
      container.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }
    const cRect = container.getBoundingClientRect();
    const childRect = child.getBoundingClientRect();
    const targetLeft =
      container.scrollLeft + (childRect.left - cRect.left) - (container.clientWidth - child.clientWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
  }, []);

  const detectClosestCarouselIndex = React.useCallback((container: HTMLDivElement | null) => {
    if (!container || container.children.length === 0) return 0;
    const cRect = container.getBoundingClientRect();
    const center = cRect.left + cRect.width / 2;
    let closestIdx = 0;
    let minDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < container.children.length; i += 1) {
      const child = container.children[i] as HTMLElement;
      const rect = child.getBoundingClientRect();
      const childCenter = rect.left + rect.width / 2;
      const dist = Math.abs(childCenter - center);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = i;
      }
    }
    return closestIdx;
  }, []);

  React.useEffect(() => {
    if (walletSlideIndex >= activeWallets.length) {
      walletSlideIndexRef.current = 0;
      setWalletSlideIndex(0);
    }
  }, [activeWallets.length, walletSlideIndex]);

  React.useEffect(() => {
    if (pocketSlideIndex >= activePockets.length) {
      pocketSlideIndexRef.current = 0;
      setPocketSlideIndex(0);
    }
  }, [activePockets.length, pocketSlideIndex]);

  React.useEffect(() => {
    walletPausedRef.current = walletCarouselPaused;
  }, [walletCarouselPaused]);

  React.useEffect(() => {
    pocketPausedRef.current = pocketCarouselPaused;
  }, [pocketCarouselPaused]);

  React.useEffect(() => {
    if (activeWallets.length <= 1 || walletCarouselPaused || isWalletModalOpen || isTransferModalOpen) return;
    const interval = window.setInterval(() => {
      if (walletPausedRef.current || window.innerWidth >= 768) return;
      const next = (walletSlideIndexRef.current + 1) % activeWallets.length;
      walletSlideIndexRef.current = next;
      setWalletSlideIndex(next);
      scrollCarouselToIndex(walletCarouselRef.current, next);
    }, 2000);
    return () => window.clearInterval(interval);
  }, [activeWallets.length, walletCarouselPaused, isWalletModalOpen, isTransferModalOpen, scrollCarouselToIndex]);

  React.useEffect(() => {
    if (activePockets.length <= 1 || pocketCarouselPaused || isPocketModalOpen || isTransferModalOpen) return;
    const interval = window.setInterval(() => {
      if (pocketPausedRef.current || window.innerWidth >= 768) return;
      const next = (pocketSlideIndexRef.current + 1) % activePockets.length;
      pocketSlideIndexRef.current = next;
      setPocketSlideIndex(next);
      scrollCarouselToIndex(pocketCarouselRef.current, next);
    }, 2000);
    return () => window.clearInterval(interval);
  }, [activePockets.length, pocketCarouselPaused, isPocketModalOpen, isTransferModalOpen, scrollCarouselToIndex]);

  const openAddWalletModal = () => {
    setEditingWallet(null);
    setWalletFormName("");
    const defaultPreset = WALLET_GRADIENT_PRESETS[activeWallets.length % WALLET_GRADIENT_PRESETS.length];
    setWalletFormPreset(defaultPreset.key);
    setIsCustomColorOpen(false);
    setCustomColorTab("gradient");
    setCustomSolidHex(defaultPreset.from.toUpperCase());
    setCustomSolidInput(defaultPreset.from.toUpperCase());
    setCustomGradientStops([defaultPreset.from.toUpperCase(), defaultPreset.to.toUpperCase()]);
    setCustomGradientDir("135deg");
    setWalletFormBalance("");
    setIsWalletModalOpen(true);
  };

  const openEditWalletModal = (wallet: WalletItem) => {
    setEditingWallet(wallet);
    setWalletFormName(wallet.name);
    const existingColor = (wallet.color_preset as WalletPresetKey) || "navy";
    setWalletFormPreset(existingColor);
    const cfg = parseWalletColorConfig(existingColor);
    setCustomSolidHex(cfg.solidHex);
    setCustomSolidInput(cfg.solidHex);
    setCustomGradientStops(cfg.colors.length >= 2 ? cfg.colors.slice(0, 3) : ["#112F58", "#2563EB"]);
    setCustomGradientDir(cfg.direction);
    if (cfg.mode === "solid") {
      setCustomColorTab("solid");
      setIsCustomColorOpen(true);
    } else if (cfg.mode === "gradient") {
      setCustomColorTab("gradient");
      setIsCustomColorOpen(true);
    } else {
      setCustomColorTab("gradient");
      setIsCustomColorOpen(false);
    }
    const liveBal = getWalletLiveBalance(wallet);
    setWalletFormBalance(liveBal > 0 ? Math.round(liveBal).toLocaleString("id-ID") : "0");
    setIsWalletModalOpen(true);
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return toast.error(t("Silakan login terlebih dahulu.", "Please login first."));
    const cleanName = walletFormName.trim();
    if (!cleanName) return toast.error(t("Nama dompet / sumber dana wajib diisi.", "Wallet / funding source name is required."));
    const inputNominal = Number(walletFormBalance.replace(/\D/g, "")) || 0;

    // Hitung balik initial_balance = inputNominal - netTransactions agar saldo live selalu 100% sesuai input user
    // Dompet baru berdiri sendiri dan tidak menelan transaksi umum (unassignedNetBalance)
    let initialBalanceToSave = inputNominal;
    if (editingWallet) {
      const currentLive = getWalletLiveBalance(editingWallet);
      const netTransactions = currentLive - (Number(editingWallet.initial_balance) || 0);
      initialBalanceToSave = inputNominal - netTransactions;
    }

    setIsSavingWallet(true);
    try {
      const res = editingWallet
        ? await updateWalletAPI(editingWallet.id, {
            user_email: userEmail,
            name: cleanName,
            icon: "",
            color_preset: walletFormPreset,
            initial_balance: initialBalanceToSave,
          })
        : await createWalletAPI({
            user_email: userEmail,
            name: cleanName,
            icon: "",
            color_preset: walletFormPreset,
            initial_balance: initialBalanceToSave,
          });
      if (!res.success) {
        toast.error(res.error || t("Gagal menyimpan dompet.", "Failed to save wallet."));
        return;
      }
      toast.success(
        editingWallet
          ? t("Dompet diperbarui!", "Wallet updated!")
          : t("Dompet baru ditambahkan!", "Wallet added!")
      );
      setIsWalletModalOpen(false);
    } finally {
      setIsSavingWallet(false);
    }
  };

  const handleDeleteWallet = async () => {
    if (!editingWallet) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    setIsSavingWallet(true);
    try {
      const res = await deleteWalletAPI(editingWallet.id, userEmail);
      if (!res.success) {
        toast.error(res.error || t("Gagal menghapus dompet.", "Failed to delete wallet."));
        return;
      }
      toast.success(t("Dompet dihapus.", "Wallet deleted."));
      setIsWalletModalOpen(false);
      if (onRefreshTransactions) await onRefreshTransactions();
    } finally {
      setIsSavingWallet(false);
    }
  };

  const parseAccountRef = (value: string): { type: "wallet" | "pocket"; id: string } | null => {
    if (!value) return null;
    if (value.startsWith("wallet:")) return { type: "wallet", id: value.slice(7) };
    if (value.startsWith("pocket:")) return { type: "pocket", id: value.slice(7) };
    return { type: "wallet", id: value };
  };

  const getWalletLiveBalance = (wallet: WalletItem) => {
    return computeWalletBalance(wallet, transactions, activeTransfers, activePocketMovements, false);
  };

  const getAccountInfo = (value: string) => {
    const parsed = parseAccountRef(value);
    if (!parsed) return null;
    if (parsed.type === "wallet") {
      const w = activeWallets.find((item) => item.id === parsed.id);
      if (!w) return null;
      return { type: "wallet" as const, id: w.id, name: w.name, icon: w.icon, balance: getWalletLiveBalance(w) };
    }
    const p = activePockets.find((item) => item.id === parsed.id);
    if (!p) return null;
    return { type: "pocket" as const, id: p.id, name: p.name, icon: p.icon, balance: Number(p.balance || 0) };
  };

  const openTransferModal = (preset?: { toType?: "wallet" | "pocket" }) => {
    const totalAccounts = activeWallets.length + activePockets.length;
    if (activeWallets.length === 0 || totalAccounts < 2) {
      toast.error(
        t(
          "Tambahkan minimal 1 Dompet Aktif dan 1 akun tujuan (Dompet/Kantong) untuk transfer.",
          "Add at least 1 Active Wallet and 1 destination account (Wallet/Pocket) to transfer."
        )
      );
      return;
    }
    setTransferFromId(`wallet:${activeWallets[0].id}`);
    if (preset?.toType === "pocket") {
      if (activePockets.length >= 1) {
        setTransferToId(`pocket:${activePockets[0].id}`);
      } else if (activeWallets.length >= 2) {
        setTransferToId(`wallet:${activeWallets[1].id}`);
      }
    } else if (activeWallets.length >= 2) {
      setTransferToId(`wallet:${activeWallets[1].id}`);
    } else if (activePockets.length >= 1) {
      setTransferToId(`pocket:${activePockets[0].id}`);
    }
    setTransferAmount("");
    setTransferAdminFee("");
    setTransferNote("");
    setIsTransferModalOpen(true);
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    const src = getAccountInfo(transferFromId);
    const dst = getAccountInfo(transferToId);
    const amt = Number(transferAmount.replace(/\D/g, "")) || 0;
    const adminFee = Number(transferAdminFee.replace(/\D/g, "")) || 0;
    const totalOut = amt + adminFee;

    if (!src || !dst) return toast.error(t("Pilih akun asal & tujuan.", "Select source and destination accounts."));
    if (src.type === dst.type && src.id === dst.id) {
      return toast.error(t("Akun asal dan tujuan tidak boleh sama.", "Source and destination must differ."));
    }
    if (src.type === "pocket" && dst.type === "pocket") {
      return toast.error(
        t(
          "Pilih minimal satu Dompet Aktif sebagai sumber atau tujuan.",
          "Select at least one Active Wallet as source or destination."
        )
      );
    }
    if (amt <= 0) return toast.error(t("Masukkan nominal transfer yang valid.", "Enter a valid transfer amount."));
    if (totalOut > src.balance) {
      return toast.error(
        t(
          `Saldo ${src.name} tidak mencukupi untuk total Rp ${totalOut.toLocaleString("id-ID")} (tersedia Rp ${src.balance.toLocaleString("id-ID")}).`,
          `Insufficient balance in ${src.name} for total Rp ${totalOut.toLocaleString("id-ID")} (available Rp ${src.balance.toLocaleString("id-ID")}).`
        )
      );
    }

    setIsSavingTransfer(true);
    try {
      const res = await transferWalletsAPI({
        user_email: userEmail,
        from_type: src.type,
        from_id: src.id,
        to_type: dst.type,
        to_id: dst.id,
        amount: amt,
        admin_fee: adminFee,
        note: transferNote.trim() || undefined,
        clientLocalDate: getDeviceLocalDate(),
      });
      if (!res.success) {
        toast.error(res.error || t("Gagal melakukan transfer.", "Transfer failed."));
        return;
      }
      if (adminFee > 0) {
        if (res.feeTransaction && setTransactions) {
          setTransactions((prev) => [res.feeTransaction, ...prev]);
        }
        if (onRefreshTransactions) {
          await onRefreshTransactions();
        }
      }
      toast.success(
        adminFee > 0
          ? t(
              `Transfer Rp ${amt.toLocaleString("id-ID")} berhasil! Biaya admin Rp ${adminFee.toLocaleString("id-ID")} dicatat sebagai Pengeluaran.`,
              `Transferred Rp ${amt.toLocaleString("id-ID")}! Admin fee Rp ${adminFee.toLocaleString("id-ID")} logged as Expense.`
            )
          : t(
              `Transfer Rp ${amt.toLocaleString("id-ID")} dari ${src.name} ke ${dst.name} berhasil! (Tidak dihitung di Analisa)`,
              `Transferred Rp ${amt.toLocaleString("id-ID")} from ${src.name} to ${dst.name}!`
            )
      );
      setIsTransferModalOpen(false);
    } finally {
      setIsSavingTransfer(false);
    }
  };

  const openAddPocketModal = () => {
    setEditingPocket(null);
    setPocketFormName("");
    setPocketFormIcon("💎");
    setPocketFormBalance("");
    setIsPocketModalOpen(true);
  };

  const openEditPocketModal = (pocket: FuturePocket) => {
    setEditingPocket(pocket);
    setPocketFormName(pocket.name);
    setPocketFormIcon(pocket.icon || "🏦");
    setPocketFormBalance(pocket.balance ? Number(pocket.balance).toLocaleString("id-ID") : "");
    setIsPocketModalOpen(true);
  };

  const handleSavePocket = async (e: React.FormEvent) => {
    e.preventDefault();
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    const cleanName = pocketFormName.trim();
    if (!cleanName) return toast.error(t("Nama kantong wajib diisi.", "Pocket name is required."));
    const parsedBal = Number(pocketFormBalance.replace(/\D/g, "")) || 0;

    setIsSavingPocket(true);
    try {
      const res = editingPocket
        ? await updatePocketAPI(editingPocket.id, { user_email: userEmail, name: cleanName, icon: pocketFormIcon, balance: parsedBal })
        : await createPocketAPI({ user_email: userEmail, name: cleanName, icon: pocketFormIcon, balance: parsedBal });
      if (!res.success) {
        toast.error(res.error || t("Gagal menyimpan kantong.", "Failed to save pocket."));
        return;
      }
      toast.success(editingPocket ? t("Kantong diperbarui!", "Pocket updated!") : t("Kantong baru dibuat!", "Pocket created!"));
      setIsPocketModalOpen(false);
    } finally {
      setIsSavingPocket(false);
    }
  };

  const handleDeletePocket = async () => {
    if (!editingPocket) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    const targetPocketId = editingPocket.id;
    setIsSavingPocket(true);
    try {
      const res = await deletePocketAPI(targetPocketId, userEmail);
      if (!res.success) {
        toast.error(res.error || t("Gagal menghapus kantong.", "Failed to delete pocket."));
        return;
      }
      localStorage.setItem("pockets_initialized", "true");
      setLocalWalletsData((prev) => ({
        ...prev,
        pockets: prev.pockets.filter((p) => String(p.id) !== String(targetPocketId)),
        pocketMovements: prev.pocketMovements.filter((m) => String(m.pocket_id) !== String(targetPocketId)),
      }));
      if (onRefreshWallets) await onRefreshWallets();
      toast.success(t("Kantong dihapus.", "Pocket deleted."));
      setIsPocketModalOpen(false);
    } finally {
      setIsSavingPocket(false);
    }
  };

  const openPocketMoveModal = (pocket: FuturePocket, direction: "in" | "out", presetAmount?: number) => {
    setPocketMoveModal({ open: true, pocket, direction });
    setPocketMoveAmount(presetAmount ? presetAmount.toLocaleString("id-ID") : "");
    setPocketMoveWalletId(activeWallets[0]?.id || "");
    setPocketMoveNote("");
  };

  const handleSavePocketMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pocketMoveModal.pocket) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    const amt = Number(pocketMoveAmount.replace(/\D/g, "")) || 0;
    if (amt <= 0) return toast.error(t("Masukkan nominal yang valid.", "Enter a valid amount."));
    if (pocketMoveModal.direction === "out" && amt > pocketMoveModal.pocket.balance) {
      return toast.error(
        t(
          `Saldo kantong tidak cukup (tersedia Rp ${pocketMoveModal.pocket.balance.toLocaleString("id-ID")}).`,
          "Insufficient pocket balance."
        )
      );
    }
    if (pocketMoveModal.direction === "in" && pocketMoveWalletId) {
      const srcWallet = activeWallets.find((w) => w.id === pocketMoveWalletId);
      if (srcWallet) {
        const available = getWalletLiveBalance(srcWallet);
        if (amt > available) {
          return toast.error(
            t(
              `Saldo ${srcWallet.name} tidak cukup (tersedia Rp ${available.toLocaleString("id-ID")}).`,
              `Insufficient balance in ${srcWallet.name} (available Rp ${available.toLocaleString("id-ID")}).`
            )
          );
        }
      }
    }

    setIsSavingPocketMove(true);
    try {
      const res = await movePocketFundsAPI(pocketMoveModal.pocket.id, {
        user_email: userEmail,
        wallet_id: pocketMoveWalletId || null,
        direction: pocketMoveModal.direction,
        amount: amt,
        note: pocketMoveNote.trim() || undefined,
      });
      if (!res.success) {
        toast.error(res.error || t("Gagal memproses mutasi.", "Action failed."));
        return;
      }
      toast.success(
        pocketMoveModal.direction === "in"
          ? t(`Berhasil alokasi Rp ${amt.toLocaleString("id-ID")} ke ${pocketMoveModal.pocket.name}`, "Allocated successfully")
          : t(`Berhasil tarik Rp ${amt.toLocaleString("id-ID")} dari ${pocketMoveModal.pocket.name}`, "Withdrawn successfully")
      );
      setPocketMoveModal({ open: false, pocket: null, direction: "in" });
    } finally {
      setIsSavingPocketMove(false);
    }
  };
  const [showBalance, setShowBalance] = React.useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mooduit_balance_visibility");
      return saved === "true";
    }
    return false;
  });
  const [userName, setUserName] = React.useState("Sobat Cuan");
  const [userDob, setUserDob] = React.useState<string>(() => localStorage.getItem("userDob") || "");
  const [showBirthdayModal, setShowBirthdayModal] = React.useState<boolean>(false);
  const [birthdayCustomMessage, setBirthdayCustomMessage] = React.useState<string>("");
  const [birthdayPosterUrl, setBirthdayPosterUrl] = React.useState<string>("");
  const [dbBirthdayYear, setDbBirthdayYear] = React.useState<number | null>(null);
  const [isBirthdayProfileChecked, setIsBirthdayProfileChecked] = React.useState<boolean>(false);
  const birthdayAutoTriggeredRef = React.useRef<string>("");
  const [budgetsData, setBudgetsData] = React.useState<any[]>([]);

  // Check URL Deep Link for ?surprise=true or ?birthday=true on mount
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const storedDob = localStorage.getItem("userDob") || "";
      if (storedDob) setUserDob(storedDob);

      const params = new URLSearchParams(window.location.search);
      const isSurpriseDeepLink = params.get("surprise") === "true" || params.get("birthday") === "true";

      if (isSurpriseDeepLink) {
        setShowBirthdayModal(true);
        // Clean up URL query params smoothly without reloading page
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    }
  }, []);

  // Keep the birthday indicator in sync after the date of birth is edited in
  // Settings, across tabs, and after returning to the Dashboard.
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const applyStoredDob = (event?: Event) => {
      const eventDob = (event as CustomEvent<{ dob?: string }> | undefined)?.detail?.dob;
      const latestDob = eventDob || localStorage.getItem("userDob") || "";
      setUserDob(latestDob);
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "userDob" || event.key === "mooduit_user" || event.key === "mooduit_session") {
        applyStoredDob();
      }
    };

    applyStoredDob();
    window.addEventListener("profileUpdated", applyStoredDob as EventListener);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", applyStoredDob);

    const userEmail = localStorage.getItem("userEmail") || "";
    if (userEmail) {
      fetch(`/api/users/profile?email=${encodeURIComponent(userEmail)}`, { credentials: "include" })
        .then((response) => response.ok ? response.json() : null)
        .then((profile) => {
          if (profile?.dob) {
            localStorage.setItem("userDob", String(profile.dob));
            setUserDob(String(profile.dob));
          }
          if (profile?.last_birthday_year) {
            const yr = Number(profile.last_birthday_year);
            setDbBirthdayYear(yr);
            setLocalBirthdayYear(userEmail, yr);
          }
        })
        .catch((error) => console.warn("Failed to refresh birthday profile:", error))
        .finally(() => setIsBirthdayProfileChecked(true));
    } else {
      setIsBirthdayProfileChecked(true);
    }

    return () => {
      window.removeEventListener("profileUpdated", applyStoredDob as EventListener);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", applyStoredDob);
    };
  }, []);

  // Auto-celebrate on user's birthday once per year (anti-spam lock via localStorage + DB last_birthday_year)
  React.useEffect(() => {
    if (!isBirthdayProfileChecked || !userDob || !isUserBirthdayToday(userDob)) return;

    const userEmail = (localStorage.getItem("userEmail") || "").trim().toLowerCase();
    if (!userEmail) return;

    const currentYear = new Date().getFullYear();
    const localSentYear = getLocalBirthdayYear(userEmail);
    const guardKey = `${userEmail}_${currentYear}`;

    if (
      localSentYear === currentYear ||
      dbBirthdayYear === currentYear ||
      birthdayAutoTriggeredRef.current === guardKey
    ) {
      return;
    }

    birthdayAutoTriggeredRef.current = guardKey;
    setLocalBirthdayYear(userEmail, currentYear);

    let cancelled = false;
    (async () => {
      try {
        const displayName = localStorage.getItem("userName") || userName || "Sobat Cuan";
        const aiWish = await fetchAiBirthdayWish(displayName, language);
        const posterDataUrl = await generateBirthdayPoster(displayName, aiWish);
        if (cancelled) return;

        setBirthdayCustomMessage(aiWish);
        setBirthdayPosterUrl(posterDataUrl);
        setShowBirthdayModal(true);
        setDbBirthdayYear(currentYear);

        await sendBirthdayEmail({
          userEmail,
          userName: displayName,
          customAiMessage: aiWish,
          posterDataUrl,
          isTest: false,
        });
        await markBirthdayYearInDb(userEmail, currentYear);
      } catch (err) {
        console.warn("Automatic birthday poster/email trigger encountered an error:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isBirthdayProfileChecked, userDob, dbBirthdayYear, userName, language]);

  // Daily Streak and Celebration Pop-up States
  const [streakCount, setStreakCount] = React.useState<number>(0);
  const [streakActive, setStreakActive] = React.useState<boolean>(false);
  const [showCelebration, setShowCelebration] = React.useState<boolean>(false);
  const [quoteIndex, setQuoteIndex] = React.useState<number>(0);
  const [streakIncreasedToday, setStreakIncreasedToday] = React.useState<boolean>(true);

  // AI Real-Time Motivation states
  const [isMotivationLoading, setIsMotivationLoading] = React.useState<boolean>(false);
  const [aiMotivationText, setAiMotivationText] = React.useState<string>("");

  const motivationQuotes = React.useMemo(() => [
    {
      id: "Keren banget! Setiap koin yang kamu catat hari ini mendekatkanmu ke kebebasan finansial. Streak kamu menyala! 🔥",
      en: "Super cool! Every coin you log today brings you closer to financial freedom. Your streak is glowing! 🔥"
    },
    {
      id: "Satu langkah kecil untuk dompetmu, satu lompatan besar menuju bebas finansial! Pertahankan apimu! 🚀",
      en: "One small step for your wallet, one giant leap towards financial freedom! Keep your fire burning! 🚀"
    },
    {
      id: "Konsistensi adalah kunci! Catat terus pengeluaranmu dan jadilah tuan atas uangmu sendiri. 💪",
      en: "Consistency is key! Keep logging your expenses and master your own money. 💪"
    },
    {
      id: "Mantap! Kebiasaan baik sudah mulai terbentuk. Jangan biarkan apinya padam besok ya! ✨",
      en: "Awesome! Good habits are forming. Don't let the fire go out tomorrow! ✨"
    },
    {
      id: "Disiplin hari ini, foya-foya terencana besok! Keren, kamu berhasil menjaga streak-mu hari ini. 🎯",
      en: "Disciplined today, planned fun tomorrow! Great job keeping your streak alive today. 🎯"
    }
  ], []);

  const generateStreakMotivation = React.useCallback(async (txContext?: { type?: string; amount?: number; category?: string }) => {
    setIsMotivationLoading(true);
    setAiMotivationText("");
    try {
      const text = await fetchAiStreakMotivation({
        type: txContext?.type,
        amount: txContext?.amount,
        category: txContext?.category,
        language: language
      });
      setAiMotivationText(text);
    } catch (err) {
      console.error("Failed to generate AI motivation:", err);
      setAiMotivationText(
        language === "en"
          ? "Super cool! Every coin you log today brings you closer to financial freedom. Your streak is glowing! 🔥"
          : "Keren banget! Setiap koin yang kamu catat hari ini mendekatkanmu ke kebebasan finansial. Streak kamu menyala! 🔥"
      );
    } finally {
      setIsMotivationLoading(false);
    }
  }, [language]);

  React.useEffect(() => {
    if (showCelebration) {
      const randomIndex = Math.floor(Math.random() * motivationQuotes.length);
      setQuoteIndex(randomIndex);
    }
  }, [showCelebration, motivationQuotes]);
  const [lostStreak, setLostStreak] = React.useState<number>(0);
  const [restoreCount, setRestoreCount] = React.useState<number>(0);
  const [isRestoring, setIsRestoring] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const triggerFn = (apiStreak?: number, apiIncreased?: boolean, txContext?: { type?: string; amount?: number; category?: string }) => {
        setStreakCount((prev) => {
          let finalStreak = 1;
          if (typeof apiStreak === "number" && apiStreak > 0) {
            finalStreak = apiStreak;
          } else if (prev > 0) {
            finalStreak = prev;
          }
          return finalStreak;
        });

        // KUNCI ANTI-SPAM POPUP
        const todayDate = getDeviceLocalDate();
        const lastPopupDate = localStorage.getItem("mooduit_last_streak_popup");

        if (lastPopupDate !== todayDate) {
          setStreakActive(true);
          setStreakIncreasedToday(true);
          setShowCelebration(true);
          generateStreakMotivation(txContext);
          localStorage.setItem("mooduit_last_streak_popup", todayDate);
        } else {
          // Jika hari ini sudah pernah muncul pop-up, HANYA nyalakan apinya di background (JANGAN TAMPILKAN POP-UP)
          setStreakActive(true);
        }

        const email = localStorage.getItem("userEmail") || "";
        if (email) {
          fetchUserStreak(email).then((s) => {
            const fetched = Number(s.current_streak || s.streakCount) || 1;
            setStreakCount((prev) => Math.max(prev, fetched > 0 ? fetched : 1));
            setStreakActive(true);
            setLostStreak(s.lost_streak || 0);
            setRestoreCount(s.restore_count || 0);
          });
        }
      };

      (window as any).triggerTransactionSuccess = triggerFn;
      (window as any).showStreakCelebration = (txContext?: any) => {
        setStreakIncreasedToday(true);
        setShowCelebration(true);
        generateStreakMotivation(txContext);
      };
    }
    return () => {
      if (typeof window !== "undefined") {
        delete (window as any).triggerTransactionSuccess;
        delete (window as any).showStreakCelebration;
      }
    };
  }, [generateStreakMotivation, streakActive]);

  const handleRestoreStreak = async () => {
    if (isRestoring) return;
    const email = localStorage.getItem("userEmail") || "";
    if (!email) {
      toast.error(t("Silakan login terlebih dahulu!", "Please login first!"));
      return;
    }
    setIsRestoring(true);
    try {
      const res = await restoreStreak(email);
      if (res.success) {
        toast.success(res.message || t("Streak berhasil dipulihkan! 🔥", "Streak restored successfully! 🔥"));
        setStreakCount(res.data.current_streak || res.data.streakCount);
        setStreakActive(true);
        setLostStreak(0);
        setRestoreCount(res.data.restore_count);
      } else {
        toast.error(res.error || t("Gagal memulihkan streak", "Failed to restore streak"));
      }
    } catch (err: any) {
      toast.error(err.message || t("Terjadi kesalahan jaringan", "Network error occurred"));
    } finally {
      setIsRestoring(false);
    }
  };

  const handleCloseCelebration = () => {
    setShowCelebration(false);
  };

  const dailyQuotes = React.useMemo(() => [
    {
      id: "Setiap koin yang kamu simpan hari ini adalah pondasi kebebasan finansialmu di masa depan. Selangkah demi selangkah menuju impian!",
      en: "Every coin you save today is the foundation of your financial freedom in the future. Step by step toward your dreams!"
    },
    {
      id: "Jangan habiskan sisa uang setelah belanja, tapi belanjakan sisa uang setelah menabung. Kebiasaan kecil melahirkan hasil besar!",
      en: "Do not save what is left after spending, but spend what is left after saving. Small habits breed great results!"
    },
    {
      id: "Investasi terbaik adalah investasi pada diri sendiri dan masa depan finansialmu. Tetap bijak dalam setiap keputusan belanja!",
      en: "The best investment is in yourself and your financial future. Stay wise in every spending decision!"
    },
    {
      id: "Kedisiplinan finansial mengalahkan impulsivitas sesaat. Mari kendalikan anggaranmu dan jadilah tuan atas keuanganmu sendiri!",
      en: "Financial discipline beats momentary impulsiveness. Let's control your budget and be the master of your own money!"
    },
    {
      id: "Ingat, kemakmuran tidak diukur dari seberapa banyak kamu membelanjakan, melainkan seberapa banyak kamu mengamankan.",
      en: "Remember, prosperity is not measured by how much you spend, but by how much you secure."
    },
    {
      id: "Mulailah hari ini dengan komitmen baru: kurangi pengeluaran yang tak perlu dan tingkatkan kantong tabunganmu!",
      en: "Start today with a new commitment: cut unnecessary expenses and boost your savings pockets!"
    },
    {
      id: "Uang adalah alat yang luar biasa jika kamu yang mengendalikannya. Rencanakan pengeluaranmu dan capai tujuan hidupmu!",
      en: "Money is an incredible tool if you control it. Plan your spending and achieve your life goals!"
    }
  ], []);

  const currentDailyQuote = React.useMemo(() => {
    const day = new Date().getDate();
    const index = day % dailyQuotes.length;
    return dailyQuotes[index];
  }, [dailyQuotes]);

  const [aiInsight, setAiInsight] = React.useState<string>(
    "Menganalisa dompetmu...",
  );
  const [isChatOpen, setIsChatOpen] = React.useState(false);
  const [chatInput, setChatInput] = React.useState("");
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [isTyping, setIsTyping] = React.useState(false);

  const [isListening, setIsListening] = React.useState(false);
  const [speakingMsgIndex, setSpeakingMsgIndex] = React.useState<number | null>(null);
  const [isVoiceInteraction, setIsVoiceInteraction] = React.useState(false);
  const recognitionRef = React.useRef<any>(null);

  React.useEffect(() => {
    if (isChatOpen && messages.length === 0) {
      const welcome = language === "id"
        ? `Halo ${userName}! 👋 Aku Asisten AI MOODUIT. Kamu bisa tanya kondisi keuangan, minta edit/hapus catatan, atau langsung catat beberapa transaksi sekaligus (misal: 'Beli kopi 25rb & bensin 30rb tadi siang')! 🎙️`
        : `Hello ${userName}! 👋 I'm MOODUIT AI Advisor. Ask about your finances, edit/delete entries, or log multiple transactions at once (e.g., 'Coffee 25k and gas 30k today')! 🎙️`;
      setMessages([{ text: welcome, isAi: true }]);
    }
  }, [isChatOpen, messages.length, language, userName]);

  React.useEffect(() => {
    const consumePendingPrompt = (incoming?: string) => {
      try {
        const prompt = incoming || sessionStorage.getItem("mooduit_pending_chat_prompt");
        if (prompt) {
          sessionStorage.removeItem("mooduit_pending_chat_prompt");
          setIsChatOpen(true);
          setChatInput(prompt);
        }
      } catch {}
    };
    consumePendingPrompt();
    const handleOpenEvent = (e: any) => consumePendingPrompt(e?.detail?.prompt);
    window.addEventListener("mooduit:openAiChat", handleOpenEvent);
    return () => window.removeEventListener("mooduit:openAiChat", handleOpenEvent);
  }, []);

  const toggleListening = () => {
    if (isListening) {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (_) {}
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error(
        language === "id"
          ? "Fitur input suara tidak didukung di browser ini. Gunakan Chrome, Edge, atau Safari!"
          : "Speech recognition is not supported in this browser."
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = language === "id" ? "id-ID" : "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          setChatInput((prev) => (prev ? prev + " " + transcript : transcript));
          setIsVoiceInteraction(true); 
          toast.success(
            language === "id" ? "Suara berhasil ditranskrip! 🎙️" : "Voice transcribed! 🎙️"
          );
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
        if (event.error !== "no-speech") {
          toast.error(
            language === "id"
              ? "Gagal merekam suara. Pastikan izin mikrofon telah aktif!"
              : "Failed to record voice. Check microphone permissions."
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e: any) {
      console.error("SpeechRecognition error:", e);
      setIsListening(false);
      toast.error(
        language === "id"
          ? "Tidak dapat mengakses mikrofon!"
          : "Cannot access microphone!"
      );
    }
  };

  const speakMessage = (text: string, index: number) => {
    if (!("speechSynthesis" in window)) {
      toast.error(
        language === "id"
          ? "Browser Anda tidak mendukung fitur pembaca suara (Text-to-Speech)."
          : "Your browser does not support Text-to-Speech."
      );
      return;
    }

    if (speakingMsgIndex === index) {
      window.speechSynthesis.cancel();
      setSpeakingMsgIndex(null);
      return;
    }

    window.speechSynthesis.cancel();
    setSpeakingMsgIndex(index);

    const cleanText = text
      .replace(/<[^>]*>/g, "")
      .replace(/\*+/g, "")
      .replace(/#+/g, "")
      .replace(/`+/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .trim();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = language === "id" ? "id-ID" : "en-US";
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    try {
      const voices = window.speechSynthesis.getVoices();
      const idVoice = voices.find(
        (v) => v.lang.toLowerCase().includes("id") || v.lang.toLowerCase().includes("indonesia")
      );
      if (idVoice) utterance.voice = idVoice;
    } catch (_) {}

    utterance.onend = () => {
      setSpeakingMsgIndex(null);
    };

    utterance.onerror = () => {
      setSpeakingMsgIndex(null);
    };

    window.speechSynthesis.speak(utterance);
  };

  const [wishlist, setWishlist] = React.useState<any[]>([]);
  const [targetImpian, setTargetImpian] = React.useState<any[]>([]);
  const [isTargetModalOpen, setIsTargetModalOpen] = React.useState(false);
  const [newTargetName, setNewTargetName] = React.useState("");
  const [newTargetPrice, setNewTargetPrice] = React.useState("");
  
  const [isCelebrationOpen, setIsCelebrationOpen] = React.useState(false);
  const [selectedTargetForCelebration, setSelectedTargetForCelebration] = React.useState<any>(null);
  const [isCompletingTarget, setIsCompletingTarget] = React.useState(false);

  const [isNyicilModalOpen, setIsNyicilModalOpen] = React.useState(false);
  const [selectedTargetForNyicil, setSelectedTargetForNyicil] = React.useState<any>(null);
  const [nyicilNominal, setNyicilNominal] = React.useState("");
  const [isSavingInstallment, setIsSavingInstallment] = React.useState(false);

  const [localTransactions, setLocalTransactions] = React.useState<any[]>([]);
  const transactions =
    propsTransactions !== undefined ? propsTransactions : localTransactions;
  const setTransactions =
    propsSetTransactions !== undefined
      ? propsSetTransactions
      : setLocalTransactions;

  const cycleTransactions = React.useMemo(
    () => filterTransactionsByCycle(transactions, monthlyResetSettings),
    [transactions, monthlyResetSettings],
  );
  const totalPemasukan = React.useMemo(
    () =>
      cycleTransactions
        .filter((tx) => tx.jenis === "pemasukan")
        .reduce((acc, tx) => acc + (Number(tx.nominal) || 0), 0),
    [cycleTransactions],
  );
  const totalPengeluaran = React.useMemo(
    () =>
      cycleTransactions
        .filter((tx) => tx.jenis === "pengeluaran")
        .reduce((acc, tx) => acc + (Number(tx.nominal) || 0), 0),
    [cycleTransactions],
  );
  const totalSaldoDompet = React.useMemo(
    () =>
      activeWallets.reduce(
        (sum, wallet) =>
          sum +
          computeWalletBalance(
            wallet,
            transactions,
            activeTransfers,
            activePocketMovements,
            false,
          ),
        0,
      ),
    [activeWallets, transactions, activeTransfers, activePocketMovements],
  );
  const totalSaldoKantong = React.useMemo(
    () =>
      activePockets.reduce(
        (sum, pocket) => sum + (Number(pocket.balance) || 0),
        0,
      ),
    [activePockets],
  );
  // Catatan Utang / Kewajiban state & handlers
  const [debts, setDebts] = React.useState<DebtItem[]>(() => {
    const email = typeof window !== "undefined" ? localStorage.getItem("userEmail") || "" : "";
    return email ? loadLocalDebts(email) : [];
  });
  const [isDebtModalOpen, setIsDebtModalOpen] = React.useState(false);
  const [editingDebt, setEditingDebt] = React.useState<DebtItem | null>(null);
  const [debtFormName, setDebtFormName] = React.useState("");
  const [debtFormAmount, setDebtFormAmount] = React.useState("");
  const [debtFormRemaining, setDebtFormRemaining] = React.useState("");
  const [debtFormNote, setDebtFormNote] = React.useState("");
  const [debtFormDueDate, setDebtFormDueDate] = React.useState("");
  const [isSavingDebt, setIsSavingDebt] = React.useState(false);

  const [payDebtModal, setPayDebtModal] = React.useState<{ open: boolean; debt: DebtItem | null }>({ open: false, debt: null });
  const [payDebtAmount, setPayDebtAmount] = React.useState("");
  const [payDebtWalletId, setPayDebtWalletId] = React.useState("");
  const [isPayingDebt, setIsPayingDebt] = React.useState(false);

  const [quickInputText, setQuickInputText] = React.useState("");
  const [isQuickInputSubmitting, setIsQuickInputSubmitting] = React.useState(false);

  const loadDebtsLocal = React.useCallback(async () => {
    const email = localStorage.getItem("userEmail") || "";
    if (!email) return;
    try {
      const list = await fetchDebtsAPI(email);
      setDebts(list);
    } catch {
      // keep cached list if offline
    }
  }, []);

  React.useEffect(() => {
    loadDebtsLocal();
  }, [loadDebtsLocal]);

  const openAddDebtModal = () => {
    setEditingDebt(null);
    setDebtFormName("");
    setDebtFormAmount("");
    setDebtFormRemaining("");
    setDebtFormNote("");
    setDebtFormDueDate("");
    setIsDebtModalOpen(true);
  };

  const openEditDebtModal = (debt: DebtItem) => {
    setEditingDebt(debt);
    setDebtFormName(debt.name);
    setDebtFormAmount(debt.total_amount > 0 ? debt.total_amount.toLocaleString("id-ID") : "0");
    setDebtFormRemaining(debt.remaining_amount > 0 ? debt.remaining_amount.toLocaleString("id-ID") : "0");
    setDebtFormNote(debt.note || "");
    setDebtFormDueDate(debt.due_date || "");
    setIsDebtModalOpen(true);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return toast.error(t("Silakan login terlebih dahulu.", "Please login first."));
    const cleanName = debtFormName.trim();
    const totalAmt = Number(debtFormAmount.replace(/\D/g, "")) || 0;
    const remAmt = editingDebt
      ? Number(debtFormRemaining.replace(/\D/g, "")) || 0
      : totalAmt;
    if (!cleanName) return toast.error(t("Nama pemberi/keperluan utang wajib diisi.", "Debt name is required."));
    if (totalAmt <= 0) return toast.error(t("Nominal utang harus lebih dari 0.", "Debt amount must be greater than 0."));

    setIsSavingDebt(true);
    try {
      const res = editingDebt
        ? await updateDebtAPI(editingDebt.id, {
            user_email: userEmail,
            name: cleanName,
            total_amount: totalAmt,
            remaining_amount: Math.min(remAmt, totalAmt > 0 ? totalAmt : remAmt),
            note: debtFormNote.trim(),
            due_date: debtFormDueDate.trim(),
          })
        : await createDebtAPI({
            user_email: userEmail,
            name: cleanName,
            total_amount: totalAmt,
            remaining_amount: totalAmt,
            note: debtFormNote.trim(),
            due_date: debtFormDueDate.trim(),
          });
      if (!res.success) {
        toast.error(res.error || t("Gagal menyimpan catatan utang.", "Failed to save debt."));
        return;
      }
      await loadDebtsLocal();
      toast.success(editingDebt ? t("Catatan utang diperbarui.", "Debt updated.") : t("Catatan utang ditambahkan.", "Debt added."));
      setIsDebtModalOpen(false);
    } finally {
      setIsSavingDebt(false);
    }
  };

  const handleDeleteDebt = async () => {
    if (!editingDebt) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    setIsSavingDebt(true);
    try {
      const res = await deleteDebtAPI(editingDebt.id, userEmail);
      if (!res.success) {
        toast.error(res.error || t("Gagal menghapus utang.", "Failed to delete debt."));
        return;
      }
      setDebts((prev) => prev.filter((d) => d.id !== editingDebt.id));
      await loadDebtsLocal();
      toast.success(t("Catatan utang dihapus.", "Debt deleted."));
      setIsDebtModalOpen(false);
    } finally {
      setIsSavingDebt(false);
    }
  };

  const openPayDebtModal = (debt: DebtItem) => {
    setPayDebtModal({ open: true, debt });
    setPayDebtAmount(debt.remaining_amount > 0 ? debt.remaining_amount.toLocaleString("id-ID") : "");
    setPayDebtWalletId(activeWallets[0]?.id || "");
  };

  const handlePayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebtModal.debt) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) return;
    const amt = Number(payDebtAmount.replace(/\D/g, "")) || 0;
    if (amt <= 0) return toast.error(t("Masukkan nominal cicilan yang valid.", "Enter a valid payment amount."));

    setIsPayingDebt(true);
    try {
      const now = new Date();
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const res = await payDebtAPI(payDebtModal.debt.id, {
        user_email: userEmail,
        amount: amt,
        wallet_id: payDebtWalletId || null,
        clientLocalDate: localDate,
      });
      if (!res.success) {
        toast.error(res.error || t("Gagal mencicil utang.", "Failed to pay debt."));
        return;
      }
      await loadDebtsLocal();
      if (onRefreshTransactions) await onRefreshTransactions();
      if (onRefreshWallets) await onRefreshWallets();
      else await loadWalletsLocal();
      toast.success(
        t(
          `Cicilan Rp ${amt.toLocaleString("id-ID")} berhasil dicatat!`,
          `Payment of Rp ${amt.toLocaleString("id-ID")} recorded!`,
        ),
      );
      setPayDebtModal({ open: false, debt: null });
    } finally {
      setIsPayingDebt(false);
    }
  };

  const handleQuickInputSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInputText.trim();
    if (!text || isQuickInputSubmitting) return;
    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login terlebih dahulu.", "Please login first."));
      return;
    }

    setIsQuickInputSubmitting(true);
    try {
      const now = new Date();
      const clientLocalDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "user-email": userEmail },
        body: JSON.stringify({
          user_email: userEmail,
          clientLocalDate,
          language,
          messages: [{ text, isAi: false }],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || t("Gagal memproses catatan cepat.", "Failed to process quick note."));
        return;
      }
      setQuickInputText("");
      const qpApprovals: PendingApprovalItem[] = Array.isArray(data?.pendingApprovals)
        ? data.pendingApprovals.map((a: any) => ({
            id: a.id || `appr_${Date.now()}`,
            callId: a.callId,
            toolName: a.toolName,
            args: a.args || {},
            title: String(a.title || t("Konfirmasi Perubahan", "Confirm Change")),
            description: String(a.description || ""),
            details: Array.isArray(a.details) ? a.details : [],
            isDestructive: Boolean(a.isDestructive),
            status: "pending" as const,
            isProcessing: false,
            undone: false,
            isUndoing: false,
          }))
        : [];
      const qpBulk: PendingBulkActionItem[] = Array.isArray(data?.pendingBulkActions)
        ? data.pendingBulkActions.map((b: any) => ({
            id: b.id,
            title: String(b.title || t("Konfirmasi Reset Total?", "Confirm Full Reset?")),
            description: String(b.description || ""),
            payload: b.payload || {},
            status: "pending" as const,
            isProcessing: false,
            undone: false,
            isUndoing: false,
          }))
        : [];

      if (qpApprovals.length > 0 || qpBulk.length > 0) {
        setIsChatOpen(true);
        setMessages((prev) => [
          ...prev,
          { text, isAi: false },
          {
            text:
              String(data?.reply || data?.text || "").trim() ||
              t(
                "Siap diterapkan. Silakan periksa rincian di bawah, lalu pilih **Iya** untuk menyimpan atau **Tidak** untuk membatalkan.",
                "Ready to apply. Please review below and tap **Iya** to save or **Tidak** to cancel.",
              ),
            isAi: true,
            isNew: true,
            pendingApprovals: qpApprovals,
            pendingBulkActions: qpBulk,
          },
        ]);
        toast(t("Perlu persetujuanmu di panel AI Advisor.", "Waiting for your approval in AI Advisor."));
        return;
      }

      await loadDebtsLocal();
      if (onRefreshTransactions) await onRefreshTransactions();
      if (onRefreshWallets) await onRefreshWallets();
      else await loadWalletsLocal();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("walletsUpdated"));
        window.dispatchEvent(new Event("debtsUpdated"));
      }
      const cleanReply = String(data?.reply || data?.text || t("Berhasil dicatat!", "Recorded!"))
        .replace(/\*\*/g, "")
        .replace(/\s+/g, " ")
        .trim();
      toast.success(cleanReply.length > 110 ? `${cleanReply.slice(0, 107)}...` : cleanReply);
    } catch {
      toast.error(t("Koneksi gagal saat mencatat cepat.", "Connection failed while saving quick note."));
    } finally {
      setIsQuickInputSubmitting(false);
    }
  };

  const totalSisaUtang = React.useMemo(
    () => debts.reduce((sum, d) => sum + Math.max(0, Number(d.remaining_amount) || 0), 0),
    [debts],
  );
  const unassignedNetBalance = React.useMemo(
    () =>
      computeUnassignedNetBalance(
        transactions,
        activeWallets,
        activePockets,
        activePocketMovements,
      ),
    [transactions, activeWallets, activePockets, activePocketMovements],
  );
  const hasWalletsOrPockets =
    activeWallets.length > 0 || activePockets.length > 0;
  const totalSaldo = totalSaldoDompet + totalSaldoKantong + unassignedNetBalance - totalSisaUtang;

  React.useEffect(() => {
    if (isCelebrationOpen || selectedTargetForCelebration) return;

    const completedTarget = targetImpian.find((target) => {
      const targetPrice = getDreamTargetPrice(target);
      return targetPrice > 0 && getDreamTargetCollected(target, transactions) >= targetPrice;
    });

    if (completedTarget) {
      setSelectedTargetForCelebration(completedTarget);
      setIsCelebrationOpen(true);
    }
  }, [targetImpian, transactions, isCelebrationOpen, selectedTargetForCelebration]);

  const handleCompleteTarget = async () => {
    if (!selectedTargetForCelebration) return;
    const target = selectedTargetForCelebration;
    const targetId = String(target.id);
    const updatedWishlist = wishlist.filter((item) => String(item.id) !== targetId);
    const userEmail = localStorage.getItem("userEmail") || "";

    setIsCompletingTarget(true);
    try {
      if (userEmail) {
        const { deleteGoal } = await import("../utils/api");
        const isDeleted = await deleteGoal(userEmail, targetId);
        if (!isDeleted) {
          toast.error(
            t(
              "Target belum berhasil dipindahkan dari daftar. Coba tekan tombol sekali lagi.",
              "The target could not be removed yet. Please try the button again.",
            ),
          );
          return;
        }
      }

      setWishlist(updatedWishlist);
      setTargetImpian(updatedWishlist);
      setIsCelebrationOpen(false);
      setSelectedTargetForCelebration(null);

      toast.success(
        t(
          "Target selesai dan sudah dipindahkan dari daftar. Transaksi tetap tersimpan di Riwayat. 🎉",
          "Target completed and removed from the list. The transaction remains in History. 🎉",
        ),
      );
    } catch (error) {
      console.error("Failed to complete dream target:", error);
      toast.error(t("Target gagal diselesaikan. Coba lagi.", "Target could not be completed. Please try again."));
    } finally {
      setIsCompletingTarget(false);
    }
  };

  const handleSetorNyicil = async () => {
    if (isSavingInstallment) return;
    if (!selectedTargetForNyicil) return;
    const cleanAmount = Number(nyicilNominal.replace(/\D/g, ""));
    const isId = language === "id";

    if (!cleanAmount || cleanAmount <= 0) {
      toast.error(isId ? "Masukkan nominal cicilan yang valid!" : "Enter a valid installment amount!");
      return;
    }

    const targetName = getDreamTargetName(selectedTargetForNyicil);
    const targetPrice = getDreamTargetPrice(selectedTargetForNyicil);
    const collectedBefore = getDreamTargetCollected(selectedTargetForNyicil, transactions);
    const remainingAmount = Math.max(0, targetPrice - collectedBefore);

    if (targetPrice <= 0) {
      toast.error(isId ? "Harga target tidak valid. Silakan edit target terlebih dahulu." : "The target price is invalid. Please edit it first.");
      return;
    }

    if (remainingAmount === 0) {
      setIsNyicilModalOpen(false);
      setSelectedTargetForCelebration(selectedTargetForNyicil);
      setIsCelebrationOpen(true);
      return;
    }

    if (cleanAmount > remainingAmount) {
      toast.error(
        isId
          ? `Cicilan maksimal Rp ${remainingAmount.toLocaleString("id-ID")} sesuai sisa target.`
          : `The maximum installment is Rp ${remainingAmount.toLocaleString("id-ID")}, matching the remaining target.`,
      );
      return;
    }

    if (totalSaldo < cleanAmount) {
      toast.error(isId ? "Saldo kas tidak cukup untuk alokasi cicilan ini!" : "Insufficient cash balance for this installment!");
      return;
    }

    const newTx = {
      id: "nyicil_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      nominal: cleanAmount,
      jenis: "pengeluaran" as const,
      kategori: "Target Impian",
      catatan: `Cicilan Impian: ${targetName}`,
      tanggal: getDeviceLocalDate(),
      icon: "🎯"
    };

    setIsSavingInstallment(true);
    try {
      if (propsSetTransactions && typeof propsSetTransactions === "function") {
        const { insertTransaction } = await import("../utils/api");
        const user_email = localStorage.getItem("userEmail") || "";
        const insertedTx = await insertTransaction(newTx, user_email);
        propsSetTransactions(prev => [insertedTx, ...prev]);
        if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
          (window as any).triggerTransactionSuccess(insertedTx.currentStreak, insertedTx.streakIncreasedToday, {
            type: 'expense',
            amount: cleanAmount,
            category: 'Target Impian'
          });
        }
      } else {
        setLocalTransactions(prev => [newTx, ...prev]);
        if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
          (window as any).triggerTransactionSuccess(undefined, undefined, {
            type: 'expense',
            amount: cleanAmount,
            category: 'Target Impian'
          });
        }
      }
    } catch (err) {
      console.error("Failed to insert nyicil transaction:", err);
      toast.error(isId ? "Cicilan gagal disimpan. Silakan coba lagi." : "The installment could not be saved. Please try again.");
      return;
    } finally {
      setIsSavingInstallment(false);
    }

    setIsNyicilModalOpen(false);
    setSelectedTargetForNyicil(null);
    setNyicilNominal("");

    const collectedAfter = collectedBefore + cleanAmount;
    if (collectedAfter >= targetPrice) {
      setSelectedTargetForCelebration(selectedTargetForNyicil);
      setIsCelebrationOpen(true);
      return;
    }

    toast.success(
      isId
        ? `Berhasil menyisihkan Rp ${cleanAmount.toLocaleString("id-ID")} untuk ${targetName}. Sisa target Rp ${(targetPrice - collectedAfter).toLocaleString("id-ID")}! 🚀`
        : `Successfully saved Rp ${cleanAmount.toLocaleString("id-ID")} for ${targetName}. Rp ${(targetPrice - collectedAfter).toLocaleString("id-ID")} remaining! 🚀`,
    );
  };

  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [editTargetId, setEditTargetId] = React.useState<string | null>(null);
  const [editNama, setEditNama] = React.useState("");
  const [editHarga, setEditHarga] = React.useState("");
  const [targetToDelete, setTargetToDelete] = React.useState<any | null>(null);
  const [isDeletingTarget, setIsDeletingTarget] = React.useState(false);
  const chatScrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isChatOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [messages, isTyping, isChatOpen]);

  const getDefaultDesktopChatBox = React.useCallback(() => {
    if (typeof window === "undefined") {
      return { width: 460, height: 680, x: 24, y: 24 };
    }
    const DEFAULT_WIDTH = Math.min(460, window.innerWidth - 48);
    const DEFAULT_HEIGHT = Math.min(680, window.innerHeight - 110);
    const width = Math.max(Math.min(420, window.innerWidth - 24), DEFAULT_WIDTH);
    const height = Math.max(Math.min(580, window.innerHeight - 24), DEFAULT_HEIGHT);
    const x = Math.max(24, window.innerWidth - width - 32);
    const y = Math.max(24, window.innerHeight - height - 88);
    return { width, height, x, y };
  }, []);

  // 8-way desktop resize & drag state for floating MOODUIT AI Advisor panel
  const [chatBox, setChatBox] = React.useState<{
    width: number;
    height: number;
    x: number;
    y: number;
  }>(() => {
    if (typeof window === "undefined") {
      return { width: 460, height: 680, x: 24, y: 24 };
    }
    const DEFAULT_WIDTH = Math.min(460, window.innerWidth - 48);
    const DEFAULT_HEIGHT = Math.min(680, window.innerHeight - 110);
    const width = Math.max(Math.min(420, window.innerWidth - 24), DEFAULT_WIDTH);
    const height = Math.max(Math.min(580, window.innerHeight - 24), DEFAULT_HEIGHT);
    const x = Math.max(24, window.innerWidth - width - 32);
    const y = Math.max(24, window.innerHeight - height - 88);
    return { width, height, x, y };
  });

  // Always reset to spacious standard desktop size (460x680) whenever popup opens
  React.useEffect(() => {
    if (isChatOpen && typeof window !== "undefined" && window.innerWidth >= 768) {
      setChatBox(getDefaultDesktopChatBox());
    }
  }, [isChatOpen, getDefaultDesktopChatBox]);

  const chatResizeRef = React.useRef<{
    dir: string;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startPosX: number;
    startPosY: number;
  } | null>(null);

  const clampChatBox = React.useCallback(
    (next: { width: number; height: number; x: number; y: number }) => {
      if (typeof window === "undefined") return next;
      const minW = Math.min(420, window.innerWidth - 16);
      const maxW = Math.max(minW, Math.floor(window.innerWidth * 0.92));
      const minH = Math.min(580, window.innerHeight - 16);
      const maxH = Math.max(minH, Math.floor(window.innerHeight * 0.88));
      const width = Math.min(maxW, Math.max(minW, next.width));
      const height = Math.min(maxH, Math.max(minH, next.height));
      const maxX = Math.max(8, window.innerWidth - width - 8);
      const maxY = Math.max(8, window.innerHeight - height - 8);
      const x = Math.min(maxX, Math.max(8, next.x));
      const y = Math.min(maxY, Math.max(8, next.y));
      return { width, height, x, y };
    },
    [],
  );

  React.useEffect(() => {
    const handleWinResize = () => {
      setChatBox((prev) => clampChatBox(prev));
    };
    window.addEventListener("resize", handleWinResize);
    return () => window.removeEventListener("resize", handleWinResize);
  }, [clampChatBox]);

  const startChatResize = React.useCallback(
    (dir: string) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (typeof window !== "undefined" && window.innerWidth < 768) return;
      e.preventDefault();
      e.stopPropagation();
      chatResizeRef.current = {
        dir,
        startX: e.clientX,
        startY: e.clientY,
        startWidth: chatBox.width,
        startHeight: chatBox.height,
        startPosX: chatBox.x,
        startPosY: chatBox.y,
      };
      const onPointerMove = (ev: PointerEvent) => {
        const state = chatResizeRef.current;
        if (!state) return;
        const dx = ev.clientX - state.startX;
        const dy = ev.clientY - state.startY;
        const minW = Math.min(420, window.innerWidth - 16);
        const maxW = Math.max(minW, Math.floor(window.innerWidth * 0.92));
        const minH = Math.min(580, window.innerHeight - 16);
        const maxH = Math.max(minH, Math.floor(window.innerHeight * 0.88));

        let nextW = state.startWidth;
        let nextH = state.startHeight;
        let nextX = state.startPosX;
        let nextY = state.startPosY;

        if (state.dir.includes("w")) {
          const rightEdge = state.startPosX + state.startWidth;
          const maxGrowW = Math.min(maxW, rightEdge - 8);
          nextW = Math.min(maxGrowW, Math.max(minW, state.startWidth - dx));
          nextX = rightEdge - nextW;
        }
        if (state.dir.includes("e")) {
          const maxGrowE = Math.min(maxW, window.innerWidth - state.startPosX - 8);
          nextW = Math.min(maxGrowE, Math.max(minW, state.startWidth + dx));
        }
        if (state.dir.includes("n")) {
          const bottomEdge = state.startPosY + state.startHeight;
          const maxGrowN = Math.min(maxH, bottomEdge - 8);
          nextH = Math.min(maxGrowN, Math.max(minH, state.startHeight - dy));
          nextY = bottomEdge - nextH;
        }
        if (state.dir.includes("s")) {
          const maxGrowS = Math.min(maxH, window.innerHeight - state.startPosY - 8);
          nextH = Math.min(maxGrowS, Math.max(minH, state.startHeight + dy));
        }

        setChatBox(
          clampChatBox({ width: nextW, height: nextH, x: nextX, y: nextY }),
        );
      };
      const onPointerUp = () => {
        chatResizeRef.current = null;
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
      };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [chatBox, clampChatBox],
  );

  const chatDragRef = React.useRef<{
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
  } | null>(null);

  const startChatDrag = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (typeof window !== "undefined" && window.innerWidth < 768) return;
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          "button, input, textarea, select, a, label, [contenteditable='true'], [data-no-drag='true']",
        )
      ) {
        return;
      }
      e.preventDefault();
      chatDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startPosX: chatBox.x,
        startPosY: chatBox.y,
      };
      const onPointerMove = (ev: PointerEvent) => {
        const state = chatDragRef.current;
        if (!state) return;
        const dx = ev.clientX - state.startX;
        const dy = ev.clientY - state.startY;
        const nextX = state.startPosX + dx;
        const nextY = state.startPosY + dy;
        setChatBox((prev) =>
          clampChatBox({
            width: prev.width,
            height: prev.height,
            x: nextX,
            y: nextY,
          }),
        );
      };
      const onPointerUp = () => {
        chatDragRef.current = null;
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
      };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [chatBox.x, chatBox.y, clampChatBox],
  );

  const savingsPockets = React.useMemo(() => {
    let darurat = 0;
    let investasi = 0;
    let tabungan = 0;

    transactions.forEach((tx) => {
      const note = String(tx.catatan || tx.description || "").toLowerCase();
      if (
        note === "alokasi dana darurat" || 
        note.includes("alokasi kantong dana darurat") || 
        note.includes("emergency fund")
      ) {
        darurat += (Number(tx.nominal || tx.amount) || 0);
      } else if (
        note === "alokasi investasi" || 
        note.includes("alokasi kantong investasi") || 
        note.includes("investment")
      ) {
        investasi += (Number(tx.nominal || tx.amount) || 0);
      } else if (
        note === "alokasi tabungan" || 
        note.includes("alokasi kantong tabungan") || 
        note.includes("alokasi kantong goal savings") || 
        note.includes("savings")
      ) {
        tabungan += (Number(tx.nominal || tx.amount) || 0);
      }
    });

    return { darurat, investasi, tabungan };
  }, [transactions]);

  const [pocketInputs, setPocketInputs] = React.useState<{ [key: string]: string }>({
    darurat: "",
    investasi: "",
    tabungan: "",
  });

  const [showCustomInput, setShowCustomInput] = React.useState<{ [key: string]: boolean }>({
    darurat: false,
    investasi: false,
    tabungan: false,
  });

  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const isDragging = React.useRef(false);
  const dragStart = React.useRef({ x: 0, y: 0 });
  const startCoords = React.useRef({ x: 0, y: 0 });
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 992);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const handleAlokasiTabungan = async (jenisKantong: "darurat" | "investasi" | "tabungan", nominal: number) => {
    const isId = language === "id";
    if (nominal <= 0 || isNaN(nominal)) {
      toast.error(isId ? "Masukkan nominal yang valid!" : "Enter a valid amount!");
      return;
    }
    if (totalSaldo < nominal) {
      toast.error(isId ? "Saldo kas tidak cukup untuk dialokasikan!" : "Insufficient cash balance for allocation!");
      return;
    }

    let deskripsi = "";
    if (jenisKantong === 'darurat') deskripsi = "Alokasi Dana Darurat";
    if (jenisKantong === 'investasi') deskripsi = "Alokasi Investasi";
    if (jenisKantong === 'tabungan') deskripsi = "Alokasi Tabungan";

    const newTx = {
      id: "pocket_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      nominal: nominal,
      jenis: "pengeluaran" as const,
      kategori: 'Tabungan',
      catatan: deskripsi,
      tanggal: getDeviceLocalDate()
    };

    try {
      if (propsSetTransactions && typeof propsSetTransactions === "function") {
        const { insertTransaction } = await import("../utils/api");
        const user_email = localStorage.getItem("userEmail") || "";
        const insertedTx = await insertTransaction(newTx, user_email);
        propsSetTransactions(prev => [insertedTx, ...prev]);
      } else {
        setLocalTransactions(prev => [newTx, ...prev]);
      }
    } catch (err) {
      console.error("Failed to insert pocket transaction:", err);
      setLocalTransactions(prev => [newTx, ...prev]);
    }

    toast.success(isId
      ? `Berhasil mengalokasikan Rp ${nominal.toLocaleString('id-ID')} ke kantong ${deskripsi}!`
      : `Successfully allocated Rp ${nominal.toLocaleString('id-ID')} to ${jenisKantong} pocket!`
    );
  };

  const renderQuickAllocate = (key: "darurat" | "investasi" | "tabungan") => {
    const customActive = showCustomInput[key] || false;
    const inputValue = pocketInputs[key] || "";

    const handlePreset = (val: number) => {
      handleAlokasiTabungan(key, val);
    };

    const handleCustomSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const cleanNum = Number(inputValue.replace(/\D/g, ""));
      if (!cleanNum || cleanNum <= 0) {
        toast.error(language === "id" ? "Masukkan nominal yang valid!" : "Enter a valid amount!");
        return;
      }
      handleAlokasiTabungan(key, cleanNum);
      setPocketInputs(prev => ({ ...prev, [key]: "" }));
      setShowCustomInput(prev => ({ ...prev, [key]: false }));
    };

    return (
      <div className="mt-2">
        <div className="text-xs sm:text-sm text-muted font-bold mb-2">
          🚀 {t("Alokasi Cepat", "Quick Allocate")}
        </div>
        <div className="d-flex flex-wrap gap-1.5 mb-2">
          <button
            type="button"
            className="btn btn-sm py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-primary-mooduit rounded-full border-0 font-bold text-xs sm:text-sm cursor-pointer transition-all"
            onClick={() => handlePreset(25000)}
          >
            +25k
          </button>
          <button
            type="button"
            className="btn btn-sm py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-primary-mooduit rounded-full border-0 font-bold text-xs sm:text-sm cursor-pointer transition-all"
            onClick={() => handlePreset(100000)}
          >
            +100k
          </button>
          <button
            type="button"
            className="btn btn-sm py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-primary-mooduit rounded-full border-0 font-bold text-xs sm:text-sm cursor-pointer transition-all"
            onClick={() => handlePreset(250000)}
          >
            +250k
          </button>
          <button
            type="button"
            className="btn btn-sm py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-primary-mooduit rounded-full border-0 font-bold text-xs sm:text-sm cursor-pointer transition-all"
            style={{ backgroundColor: customActive ? "#112F58" : "", color: customActive ? "#ffffff" : "" }}
            onClick={() => setShowCustomInput(prev => ({ ...prev, [key]: !prev[key] }))}
          >
            {customActive ? "×" : "+Custom"}
          </button>
        </div>

        <AnimatePresence>
          {customActive && (
            <motion.form
              onSubmit={handleCustomSubmit}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden mt-2"
            >
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-slate-100 dark:bg-slate-800 text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 text-xs sm:text-sm font-bold">Rp</span>
                <input
                  type="text"
                  className="form-control text-xs sm:text-sm bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 font-semibold"
                  placeholder={t("Nominal", "Amount")}
                  value={inputValue}
                  onChange={(e) => {
                    const formatted = formatInput(e.target.value);
                    setPocketInputs(prev => ({ ...prev, [key]: formatted }));
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-sm bg-[#112F58] text-white text-xs sm:text-sm font-bold px-3 border-0"
                  style={{ borderRadius: "0 8px 8px 0" }}
                >
                  {t("Kirim", "Send")}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    isDragging.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}
    const clientX = e.clientX;
    const clientY = e.clientY;
    dragStart.current = { x: clientX - pos.x, y: clientY - pos.y };
    startCoords.current = { x: clientX, y: clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDragging.current) return;
    const clientX = e.clientX;
    const clientY = e.clientY;

    const rawX = clientX - dragStart.current.x;
    const rawY = clientY - dragStart.current.y;

    const buttonWidth = 56;
    const buttonHeight = 56;
    const rightOffset = 20;
    const bottomOffset = isMobile ? 85 : 20;

    const defaultLeft = window.innerWidth - rightOffset - buttonWidth;
    const defaultTop = window.innerHeight - bottomOffset - buttonHeight;

    const minLeft = 10;
    const maxLeft = window.innerWidth - buttonWidth - 10;
    const targetLeft = Math.max(minLeft, Math.min(maxLeft, defaultLeft + rawX));
    const clampedX = targetLeft - defaultLeft;

    const minTop = 10;
    const maxTop = window.innerHeight - buttonHeight - 10;
    const targetTop = Math.max(minTop, Math.min(maxTop, defaultTop + rawY));
    const clampedY = targetTop - defaultTop;

    setPos({ x: clampedX, y: clampedY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDragging.current) return;
    isDragging.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}

    const distance = Math.hypot(
      e.clientX - startCoords.current.x,
      e.clientY - startCoords.current.y,
    );
    if (distance < 6) {
      setIsChatOpen((prev) => !prev);
    }
  };

  const syncWishlistWithDb = async (updatedList: any[]) => {
    const user_email = localStorage.getItem("userEmail") || "";
    if (user_email) {
      try {
        const { syncGoals } = await import("../utils/api");
        await syncGoals(user_email, updatedList);
      } catch (err) {
        console.error("Failed to sync wishlist with DB:", err);
      }
    }
  };

  const formatInput = (val: string) => {
    const rawValue = val.replace(/\D/g, "");
    if (!rawValue) return "";
    return Number(rawValue).toLocaleString("id-ID");
  };

  const handleEditItem = (item: any) => {
    setEditTargetId(String(item.id));
    setEditNama(String(item.nama || item.name || ""));
    setEditHarga(formatInput(String(item.harga || item.price || "")));
    setIsEditModalOpen(true);
  };

  const handleUpdateItem = async () => {
    if (editTargetId === null) return;

    const cleanName = editNama.trim();
    const cleanPrice = String(editHarga).replace(/\D/g, "");
    if (!cleanName || !cleanPrice || Number(cleanPrice) <= 0) {
      toast.error(t("Nama dan harga target wajib diisi.", "Target name and price are required."));
      return;
    }

    const previousWishlist = wishlist;
    const currentItem = wishlist.find((item) => String(item.id) === editTargetId);
    if (!currentItem) {
      toast.error(t("Target tidak ditemukan. Silakan muat ulang halaman.", "Target not found. Please reload the page."));
      return;
    }

    // Keep both legacy and current field names synchronized.
    const updatedItem = {
      ...currentItem,
      name: cleanName,
      nama: cleanName,
      price: cleanPrice,
      harga: cleanPrice,
    };
    const updatedWishlist = wishlist.map((item) =>
      String(item.id) === editTargetId ? updatedItem : item,
    );

    setWishlist(updatedWishlist);
    setTargetImpian(updatedWishlist);
    setIsEditModalOpen(false);
    setEditTargetId(null);

    const userEmail = localStorage.getItem("userEmail") || "";
    if (userEmail) {
      const { updateGoal } = await import("../utils/api");
      const isSaved = await updateGoal(userEmail, updatedItem);
      if (!isSaved) {
        setWishlist(previousWishlist);
        setTargetImpian(previousWishlist);
        toast.error(t("Perubahan gagal disimpan. Coba lagi.", "Changes could not be saved. Please try again."));
        return;
      }
    }

    toast.success(t("Target impian berhasil diperbarui.", "Dream target updated successfully."));
  };

  const handleAddTarget = () => {
    if (!newTargetName || !newTargetPrice) return;
    const cleanPrice = newTargetPrice.replace(/\D/g, "");
    const newItem = {
      id: Date.now().toString(),
      name: newTargetName,
      nama: newTargetName,
      price: cleanPrice,
      harga: cleanPrice,
    };
    const updated = [...wishlist, newItem];
    setWishlist(updated);
    setTargetImpian(updated);
    syncWishlistWithDb(updated);
    setNewTargetName("");
    setNewTargetPrice("");
    setIsTargetModalOpen(false);
  };

  const handleDeleteItem = (targetId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const matched =
      targetImpian.find((item) => String(item.id) === String(targetId)) ||
      wishlist.find((item) => String(item.id) === String(targetId)) ||
      { id: targetId, nama: editNama, harga: editHarga.replace(/\D/g, "") };
    setIsEditModalOpen(false);
    setEditTargetId(null);
    setTargetToDelete(matched);
  };

  const confirmDeleteTarget = async () => {
    if (!targetToDelete || isDeletingTarget) return;
    const targetId = String(targetToDelete.id);
    const previousWishlist = wishlist;
    const previousTargets = targetImpian;

    setIsDeletingTarget(true);
    setWishlist((prev) => prev.filter((item) => String(item.id) !== targetId));
    setTargetImpian((prev) => prev.filter((item) => String(item.id) !== targetId));

    try {
      const userEmail = localStorage.getItem("userEmail") || "";
      if (userEmail) {
        const { deleteGoal } = await import("../utils/api");
        const isDeleted = await deleteGoal(userEmail, targetId);
        if (!isDeleted) {
          setWishlist(previousWishlist);
          setTargetImpian(previousTargets);
          toast.error(t("Target gagal dihapus. Coba lagi.", "Target could not be deleted. Please try again."));
          return;
        }
      }

      setTargetToDelete(null);
      toast.success(t("Target impian berhasil dihapus.", "Dream target deleted successfully."));
    } finally {
      setIsDeletingTarget(false);
    }
  };

  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    const savedName = localStorage.getItem("userName");
    if (savedName) {
      setUserName(savedName);
    }

    const user_email = localStorage.getItem("userEmail") || "";
    if (user_email) {
      setIsSyncing(true);
      import("../utils/api").then(({ fetchGoals, fetchBudgetPlan, fetchBudgetPlanCustom }) => {
        fetchGoals(user_email).then((goals) => {
          const mapped = goals.map((item: any) => ({
            ...item,
            id: item.id || Date.now().toString() + Math.random().toString(),
            nama: item.nama || item.name,
            harga: item.harga || item.price,
            name: item.name || item.nama,
            price: item.price || item.harga,
          }));
          setWishlist(mapped);
          setTargetImpian(mapped);
          setIsSyncing(false);
        }).catch((err) => {
          console.error("Error loading goals:", err);
          setIsSyncing(false);
        });

        Promise.all([
          fetchBudgetPlan(user_email),
          fetchBudgetPlanCustom(user_email)
        ]).then(([dbBudget, customBudget]) => {
          const list: any[] = [];
          if (dbBudget && dbBudget.hasilBudget) {
            list.push({
              kategori: "Kebutuhan Pokok (50%)",
              limit: dbBudget.hasilBudget.kebutuhan,
              deskripsi: "Untuk makanan, tagihan, transportasi, dan kebutuhan esensial lainnya."
            });
            list.push({
              kategori: "Jajan / Keinginan (30%)",
              limit: dbBudget.hasilBudget.keinginan,
              deskripsi: "Untuk hiburan, belanja non-primer, kopi, dan rekreasi."
            });
            list.push({
              kategori: "Tabungan / Investasi (20%)",
              limit: dbBudget.hasilBudget.tabungan,
              deskripsi: "Untuk kantong dana darurat, investasi masa depan, dan impian."
            });
          } else if (customBudget) {
            list.push({
              kategori: "Kebutuhan Pokok",
              limit: customBudget.expenses,
              deskripsi: "Anggaran kebutuhan pokok bulanan kustom."
            });
            list.push({
              kategori: "Dana Darurat Target",
              limit: customBudget.emergencyTarget,
              deskripsi: "Target dana darurat kustom (dalam bulan pengeluaran)."
            });
            list.push({
              kategori: "Tabungan Target",
              limit: customBudget.savingsTarget,
              deskripsi: "Target persentase tabungan kustom."
            });
          }
          setBudgetsData(list);
        }).catch((err) => {
          console.error("Error loading budgets for AI:", err);
        });
      });
    } else {
      setWishlist([]);
      setTargetImpian([]);
      setBudgetsData([]);
    }

    if (propsTransactions === undefined) {
      setLocalTransactions([]);
    }
  }, [propsTransactions]);

  React.useEffect(() => {
    const syncStreakWithLocalTime = () => {
      const user_email = localStorage.getItem("userEmail") || "";
      if (user_email) {
        fetchUserStreak(user_email).then((s) => {
          setStreakCount(s.streakCount);
          setStreakActive(s.streakActive);
        });
      }
    };

    syncStreakWithLocalTime();
    const streakInterval = setInterval(syncStreakWithLocalTime, 30000);
    return () => clearInterval(streakInterval);
  }, []);

  const renderMarkdown = (text: string, isAi = true) => {
    if (!text) return { __html: "" };
    const escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    const strongClass = isAi
      ? "font-semibold text-[#112F58] dark:text-white"
      : "font-semibold text-white";

    const formatInline = (lineContent: string) =>
      lineContent
        .replace(/\bRp\.?\s*\d[\d.,]*/gi, '<span class="tabular-nums font-semibold">$&</span>')
        .replace(/\*\*(.*?)\*\*/g, `<strong class="${strongClass}">$1</strong>`)
        .replace(/\*(.*?)\*/g, "<em>$1</em>");

    const lines = escaped.split(/\r?\n/);
    const htmlParts: string[] = [];
    let bulletBuffer: string[] = [];

    const flushBullets = () => {
      if (bulletBuffer.length > 0) {
        htmlParts.push(`<ul class="list-disc pl-4 space-y-1 mb-0">${bulletBuffer.join("")}</ul>`);
        bulletBuffer = [];
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        flushBullets();
        continue;
      }
      const bulletMatch = rawLine.match(/^\s*(?:[-*•])\s+(.+)$/);
      if (bulletMatch) {
        bulletBuffer.push(`<li>${formatInline(bulletMatch[1])}</li>`);
      } else {
        flushBullets();
        htmlParts.push(`<p class="mb-0">${formatInline(trimmed)}</p>`);
      }
    }
    flushBullets();

    return { __html: htmlParts.join("") };
  };

  const reloadGoalsAndBudgets = React.useCallback(async () => {
    const user_email = localStorage.getItem("userEmail") || "";
    if (!user_email) {
      setWishlist([]);
      setTargetImpian([]);
      setBudgetsData([]);
      return;
    }
    try {
      const { fetchGoals, fetchBudgetPlan, fetchBudgetPlanCustom } = await import("../utils/api");
      const [goals, dbBudget, customBudget] = await Promise.all([
        fetchGoals(user_email).catch(() => []),
        fetchBudgetPlan(user_email).catch(() => null),
        fetchBudgetPlanCustom(user_email).catch(() => null),
      ]);
      const mapped = (Array.isArray(goals) ? goals : []).map((item: any) => ({
        ...item,
        id: item.id || Date.now().toString() + Math.random().toString(),
        nama: item.nama || item.name,
        harga: item.harga || item.price,
        name: item.name || item.nama,
        price: item.price || item.harga,
      }));
      setWishlist(mapped);
      setTargetImpian(mapped);

      const list: any[] = [];
      if (dbBudget && dbBudget.hasilBudget) {
        list.push(
          {
            kategori: "Kebutuhan Pokok (50%)",
            limit: dbBudget.hasilBudget.kebutuhan,
            deskripsi: "Untuk makanan, tagihan, transportasi, dan kebutuhan esensial lainnya.",
          },
          {
            kategori: "Jajan / Keinginan (30%)",
            limit: dbBudget.hasilBudget.keinginan,
            deskripsi: "Untuk hiburan, belanja non-primer, kopi, dan rekreasi.",
          },
          {
            kategori: "Tabungan / Investasi (20%)",
            limit: dbBudget.hasilBudget.tabungan,
            deskripsi: "Untuk kantong dana darurat, investasi masa depan, dan impian.",
          }
        );
      } else if (customBudget) {
        list.push(
          {
            kategori: "Kebutuhan Pokok",
            limit: customBudget.expenses,
            deskripsi: "Anggaran kebutuhan pokok bulanan kustom.",
          },
          {
            kategori: "Dana Darurat Target",
            limit: customBudget.emergencyTarget,
            deskripsi: "Target dana darurat kustom (dalam bulan pengeluaran).",
          },
          {
            kategori: "Tabungan Target",
            limit: customBudget.savingsTarget,
            deskripsi: "Target persentase tabungan kustom.",
          }
        );
      }
      setBudgetsData(list);
    } catch (err) {
      console.error("Error reloading goals/budgets:", err);
    }
  }, []);

  const syncAfterAiMutation = React.useCallback(async () => {
    if (onRefreshTransactions) {
      await onRefreshTransactions();
    }
    if (onRefreshWallets) {
      await onRefreshWallets();
    } else {
      await loadWalletsLocal();
    }
    await reloadGoalsAndBudgets();
    await loadDebtsLocal();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("budgetsUpdated"));
      window.dispatchEvent(new Event("walletsUpdated"));
      window.dispatchEvent(new Event("debtsUpdated"));
    }
  }, [onRefreshTransactions, onRefreshWallets, loadWalletsLocal, reloadGoalsAndBudgets, loadDebtsLocal]);

  const handleUndoExecutedAction = async (msgIdx: number, actionIdx: number) => {
    const targetMsg = messages[msgIdx];
    const targetAction = targetMsg?.executedActions?.[actionIdx];
    if (!targetAction || targetAction.undone || targetAction.isUndoing) return;

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk melakukan Undo.", "Please re-login to undo."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.executedActions
          ? m
          : {
              ...m,
              executedActions: m.executedActions.map((act, ai) =>
                ai === actionIdx ? { ...act, isUndoing: true } : act,
              ),
            },
      ),
    );

    try {
      if (targetAction.action === "add" && targetAction.transaction) {
        const ok = await deleteTransactionDB(targetAction.transaction.id, userEmail);
        if (!ok) {
          throw new Error(t("Gagal membatalkan transaksi", "Failed to undo transaction"));
        }
        setTransactions((prev) =>
          prev.filter((tx) => String(tx.id) !== String(targetAction.transaction.id)),
        );
        await syncAfterAiMutation();
        toast.success(t("Transaksi baru berhasil dibatalkan (Undo).", "New transaction undone."));
      } else if (targetAction.action === "edit" && targetAction.transaction && targetAction.previousData) {
        const restored = await updateTransactionDB(
          targetAction.transaction.id,
          targetAction.previousData,
          userEmail,
        );
        setTransactions((prev) =>
          prev.map((tx) =>
            String(tx.id) === String(targetAction.transaction.id) ? restored : tx,
          ),
        );
        await syncAfterAiMutation();
        toast.success(t("Perubahan transaksi dikembalikan (Undo).", "Transaction edit reverted."));
      } else if (targetAction.action === "transfer" && targetAction.transfer) {
        const res = await deleteWalletTransferAPI(targetAction.transfer.id, userEmail);
        if (!res.success) {
          throw new Error(res.error || t("Gagal membatalkan transfer", "Failed to undo transfer"));
        }
        await syncAfterAiMutation();
        toast.success(t("Transfer antar-dompet dibatalkan (Undo).", "Transfer undone."));
      } else if (targetAction.action === "pocket_move" && targetAction.movement) {
        const res = await deletePocketMovementAPI(targetAction.movement.id, userEmail);
        if (!res.success) {
          throw new Error(res.error || t("Gagal membatalkan mutasi kantong", "Failed to undo pocket movement"));
        }
        await syncAfterAiMutation();
        toast.success(t("Mutasi kantong dibatalkan (Undo).", "Pocket movement undone."));
      } else if (targetAction.action === "pocket_create" && targetAction.pocket) {
        const res = await deletePocketAPI(targetAction.pocket.id, userEmail);
        if (!res.success) {
          throw new Error(res.error || t("Gagal menghapus kantong baru", "Failed to undo pocket creation"));
        }
        await syncAfterAiMutation();
        toast.success(t("Pembuatan kantong dibatalkan (Undo).", "Pocket creation undone."));
      } else if (targetAction.action === "pocket_edit" && targetAction.pocket && targetAction.previousData) {
        const res = await updatePocketAPI(targetAction.pocket.id, {
          user_email: userEmail,
          name: targetAction.previousData.name,
          icon: targetAction.previousData.icon || "🏦",
        });
        if (!res.success) {
          throw new Error(res.error || t("Gagal membatalkan perubahan kantong", "Failed to undo pocket edit"));
        }
        await syncAfterAiMutation();
        toast.success(t("Perubahan kantong dikembalikan (Undo).", "Pocket edit reverted."));
      } else if (targetAction.action === "pocket_delete" && targetAction.pocket) {
        const res = await createPocketAPI({
          user_email: userEmail,
          name: targetAction.pocket.name,
          icon: targetAction.pocket.icon || "🏦",
          balance: Number(targetAction.pocket.balance || 0),
        });
        if (!res.success) {
          throw new Error(res.error || t("Gagal memulihkan kantong", "Failed to restore pocket"));
        }
        await syncAfterAiMutation();
        toast.success(t("Kantong berhasil dipulihkan (Undo).", "Pocket restored."));
      } else if (targetAction.action === "wallet_create" && targetAction.wallet) {
        const res = await deleteWalletAPI(targetAction.wallet.id, userEmail);
        if (!res.success) {
          throw new Error(res.error || t("Gagal menghapus dompet baru", "Failed to undo wallet creation"));
        }
        await syncAfterAiMutation();
        toast.success(t("Pembuatan dompet dibatalkan (Undo).", "Wallet creation undone."));
      } else if (targetAction.action === "wallet_edit" && targetAction.wallet && targetAction.previousData) {
        const res = await updateWalletAPI(targetAction.wallet.id, {
          user_email: userEmail,
          name: targetAction.previousData.name,
          icon: targetAction.previousData.icon || "",
          color_preset: targetAction.previousData.color_preset || "navy",
          initial_balance: Number(targetAction.previousData.initial_balance || 0),
        });
        if (!res.success) {
          throw new Error(res.error || t("Gagal mengembalikan perubahan dompet", "Failed to undo wallet edit"));
        }
        await syncAfterAiMutation();
        toast.success(t("Perubahan dompet dikembalikan (Undo).", "Wallet edit reverted."));
      } else if (targetAction.action === "wallet_delete" && targetAction.wallet) {
        const res = await createWalletAPI({
          user_email: userEmail,
          name: targetAction.wallet.name,
          icon: targetAction.wallet.icon || "",
          color_preset: targetAction.wallet.color_preset || "navy",
          initial_balance: Number(targetAction.wallet.initial_balance || 0),
        });
        if (!res.success) {
          throw new Error(res.error || t("Gagal memulihkan dompet", "Failed to restore wallet"));
        }
        await syncAfterAiMutation();
        toast.success(t("Dompet berhasil dipulihkan (Undo).", "Wallet restored."));
      }

      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.executedActions
            ? m
            : {
                ...m,
                executedActions: m.executedActions.map((act, ai) =>
                  ai === actionIdx ? { ...act, isUndoing: false, undone: true } : act,
                ),
              },
        ),
      );
    } catch (err: any) {
      toast.error(err?.message || t("Gagal melakukan Undo.", "Undo failed."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.executedActions
            ? m
            : {
                ...m,
                executedActions: m.executedActions.map((act, ai) =>
                  ai === actionIdx ? { ...act, isUndoing: false } : act,
                ),
              },
        ),
      );
    }
  };

  const handleConfirmBulkAction = async (
    msgIdx: number,
    bulkIdx: number,
    confirm: boolean,
  ) => {
    const targetMsg = messages[msgIdx];
    const targetBulk = targetMsg?.pendingBulkActions?.[bulkIdx];
    if (!targetBulk || targetBulk.status !== "pending" || targetBulk.isProcessing) return;

    if (!confirm) {
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingBulkActions
            ? m
            : {
                ...m,
                pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                  bi === bulkIdx ? { ...b, status: "cancelled" } : b,
                ),
              },
        ),
      );
      toast(t("Aksi reset/hapus massal dibatalkan.", "Bulk reset action cancelled."));
      return;
    }

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk melanjutkan.", "Please re-login to continue."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.pendingBulkActions
          ? m
          : {
              ...m,
              pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                bi === bulkIdx ? { ...b, isProcessing: true } : b,
              ),
            },
      ),
    );

    try {
      const res = await fetch("/api/ai/execute-bulk-action", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_email: userEmail, payload: targetBulk.payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || t("Gagal mengeksekusi aksi massal.", "Bulk action failed."));
      }

      const applied = data?.appliedFlags || targetBulk.payload || {};
      if (applied.deleteTransactions) {
        setTransactions([]);
      }
      if (applied.deleteDebts) {
        setDebts([]);
        saveLocalDebts(userEmail, []);
      }
      if (applied.deleteGoals) {
        setWishlist([]);
        setTargetImpian([]);
      }
      if (applied.resetBudgets) {
        setBudgetsData([]);
        try {
          localStorage.removeItem("mooduit_active_budget_plan");
        } catch {}
      }
      if (applied.deletePockets) {
        try {
          localStorage.setItem("pockets_initialized", "true");
        } catch {}
      }

      await syncAfterAiMutation();
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingBulkActions
            ? m
            : {
                ...m,
                pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                  bi === bulkIdx
                    ? {
                        ...b,
                        isProcessing: false,
                        status: "confirmed",
                        snapshotId: data.snapshotId,
                        summary: data.summary,
                      }
                    : b,
                ),
              },
        ),
      );
      toast.success(data.summary || t("Aksi massal selesai dijalankan!", "Bulk action completed!"));
    } catch (err: any) {
      toast.error(err?.message || t("Gagal mengeksekusi aksi massal.", "Bulk action failed."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingBulkActions
            ? m
            : {
                ...m,
                pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                  bi === bulkIdx ? { ...b, isProcessing: false } : b,
                ),
              },
        ),
      );
    }
  };

  const handleUndoBulkAction = async (msgIdx: number, bulkIdx: number) => {
    const targetMsg = messages[msgIdx];
    const targetBulk = targetMsg?.pendingBulkActions?.[bulkIdx];
    if (!targetBulk || !targetBulk.snapshotId || targetBulk.undone || targetBulk.isUndoing) return;

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk melakukan Undo.", "Please re-login to undo."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.pendingBulkActions
          ? m
          : {
              ...m,
              pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                bi === bulkIdx ? { ...b, isUndoing: true } : b,
              ),
            },
      ),
    );

    try {
      const res = await fetch("/api/ai/restore-snapshot", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_email: userEmail, snapshotId: targetBulk.snapshotId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || t("Gagal memulihkan data dari snapshot.", "Failed to restore snapshot."));
      }

      await syncAfterAiMutation();
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingBulkActions
            ? m
            : {
                ...m,
                pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                  bi === bulkIdx ? { ...b, isUndoing: false, undone: true } : b,
                ),
              },
        ),
      );
      toast.success(t("Seluruh data berhasil dipulihkan dari snapshot!", "All data restored from snapshot!"));
    } catch (err: any) {
      toast.error(err?.message || t("Gagal memulihkan snapshot.", "Snapshot restore failed."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingBulkActions
            ? m
            : {
                ...m,
                pendingBulkActions: m.pendingBulkActions.map((b, bi) =>
                  bi === bulkIdx ? { ...b, isUndoing: false } : b,
                ),
              },
        ),
      );
    }
  };

  const handleConfirmApprovalAction = async (
    msgIdx: number,
    apprIdx: number,
    approve: boolean,
  ) => {
    const targetMsg = messages[msgIdx];
    const targetAppr = targetMsg?.pendingApprovals?.[apprIdx];
    if (!targetAppr || targetAppr.status !== "pending" || targetAppr.isProcessing) return;

    if (!approve) {
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingApprovals
            ? m
            : {
                ...m,
                pendingApprovals: m.pendingApprovals.map((a, ai) =>
                  ai === apprIdx ? { ...a, status: "cancelled" } : a,
                ),
              },
        ),
      );
      toast(t("Perubahan dibatalkan.", "Change cancelled."));
      return;
    }

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk melanjutkan.", "Please re-login to continue."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.pendingApprovals
          ? m
          : {
              ...m,
              pendingApprovals: m.pendingApprovals.map((a, ai) =>
                ai === apprIdx ? { ...a, isProcessing: true } : a,
              ),
            },
      ),
    );

    try {
      const result = await safeFetchJson<any>("/api/ai/execute-approved-action", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "user-email": userEmail },
        body: JSON.stringify({
          user_email: userEmail,
          toolName: targetAppr.toolName,
          args: targetAppr.args,
          callId: targetAppr.callId,
          language,
          clientLocalDate: getDeviceLocalDate(),
        }),
      });
      const data = result.data || {};
      if (!result.ok || !data?.success) {
        throw new Error(result.error || data?.error || t("Gagal menjalankan aksi yang disetujui.", "Failed to apply approved action."));
      }

      const applied = data?.appliedFlags || null;
      if (applied?.deleteTransactions) {
        setTransactions([]);
      }
      if (applied?.deleteDebts) {
        setDebts([]);
        saveLocalDebts(userEmail, []);
      }
      if (applied?.deleteGoals) {
        setWishlist([]);
        setTargetImpian([]);
      }
      if (applied?.resetBudgets) {
        setBudgetsData([]);
        try {
          localStorage.removeItem("mooduit_active_budget_plan");
        } catch {}
      }
      if (applied?.deletePockets) {
        try {
          localStorage.setItem("pockets_initialized", "true");
        } catch {}
      }

      await syncAfterAiMutation();

      const added = Array.isArray(data?.executedActions)
        ? data.executedActions.find((act: any) => act.action === "add" && act.transaction)
        : null;
      if (added && typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
        (window as any).triggerTransactionSuccess(
          added.streakInfo?.streakCount,
          added.streakInfo?.streakIncreasedToday,
          {
            type: added.transaction.jenis === "pemasukan" ? "income" : "expense",
            amount: added.transaction.nominal,
            category: added.transaction.kategori,
          },
        );
      }

      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingApprovals
            ? m
            : {
                ...m,
                pendingApprovals: m.pendingApprovals.map((a, ai) =>
                  ai === apprIdx
                    ? {
                        ...a,
                        isProcessing: false,
                        status: "approved",
                        snapshotId: data.snapshotId,
                        summary: data.followUpReply || data.summary,
                      }
                    : a,
                ),
              },
        ),
      );
      toast.success(data.summary || t("Perubahan disetujui dan dijalankan!", "Change approved and applied!"));
    } catch (err: any) {
      toast.error(err?.message || t("Gagal menerapkan perubahan.", "Failed to apply change."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingApprovals
            ? m
            : {
                ...m,
                pendingApprovals: m.pendingApprovals.map((a, ai) =>
                  ai === apprIdx ? { ...a, isProcessing: false } : a,
                ),
              },
        ),
      );
    }
  };

  const handleUndoApprovalAction = async (msgIdx: number, apprIdx: number) => {
    const targetMsg = messages[msgIdx];
    const targetAppr = targetMsg?.pendingApprovals?.[apprIdx];
    if (!targetAppr || !targetAppr.snapshotId || targetAppr.undone || targetAppr.isUndoing) return;

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk melakukan Undo.", "Please re-login to undo."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.pendingApprovals
          ? m
          : {
              ...m,
              pendingApprovals: m.pendingApprovals.map((a, ai) =>
                ai === apprIdx ? { ...a, isUndoing: true } : a,
              ),
            },
      ),
    );

    try {
      const result = await safeFetchJson<any>("/api/ai/restore-snapshot", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "user-email": userEmail },
        body: JSON.stringify({ user_email: userEmail, snapshotId: targetAppr.snapshotId }),
      });
      const data = result.data || {};
      if (!result.ok || !data?.success) {
        throw new Error(result.error || data?.error || t("Gagal memulihkan snapshot.", "Failed to restore snapshot."));
      }

      await syncAfterAiMutation();
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingApprovals
            ? m
            : {
                ...m,
                pendingApprovals: m.pendingApprovals.map((a, ai) =>
                  ai === apprIdx ? { ...a, isUndoing: false, undone: true } : a,
                ),
              },
        ),
      );
      toast.success(t("Perubahan berhasil dibatalkan (Undo)!", "Change undone successfully!"));
    } catch (err: any) {
      toast.error(err?.message || t("Gagal melakukan Undo.", "Undo failed."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingApprovals
            ? m
            : {
                ...m,
                pendingApprovals: m.pendingApprovals.map((a, ai) =>
                  ai === apprIdx ? { ...a, isUndoing: false } : a,
                ),
              },
        ),
      );
    }
  };

  const handleConfirmDeleteAction = async (
    msgIdx: number,
    delIdx: number,
    confirm: boolean,
  ) => {
    const targetMsg = messages[msgIdx];
    const targetDel = targetMsg?.pendingDeletes?.[delIdx];
    if (!targetDel || targetDel.status !== "pending" || targetDel.isProcessing) return;

    if (!confirm) {
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingDeletes
            ? m
            : {
                ...m,
                pendingDeletes: m.pendingDeletes.map((d, di) =>
                  di === delIdx ? { ...d, status: "cancelled" } : d,
                ),
              },
        ),
      );
      toast(t("Penghapusan transaksi dibatalkan.", "Transaction deletion cancelled."));
      return;
    }

    const userEmail = localStorage.getItem("userEmail") || "";
    if (!userEmail) {
      toast.error(t("Silakan login ulang untuk menghapus transaksi.", "Please re-login to delete transaction."));
      return;
    }

    setMessages((prev) =>
      prev.map((m, mi) =>
        mi !== msgIdx || !m.pendingDeletes
          ? m
          : {
              ...m,
              pendingDeletes: m.pendingDeletes.map((d, di) =>
                di === delIdx ? { ...d, isProcessing: true } : d,
              ),
            },
      ),
    );

    try {
      const ok = await deleteTransactionDB(targetDel.transaction.id, userEmail);
      if (!ok) {
        throw new Error(t("Gagal menghapus transaksi dari database.", "Failed to delete transaction from database."));
      }

      setTransactions((prev) =>
        prev.filter((tx) => String(tx.id) !== String(targetDel.transaction.id)),
      );
      await syncAfterAiMutation();

      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingDeletes
            ? m
            : {
                ...m,
                pendingDeletes: m.pendingDeletes.map((d, di) =>
                  di === delIdx ? { ...d, isProcessing: false, status: "confirmed" } : d,
                ),
              },
        ),
      );
      toast.success(t("Transaksi berhasil dihapus permanen.", "Transaction deleted permanently."));
    } catch (err: any) {
      toast.error(err?.message || t("Gagal menghapus transaksi.", "Failed to delete transaction."));
      setMessages((prev) =>
        prev.map((m, mi) =>
          mi !== msgIdx || !m.pendingDeletes
            ? m
            : {
                ...m,
                pendingDeletes: m.pendingDeletes.map((d, di) =>
                  di === delIdx ? { ...d, isProcessing: false } : d,
                ),
              },
        ),
      );
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isTyping) return;

    const wasVoiceInput = isVoiceInteraction;
    setIsVoiceInteraction(false);

    const userMessage = chatInput.trim();
    const updatedMessages: ChatMessage[] = [...messages, { text: userMessage, isAi: false }];
    setMessages(updatedMessages);
    setChatInput("");
    setIsTyping(true);

    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);

    const user_email = localStorage.getItem("userEmail") || "";
    const tempGeminiKey = localStorage.getItem("TEMP_GEMINI_KEY") || "";

    let attempts = 0;
    const maxAttempts = 3;
    let success = false;
    let replyText = "";
    let executedActions: ExecutedActionItem[] = [];
    let pendingDeletes: PendingDeleteItem[] = [];
    let pendingBulkActions: PendingBulkActionItem[] = [];
    let pendingApprovals: PendingApprovalItem[] = [];
    let lastError = "";

    while (attempts < maxAttempts) {
      try {
        const fetchRes = await safeFetchJson<any>("/api/chat", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "user-email": user_email },
          body: JSON.stringify({
            message: userMessage,
            messages: updatedMessages.map((m) => ({ text: m.text, isAi: m.isAi })),
            language,
            user_email,
            clientLocalDate: getDeviceLocalDate(),
            tempGeminiKey,
          }),
        });

        const status = fetchRes.status;
        const data = fetchRes.data || {};

        if (!fetchRes.ok) {
          const errStr = String(fetchRes.error || data?.error || data?.text || data?.reply || `Server error ${status}`);
          lastError = errStr;
          const errLower = errStr.toLowerCase();
          const isRetryable =
            status === 503 ||
            status === 429 ||
            errLower.includes("503") ||
            errLower.includes("high demand") ||
            errLower.includes("overloaded") ||
            errLower.includes("resource exhausted") ||
            errLower.includes("rate limit") ||
            errLower.includes("unavailable");

          if (isRetryable && attempts + 1 < maxAttempts) {
            attempts++;
            await new Promise((resolve) => setTimeout(resolve, 1400));
            continue;
          }
          throw new Error(errStr);
        }

        replyText = String(data?.reply || data?.text || "").trim();
        executedActions = Array.isArray(data?.executedActions)
          ? data.executedActions.map((act: any) => ({
              ...act,
              undone: false,
              isUndoing: false,
            }))
          : [];
        pendingDeletes = Array.isArray(data?.pendingDeletes)
          ? data.pendingDeletes.map((tx: any) => ({
              transaction: tx,
              status: "pending" as const,
              isProcessing: false,
            }))
          : [];
        pendingBulkActions = Array.isArray(data?.pendingBulkActions)
          ? data.pendingBulkActions.map((b: any) => ({
              id: b.id,
              title: String(b.title || t("Konfirmasi Reset Massal?", "Confirm Bulk Reset?")),
              description: String(b.description || ""),
              payload: b.payload || {},
              status: "pending" as const,
              isProcessing: false,
              undone: false,
              isUndoing: false,
            }))
          : [];
        pendingApprovals = Array.isArray(data?.pendingApprovals)
          ? data.pendingApprovals.map((a: any) => ({
              id: a.id || `appr_${Date.now()}`,
              callId: a.callId,
              toolName: a.toolName,
              args: a.args || {},
              title: String(a.title || t("Konfirmasi Perubahan", "Confirm Change")),
              description: String(a.description || ""),
              details: Array.isArray(a.details) ? a.details : [],
              isDestructive: Boolean(a.isDestructive),
              status: "pending" as const,
              isProcessing: false,
              undone: false,
              isUndoing: false,
            }))
          : [];

        success = true;
        break;
      } catch (error: any) {
        attempts++;
        lastError = error?.message || String(error);
        const errLower = lastError.toLowerCase();
        const isRetryable =
          errLower.includes("503") ||
          errLower.includes("429") ||
          errLower.includes("overloaded") ||
          errLower.includes("rate limit") ||
          errLower.includes("unavailable");

        if (isRetryable && attempts < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 1400));
        } else {
          break;
        }
      }
    }

    if (success) {
      if (executedActions.length > 0) {
        await syncAfterAiMutation();

        const addedActions = executedActions.filter((a) => a.action === "add");
        const editedActions = executedActions.filter((a) => a.action === "edit");
        const transferActions = executedActions.filter((a) => a.action === "transfer");
        const walletActions = executedActions.filter((a) => a.action === "wallet_create" || a.action === "wallet_edit" || a.action === "wallet_delete");
        const pocketActions = executedActions.filter((a) => a.action === "pocket_move" || a.action === "pocket_create" || a.action === "pocket_edit" || a.action === "pocket_delete");
        const targetBudgetActions = executedActions.filter((a) => a.action === "target_update" || a.action === "budget_update");
        const debtActions = executedActions.filter((a) => a.action === "debt_create" || a.action === "debt_pay" || a.action === "debt_delete");

        if (debtActions.length > 0) {
          toast.success(t("Catatan utang berhasil diperbarui!", "Debt record updated!"));
        } else if (addedActions.length > 0 && addedActions[addedActions.length - 1].transaction) {
          const lastAdded = addedActions[addedActions.length - 1];
          if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
            (window as any).triggerTransactionSuccess(
              lastAdded.streakInfo?.streakCount,
              lastAdded.streakInfo?.streakIncreasedToday,
              {
                type: lastAdded.transaction.jenis === "pemasukan" ? "income" : "expense",
                amount: lastAdded.transaction.nominal,
                category: lastAdded.transaction.kategori,
              },
            );
          }
          toast.success(
            addedActions.length === 1
              ? t(
                  `Tercatat: ${lastAdded.transaction.catatan} (Rp ${Number(lastAdded.transaction.nominal).toLocaleString("id-ID")})`,
                  `Recorded: ${lastAdded.transaction.catatan} (Rp ${Number(lastAdded.transaction.nominal).toLocaleString("id-ID")})`,
                )
              : t(
                  `${addedActions.length} transaksi berhasil dicatat ke database!`,
                  `${addedActions.length} transactions recorded to database!`,
                ),
          );
        } else if (editedActions.length > 0) {
          toast.success(
            editedActions.length === 1
              ? t("Transaksi berhasil diperbarui!", "Transaction updated!")
              : t(`${editedActions.length} transaksi berhasil diperbarui!`, `${editedActions.length} transactions updated!`),
          );
        } else if (transferActions.length > 0) {
          toast.success(t("Transfer antar-dompet berhasil!", "Wallet transfer completed!"));
        } else if (walletActions.length > 0) {
          toast.success(t("Dompet Aktif berhasil diperbarui!", "Active Wallet updated!"));
        } else if (pocketActions.length > 0) {
          toast.success(t("Kantong Masa Depan berhasil diperbarui!", "Future Pocket updated!"));
        } else if (targetBudgetActions.length > 0) {
          toast.success(t("Target Impian / Budget berhasil diperbarui!", "Dream Target / Budget updated!"));
        }
      }

      const finalText =
        replyText ||
        (pendingApprovals.length > 0
          ? t("Siap diterapkan. Silakan pilih **Iya** atau **Tidak** pada kartu di bawah:", "Ready to apply. Please tap **Iya** or **Tidak** below:")
          : pendingBulkActions.length > 0
          ? t("Silakan konfirmasi aksi reset/hapus massal pada kartu berikut:", "Please confirm the bulk reset action below:")
          : pendingDeletes.length > 0
          ? t("Silakan konfirmasi penghapusan transaksi di kartu berikut:", "Please confirm transaction deletion below:")
          : t("Perintah berhasil diproses.", "Request processed."));

      setMessages((prev) => {
        const next: ChatMessage[] = [
          ...prev,
          {
            text: finalText,
            isAi: true,
            isNew: true,
            executedActions,
            pendingDeletes,
            pendingBulkActions,
            pendingApprovals,
          },
        ];
        if (wasVoiceInput) {
          const aiIdx = next.length - 1;
          setTimeout(() => {
            speakMessage(finalText, aiIdx);
          }, 100);
        }
        return next;
      });
    } else {
      let hybridRecovered = false;
      try {
        const hybridRes = await callGeminiHybrid({
          contents: updatedMessages.map((m) => ({
            type: m.isAi ? "model_output" : "user_input",
            content: [{ type: "text", text: String(m.text || "") }],
          })),
          systemInstruction:
            language === "en"
              ? "You are MOODUIT AI Advisor, a concise personal finance assistant. Answer directly in English without fabricating user transaction data."
              : "Kamu adalah MOODUIT AI Advisor, asisten keuangan pribadi yang ringkas. Jawab langsung dalam Bahasa Indonesia tanpa mengarang data transaksi pengguna.",
          model: "gemini-2.5-flash",
        });
        if (hybridRes.text) {
          hybridRecovered = true;
          setMessages((prev) => [...prev, { text: hybridRes.text, isAi: true, isNew: true }]);
        }
      } catch (hybridErr) {
        console.warn("[MOODUIT AI Advisor] Hybrid fallback failed:", hybridErr);
      }
      if (!hybridRecovered) {
        const errorBubble = lastError || t("Gagal menghubungi AI Advisor. Silakan coba lagi.", "Failed to reach AI Advisor. Please try again.");
        toast.error(errorBubble);
        setMessages((prev) => [...prev, { text: `⚠️ ${errorBubble}`, isAi: true }]);
      }
    }

    setIsTyping(false);
    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 60);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  React.useEffect(() => {
    const generateInsight = async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      setAiInsight(
        t(
          `Halo! Aku AI Advisor-mu. Saldomu masih kosong nih, yuk atur Smart Budget pertamamu!`,
          `Hello! I am your AI Advisor. Your balance is looking empty, let's configure your first Smart Budget!`,
        ),
      );
    };
    generateInsight();
  }, [saldoDanaDarurat, userName, language]);

  // Pesan lokal ini berubah otomatis setiap hari dan tidak menunggu layanan AI.
  const dailyWelcomeMessage = getDailyWelcomeMessage(language, userName);

  const summaryCards = [
    {
      label: t("Total Saldo", "Total Balance"),
      value: `Rp ${totalSaldo.toLocaleString("id-ID")}`,
      icon: <Wallet size={20} className="text-primary-mooduit" />,
      bg: "bg-white",
      text: "text-primary-mooduit",
    },
    {
      label: t("Pemasukan Bulan Ini", "Income This Month"),
      value: `Rp ${totalPemasukan.toLocaleString("id-ID")}`,
      icon: <ArrowDownCircle size={20} className="text-success" />,
      bg: "bg-white",
      text: "text-primary-mooduit",
    },
    {
      label: t("Pengeluaran Bulan Ini", "Expenses This Month"),
      value: `Rp ${totalPengeluaran.toLocaleString("id-ID")}`,
      icon: <ArrowUpCircle size={20} style={{ color: "#382718" }} />,
      bg: "bg-white",
      text: "text-[#382718]",
    },
  ];

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours >= 0 && hours <= 11) {
      return { id: "Selamat Pagi", en: "Good Morning" };
    } else if (hours >= 12 && hours <= 14) {
      return { id: "Selamat Siang", en: "Good Afternoon" };
    } else if (hours >= 15 && hours <= 18) {
      return { id: "Selamat Sore", en: "Good Afternoon" };
    } else {
      return { id: "Selamat Malam", en: "Good Evening" };
    }
  };

  const currentGreeting = getGreeting();

  return (
    <div className="container py-4 pb-5 mb-5">
      <header className="mb-4">
        <div className="d-flex align-items-center flex-wrap gap-3 mb-1">
          <h1 className="fw-800 text-[#0A192F] dark:text-white text-2xl sm:text-3xl mb-0">
            {t(`${currentGreeting.id}, ${userName}! 👋`, `${currentGreeting.en}, ${userName}! 👋`)}
          </h1>
          <div className="streak-badge-container flex items-center gap-2">
            <div 
              className={`streak-badge ${streakActive && streakCount > 0 ? 'streak-badge-menyala' : 'streak-badge-padam'}`}
            >
              <span className="streak-badge-fire">🔥</span>
              <span className="streak-badge-text text-xs sm:text-sm">
                {streakCount}
              </span>
            </div>
          </div>

          {/* IKON KADO ULANG TAHUN DI DASHBOARD (SEBELAH STREAK) */}
          {isUserBirthdayToday(userDob) && (
            <motion.button
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              type="button"
              onClick={() => setShowBirthdayModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white font-black text-xs sm:text-sm shadow-md shadow-pink-500/25 border-0 cursor-pointer hover:scale-105 active:scale-95 transition-all"
              style={{ borderRadius: '9999px' }}
              title={t("Kado Ulang Tahun Kamu! 🎉 Klik untuk membuka modal kado", "Your Birthday Gift! 🎉 Click to open surprise modal")}
            >
              <span className="text-sm select-none">🎁</span>
              <span className="tracking-wide uppercase text-xs font-black">{t("Kado Ulang Tahun", "Birthday Gift")}</span>
            </motion.button>
          )}
        </div>
        {isLoading ? (
          <div className="h-5 w-48 bg-slate-200 dark:bg-slate-700 animate-pulse rounded my-1" />
        ) : totalSaldo <= 50000 ? (
          <p className="mb-0 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1.5 text-sm sm:text-base">
            <span>⚠️</span>
            <span>
              {t(
                "Waduh, dompetmu lagi kritis nih. Yuk rem pengeluaran!",
                "Watch out, your wallet is in critical condition. Let's slow down spending!"
              )}
            </span>
          </p>
        ) : (
          <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm sm:text-base mb-0">
            {t(
              "Status dompetmu lagi terpantau sehat hari ini.",
              "Your wallet status is looking healthy today.",
            )}
          </p>
        )}
      </header>

      {/* WARM BIRTHDAY GREETING BANNER ON BERANDA */}
      {(isDobMatchingLocalToday(userDob) || isUserBirthdayToday(userDob)) && (
        <motion.section
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-4 rounded-2xl border border-[#B9AB8C]/60 bg-gradient-to-r from-[#112F58] to-[#0A192F] p-4 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-extrabold text-[#E5D7B8] m-0">
              {t(`Selamat Ulang Tahun, ${userName || "Sobat"}!`, `Happy Birthday, ${userName || "Friend"}!`)}
            </p>
            <p className="text-xs sm:text-sm text-slate-200 mt-1 mb-0">
              {t(
                "Semoga hari ini penuh kebahagiaan, kesehatan, dan seluruh target finansialmu makin dekat tercapai.",
                "Wishing you joy, good health, and great progress toward all your financial goals this year.",
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowBirthdayModal(true)}
            className="px-4 py-2 rounded-xl bg-[#B9AB8C] hover:bg-[#cbbd9f] text-[#0A192F] font-bold text-xs sm:text-sm border-0 cursor-pointer shrink-0 transition-colors"
          >
            {t("Buka Kado Ulang Tahun", "Open Birthday Gift")}
          </button>
        </motion.section>
      )}

      {/* SECTION DOMPET AKTIF (Menggantikan Banner Pesan Hari Ini) */}
      <motion.section
        className="mb-5"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <h2 className="fw-800 text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0 flex items-center gap-2">
              <Wallet size={20} className="text-[#112F58] dark:text-[#B9AB8C]" />
              {t("Dompet Aktif", "Active Wallets")}
            </h2>
          </div>
          {activeWallets.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openTransferModal()}
                className="hidden md:inline-flex px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-xs sm:text-sm items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all cursor-pointer shadow-sm"
              >
                <ArrowLeftRight size={14} />
                <span>{t("Transfer", "Transfer")}</span>
              </button>
              <button
                type="button"
                onClick={openAddWalletModal}
                className="px-3 py-1.5 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 border-0 transition-all cursor-pointer shadow-sm"
              >
                <Plus size={15} />
                <span>{t("Tambah", "Add")}</span>
              </button>
            </div>
          )}
        </div>

        {isWalletsLoading && activeWallets.length === 0 ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-[104px] rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : activeWallets.length === 0 ? (
          <div className="w-full rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 text-[#0A192F] dark:bg-slate-800 dark:border-slate-700 dark:text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <div className="text-sm sm:text-base font-bold text-[#0A192F] dark:text-white">
                {t("Belum ada Dompet Aktif", "No Active Wallets Yet")}
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] mb-0 mt-0.5">
                {t(
                  "Tambahkan rekening bank, e-wallet, atau kas tunai untuk melacak saldo per sumber dana.",
                  "Add bank accounts, e-wallets, or cash to track balances by source."
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddWalletModal}
              className="px-4 py-2 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-semibold text-xs sm:text-sm border-0 cursor-pointer shrink-0 inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus size={15} />
              <span>{t("Buat Dompet", "Create Wallet")}</span>
            </button>
          </div>
        ) : (
          <>
            <div
              ref={walletCarouselRef}
              onScroll={() => {
                if (activeWallets.length <= 1 || window.innerWidth >= 768) return;
                const closest = detectClosestCarouselIndex(walletCarouselRef.current);
                if (closest !== walletSlideIndexRef.current) {
                  walletSlideIndexRef.current = closest;
                  setWalletSlideIndex(closest);
                }
              }}
              onTouchStart={() => {
                walletPausedRef.current = true;
                setWalletCarouselPaused(true);
              }}
              onTouchEnd={() => {
                walletPausedRef.current = false;
                setWalletCarouselPaused(false);
              }}
              onTouchCancel={() => {
                walletPausedRef.current = false;
                setWalletCarouselPaused(false);
              }}
              onPointerDown={() => {
                walletPausedRef.current = true;
                setWalletCarouselPaused(true);
              }}
              onPointerUp={() => {
                walletPausedRef.current = false;
                setWalletCarouselPaused(false);
              }}
              onPointerCancel={() => {
                walletPausedRef.current = false;
                setWalletCarouselPaused(false);
              }}
              className={
                activeWallets.length === 1
                  ? "grid grid-cols-1 gap-3"
                  : `relative flex overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar md:grid md:overflow-visible ${
                      activeWallets.length === 2
                        ? "md:grid-cols-2"
                        : activeWallets.length === 3
                        ? "md:grid-cols-3"
                        : "md:grid-cols-2 lg:grid-cols-4"
                    }`
              }
            >
              {activeWallets.map((wallet) => {
                const cardStyle = getWalletCardStyle(wallet.color_preset);
                const liveBalance = computeWalletBalance(
                  wallet,
                  transactions,
                  activeTransfers,
                  activePocketMovements,
                  false
                );
                return (
                  <div
                    key={wallet.id}
                    onClick={() => openEditWalletModal(wallet)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") openEditWalletModal(wallet); }}
                    style={{
                      background: cardStyle.background,
                      color: cardStyle.textColor,
                      border: cardStyle.borderColor !== "transparent" ? `1px solid ${cardStyle.borderColor}` : "none",
                    }}
                    className={`${
                      activeWallets.length > 1 ? "min-w-[85%] shrink-0 snap-center md:min-w-0 md:shrink" : "w-full"
                    } rounded-2xl p-3.5 sm:p-4 shadow-md cursor-pointer transition-all duration-150 hover:brightness-95 relative overflow-hidden flex flex-col justify-between min-h-[108px]`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        style={{ color: cardStyle.textColor }}
                        className="text-xs sm:text-sm font-bold truncate"
                      >
                        {wallet.name}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditWalletModal(wallet);
                        }}
                        aria-label={t(`Edit ${wallet.name}`, `Edit ${wallet.name}`)}
                        style={{ color: cardStyle.textColor }}
                        className="w-6 h-6 bg-transparent border-0 flex items-center justify-center shrink-0 cursor-pointer p-0 transition-opacity hover:opacity-75"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                    <div>
                      <div
                        style={{ color: cardStyle.subTextColor }}
                        className="text-[11px] font-semibold leading-none mb-1"
                      >
                        {t("Saldo Aktif", "Balance")}
                      </div>
                      <div
                        style={{ color: cardStyle.textColor }}
                        className="text-sm sm:text-lg font-extrabold tracking-tight truncate tabular-nums"
                      >
                        {showBalance ? `Rp ${liveBalance.toLocaleString("id-ID")}` : "Rp ••••••"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {activeWallets.length > 1 && (
              <div className="flex md:hidden items-center justify-center gap-1.5 mt-2.5">
                {activeWallets.map((w, i) => {
                  const isActive = i === walletSlideIndex;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      aria-label={t(`Dompet ${i + 1}`, `Wallet ${i + 1}`)}
                      onClick={() => {
                        walletSlideIndexRef.current = i;
                        setWalletSlideIndex(i);
                        scrollCarouselToIndex(walletCarouselRef.current, i);
                      }}
                      className={`h-1.5 rounded-full border-0 p-0 cursor-pointer transition-all duration-300 ${
                        isActive
                          ? "w-4 bg-[#112F58] dark:bg-[#B9AB8C]"
                          : "w-1.5 bg-slate-300 dark:bg-slate-600"
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </motion.section>

      {/* Summary Cards Grid */}
      <div className="w-full flex flex-col gap-3 sm:gap-4 mb-5">
        {/* KARTU 1: Total Saldo (Full Width Compact) */}
        <div className="w-full bg-white dark:bg-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm border border-[#CBD5E1] dark:border-slate-700">
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
              <svg
                className="w-4 h-4 sm:w-5 sm:h-5 text-[#0A192F] dark:text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                ></path>
              </svg>
            </div>
            {monthlyResetSettings?.monthly_reset_enabled && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#B9AB8C] text-[#0A192F] text-xs font-semibold">
                {t(
                  `Siklus mulai ${monthlyResetSettings.cycle_start_date || `tgl ${monthlyResetSettings.monthly_reset_day}`}`,
                  `Cycle from ${monthlyResetSettings.cycle_start_date || `day ${monthlyResetSettings.monthly_reset_day}`}`,
                )}
              </span>
            )}
          </div>
          
          {/* TEXT HEADER & TOGGLE MATA (INLINE & CLEAN) */}
          <div className="flex items-center gap-2 mb-1">
            <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold m-0 p-0 leading-none">
              {t("Total Saldo", "Total Balance")}
            </p>
            <div className="mooduit-tooltip-wrapper">
              <button 
                onClick={() => {
                  const nextVal = !showBalance;
                  setShowBalance(nextVal);
                  localStorage.setItem("mooduit_balance_visibility", String(nextVal));
                }}
                className="btn-eye-toggle text-[#0A192F] dark:text-white"
                type="button"
                aria-label={showBalance ? t("Sembunyikan Saldo", "Hide Balance") : t("Tampilkan Saldo", "Show Balance")}
              >
                {showBalance ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                )}
              </button>
              <span className="mooduit-tooltip">
                {showBalance ? t("Sembunyikan", "Hide") : t("Tampilkan", "Show")}
              </span>
            </div>
          </div>
          
          {isLoading ? (
            <div className="h-8 w-44 bg-slate-200 dark:bg-slate-700 rounded-lg animate-pulse my-0.5" />
          ) : (
            <>
              <h2
                className={`text-xl sm:text-2xl md:text-3xl font-extrabold leading-tight mb-0 ${
                  showBalance && totalSaldo < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-[#0A192F] dark:text-white"
                }`}
              >
                {showBalance
                  ? totalSaldo < 0
                    ? `-Rp ${Math.abs(totalSaldo).toLocaleString("id-ID")}`
                    : `Rp ${totalSaldo.toLocaleString("id-ID")}`
                  : "Rp ••••••••"}
              </h2>
              {(hasWalletsOrPockets || unassignedNetBalance !== 0 || totalSisaUtang > 0) && (
                <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1] mt-1.5 mb-0">
                  {showBalance
                    ? (() => {
                        const fmtRp = (val: number) =>
                          val < 0
                            ? `-Rp ${Math.abs(val).toLocaleString("id-ID")}`
                            : `Rp ${val.toLocaleString("id-ID")}`;
                        const parts = [
                          t(
                            `Dompet Aktif: ${fmtRp(totalSaldoDompet)}`,
                            `Active Wallets: ${fmtRp(totalSaldoDompet)}`,
                          ),
                          t(
                            `Kantong: ${fmtRp(totalSaldoKantong)}`,
                            `Pockets: ${fmtRp(totalSaldoKantong)}`,
                          ),
                        ];
                        if (unassignedNetBalance !== 0) {
                          parts.push(
                            t(
                              `Kas Umum: ${fmtRp(unassignedNetBalance)}`,
                              `General Cash: ${fmtRp(unassignedNetBalance)}`,
                            ),
                          );
                        }
                        if (totalSisaUtang > 0) {
                          parts.push(
                            t(
                              `Utang: -Rp ${totalSisaUtang.toLocaleString("id-ID")}`,
                              `Debt: -Rp ${totalSisaUtang.toLocaleString("id-ID")}`,
                            ),
                          );
                        }
                        return parts.join(" • ");
                      })()
                    : (() => {
                        const parts = [
                          t("Dompet Aktif: Rp ••••••", "Active Wallets: Rp ••••••"),
                          t("Kantong: Rp ••••••", "Pockets: Rp ••••••"),
                        ];
                        if (unassignedNetBalance !== 0) {
                          parts.push(t("Kas Umum: Rp ••••••", "General Cash: Rp ••••••"));
                        }
                        if (totalSisaUtang > 0) {
                          parts.push(t("Utang: -Rp ••••••", "Debt: -Rp ••••••"));
                        }
                        return parts.join(" • ");
                      })()}
                </p>
              )}
            </>
          )}
        </div>

        {/* KARTU RINGKASAN PEMASUKAN & PENGELUARAN (BALANCED GRID FIX) */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 w-full">
          
          {/* Kartu Pemasukan */}
          <div className="w-full min-h-[92px] bg-white dark:bg-slate-800 rounded-2xl p-3 sm:p-4 border border-[#CBD5E1] dark:border-slate-700 shadow-sm overflow-hidden flex flex-col justify-between">
            <div className="flex items-center gap-1.5 sm:gap-2 mb-2">
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-[#047857] dark:text-[#34D399] shrink-0">
                <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 14l-7 7m0 0l-7-7m7 7V3"></path>
                </svg>
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap truncate">
                {t("Pemasukan", "Income")}
              </span>
            </div>
            {isLoading ? (
              <div className="h-5 w-24 bg-slate-200 dark:bg-slate-700 rounded-md animate-pulse mt-1" />
            ) : (
              <h3 className="summary-amount-secondary font-extrabold tracking-tight m-0 text-[#047857] dark:text-[#34D399] leading-tight">
                {showBalance ? `Rp ${totalPemasukan.toLocaleString("id-ID")}` : "Rp ••••••••"}
              </h3>
            )}
          </div>

          {/* Kartu Pengeluaran */}
          <div className="w-full min-h-[92px] bg-white dark:bg-slate-800 rounded-2xl p-3 sm:p-4 border border-[#CBD5E1] dark:border-slate-700 shadow-sm overflow-hidden flex flex-col justify-between">
            <div className="flex items-center gap-1.5 sm:gap-2 mb-2">
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-red-100 dark:bg-red-950 flex items-center justify-center text-[#B91C1C] dark:text-[#F87171] shrink-0">
                <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 10l7-7m0 0l7 7m-7-7v18"></path>
                </svg>
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap truncate">
                {t("Pengeluaran", "Expenses")}
              </span>
            </div>
            {isLoading ? (
              <div className="h-5 w-24 bg-slate-200 dark:bg-slate-700 rounded-md animate-pulse mt-1" />
            ) : (
              <h3 className="summary-amount-secondary font-extrabold tracking-tight m-0 text-[#B91C1C] dark:text-[#F87171] leading-tight">
                {showBalance ? `Rp ${totalPengeluaran.toLocaleString("id-ID")}` : "Rp ••••••••"}
              </h3>
            )}
          </div>

        </div>
      </div>

      {/* SECTION TARGET IMPIAN (REORDERED: DIRECTLY BELOW PEMASUKAN & PENGELUARAN) */}
      <div className="mb-6">
        <div className="card-mooduit h-100 shadow-sm p-4 d-flex flex-column bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl">
          <div className="d-flex justify-content-between align-items-center mb-4 gap-2">
            <h2 className="fw-800 text-[#0A192F] dark:text-white whitespace-nowrap truncate m-0 d-flex align-items-center gap-1.5" style={{ fontSize: '16px' }}>
              🎯 {t("Target Impian", "Dream Target")}
            </h2>
            <button
              onClick={() => setIsTargetModalOpen(true)}
              className="btn btn-mooduit-outline px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0"
            >
              + {t("Tambah", "Add")}
            </button>
          </div>

          <div className="flex-grow-1 d-flex flex-column py-1">
            <div className="space-y-3">
              {targetImpian.length === 0 ? (
                <div className="text-center p-6 text-[#334155] dark:text-[#CBD5E1] font-medium text-sm border-2 border-dashed border-[#CBD5E1] dark:border-slate-600 rounded-xl d-flex flex-column align-items-center justify-content-center h-100 py-5">
                  <p className="mb-3 text-sm sm:text-base leading-relaxed font-semibold text-[#0A192F] dark:text-white">
                    {t(
                      "Belum ada target impian. Yuk, tambah target pertamamu!",
                      "No dream targets yet. Let's add your first target!",
                    )}
                  </p>
                  <button
                    className="btn btn-mooduit-outline px-4 py-2 rounded-xl font-bold text-xs whitespace-nowrap shrink-0"
                    onClick={() => setIsTargetModalOpen(true)}
                  >
                    + {t("Tambah", "Add")}
                  </button>
                </div>
              ) : (
                <div
                  className="d-flex flex-column gap-3 overflow-y-auto"
                  style={{ maxHeight: "300px" }}
                >
                  {targetImpian.map((target) => {
                    const targetName = getDreamTargetName(target);
                    const hargaTarget = getDreamTargetPrice(target);
                    const terkumpul = getDreamTargetCollected(target, transactions);
                    const persentase = hargaTarget > 0 ? Math.min(100, Math.floor((terkumpul / hargaTarget) * 100)) : 0;

                    return (
                      <div
                        key={target.id}
                        className="border border-[#CBD5E1] dark:border-slate-600 rounded-2xl p-4 flex flex-col relative group bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                        onClick={() => handleEditItem(target)}
                      >
                        {/* Bagian Atas: Nama, Harga, dan Tombol Nyicil */}
                        <div className="flex justify-between items-center w-full mb-3">
                          <div className="min-w-0 flex-1 pr-2">
                            <h3 className="font-bold text-[#0A192F] dark:text-white capitalize mb-0.5 truncate" style={{ fontSize: '14px' }}>{targetName}</h3>
                            <p className="text-xs sm:text-sm font-semibold text-[#334155] dark:text-[#CBD5E1] mb-0">Rp {hargaTarget.toLocaleString("id-ID")}</p>
                          </div>
                          
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTargetForNyicil(target);
                              setNyicilNominal("");
                              setIsNyicilModalOpen(true);
                            }}
                            className="px-4 py-1.5 bg-[#112F58] text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-[#1a447d] hover:scale-105 active:scale-95 transition-all border-0 cursor-pointer shadow-sm shrink-0"
                          >
                            Nyicil
                          </button>
                        </div>

                        {/* Bagian Bawah: Progress Bar & Keterangan Terkumpul */}
                        <div className="w-full mt-3">
                          <div className="flex justify-between items-end mb-1.5">
                            <span className="text-xs font-extrabold transition-colors text-[#0A192F] dark:text-white">
                              Terkumpul: Rp {terkumpul.toLocaleString("id-ID")}
                            </span>
                            <span className="text-sm font-black transition-colors text-[#0A192F] dark:text-white">
                              {persentase}%
                            </span>
                          </div>
                          
                          {/* Track Putih (Belum Terkumpul) */}
                          <div className="w-full rounded-full h-2.5 overflow-hidden shadow-sm bg-white border border-[#CBD5E1]">
                            {/* Fill Mutlak Navy */}
                            <div 
                              className="h-full rounded-full transition-all duration-1000 ease-out" 
                              style={{ width: `${persentase}%`, backgroundColor: '#112F58' }}
                            ></div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* SECTION KANTONG MASA DEPAN (DINAMIS & KUSTOM) */}
      <div className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h2 className="fw-800 text-[#0A192F] dark:text-white text-xl sm:text-2xl mb-1 d-flex align-items-center gap-2">
              {t("Kantong Masa Depan", "Future Pockets")}
            </h2>
            <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm sm:text-base leading-relaxed mb-0">
              {t(
                "Buat pos aset khusus (Saham, Crypto, Dana Darurat) untuk simpanan masa depan.",
                "Create custom asset pockets (Stocks, Crypto, Emergency Fund) for future savings."
              )}
            </p>
          </div>
          {activePockets.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openAddPocketModal}
                className="px-3.5 py-2 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 border-0 cursor-pointer shadow-sm shrink-0"
              >
                <Plus size={15} />
                <span>{t("Tambah Kantong", "Add Pocket")}</span>
              </button>
            </div>
          )}
        </div>

        {isWalletsLoading && activePockets.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-[108px] rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : activePockets.length === 0 ? (
          <div className="w-full rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 text-[#0A192F] dark:bg-slate-800 dark:border-slate-700 dark:text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <div className="text-sm sm:text-base font-bold text-[#0A192F] dark:text-white">
                {t("Belum ada Kantong Masa Depan", "No Future Pockets Yet")}
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] mb-0 mt-0.5">
                {t(
                  "Tambahkan pos aset seperti Dana Darurat, Investasi, atau Tabungan untuk memantau simpananmu.",
                  "Add asset pockets like Emergency Fund, Investments, or Savings to track your reserves."
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddPocketModal}
              className="px-4 py-2 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-semibold text-xs sm:text-sm border-0 cursor-pointer shrink-0 inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus size={15} />
              <span>{t("Tambah Kantong", "Add Pocket")}</span>
            </button>
          </div>
        ) : (
          <>
            <div
              ref={pocketCarouselRef}
              onScroll={() => {
                if (activePockets.length <= 1 || window.innerWidth >= 768) return;
                const closest = detectClosestCarouselIndex(pocketCarouselRef.current);
                if (closest !== pocketSlideIndexRef.current) {
                  pocketSlideIndexRef.current = closest;
                  setPocketSlideIndex(closest);
                }
              }}
              onTouchStart={() => {
                pocketPausedRef.current = true;
                setPocketCarouselPaused(true);
              }}
              onTouchEnd={() => {
                pocketPausedRef.current = false;
                setPocketCarouselPaused(false);
              }}
              onTouchCancel={() => {
                pocketPausedRef.current = false;
                setPocketCarouselPaused(false);
              }}
              onPointerDown={() => {
                pocketPausedRef.current = true;
                setPocketCarouselPaused(true);
              }}
              onPointerUp={() => {
                pocketPausedRef.current = false;
                setPocketCarouselPaused(false);
              }}
              onPointerCancel={() => {
                pocketPausedRef.current = false;
                setPocketCarouselPaused(false);
              }}
              className={
                activePockets.length === 1
                  ? "grid grid-cols-1 gap-3"
                  : `relative flex overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar md:grid md:overflow-visible ${
                      activePockets.length === 2
                        ? "md:grid-cols-2"
                        : activePockets.length === 3
                        ? "md:grid-cols-3"
                        : "md:grid-cols-2 lg:grid-cols-4"
                    }`
              }
            >
              {activePockets.map((pocket) => {
                const bal = Number(pocket.balance || 0);
                const isEmpty = bal <= 0;
                return (
                  <div
                    key={pocket.id}
                    onClick={() => openEditPocketModal(pocket)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") openEditPocketModal(pocket); }}
                    className={`${
                      activePockets.length > 1 ? "min-w-[85%] shrink-0 snap-center md:min-w-0 md:shrink" : "w-full"
                    } card-mooduit p-3.5 sm:p-4 shadow-sm cursor-pointer transition-all duration-150 hover:border-slate-300 hover:brightness-[0.98] dark:hover:brightness-110 flex flex-col justify-between rounded-2xl min-h-[112px] ${
                      isEmpty
                        ? "border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/70"
                        : "border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800"
                    }`}
                  >
                    <div className="flex justify-between items-center gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-lg sm:text-xl leading-none shrink-0">{pocket.icon}</span>
                        <span className="font-bold text-[#0A192F] dark:text-white text-xs sm:text-sm truncate">
                          {pocket.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditPocketModal(pocket);
                        }}
                        aria-label={t(`Edit ${pocket.name}`, `Edit ${pocket.name}`)}
                        className="w-6 h-6 bg-transparent border-0 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white flex items-center justify-center shrink-0 cursor-pointer p-0 transition-colors"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                    <div>
                      {isEmpty ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {t("Belum diisi", "Empty")}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#112F58]/10 dark:bg-[#B9AB8C]/20 text-[#112F58] dark:text-[#B9AB8C] text-[11px] font-bold">
                            <Plus size={12} />
                            <span>{t("Isi", "Add")}</span>
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1] leading-none mb-1">
                            {t("Saldo Kantong", "Pocket Balance")}
                          </div>
                          <div className="fw-800 text-[#0A192F] dark:text-white text-sm sm:text-lg tracking-tight truncate tabular-nums">
                            {showBalance ? `Rp ${bal.toLocaleString("id-ID")}` : "Rp ••••••"}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {activePockets.length > 1 && (
              <div className="flex md:hidden items-center justify-center gap-1.5 mt-2.5">
                {activePockets.map((p, i) => {
                  const isActive = i === pocketSlideIndex;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-label={t(`Kantong ${i + 1}`, `Pocket ${i + 1}`)}
                      onClick={() => {
                        pocketSlideIndexRef.current = i;
                        setPocketSlideIndex(i);
                        scrollCarouselToIndex(pocketCarouselRef.current, i);
                      }}
                      className={`h-1.5 rounded-full border-0 p-0 cursor-pointer transition-all duration-300 ${
                        isActive
                          ? "w-4 bg-[#112F58] dark:bg-[#B9AB8C]"
                          : "w-1.5 bg-slate-300 dark:bg-slate-600"
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* SECTION CATATAN UTANG / KEWAJIBAN */}
      <section className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="fw-800 text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0">
              {t("Catatan Utang", "Debt Tracker")}
            </h2>
            <p className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] mb-0 mt-0.5">
              {t(
                "Catat kewajiban atau pinjaman tanpa mengubah saldo dompet sampai dicicil.",
                "Track debts or liabilities without altering wallet balances until paid."
              )}
            </p>
          </div>
          {debts.length > 0 && (
            <button
              type="button"
              onClick={openAddDebtModal}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 border-0 transition-all cursor-pointer shadow-sm shrink-0"
            >
              <Plus size={15} />
              <span>{t("Tambah Utang", "Add Debt")}</span>
            </button>
          )}
        </div>

        {debts.length === 0 ? (
          <div className="w-full rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 border-l-4 border-l-rose-600 text-[#0A192F] dark:bg-slate-800 dark:border-slate-700 dark:border-l-rose-500 dark:text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <div className="text-sm sm:text-base font-bold text-[#0A192F] dark:text-white">
                {t("Tidak ada catatan utang", "No debts recorded")}
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] mb-0 mt-0.5">
                {t(
                  "Tambahkan kewajiban agar perhitungan Total Saldo mencerminkan kondisi finansialmu yang sebenarnya.",
                  "Add any liabilities so your Total Balance reflects your true net position."
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddDebtModal}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm border-0 cursor-pointer shrink-0 inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus size={15} />
              <span>{t("Tambah Utang", "Add Debt")}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {debts.map((debt) => {
              const isPaidOff = debt.remaining_amount <= 0;
              const progressPct =
                debt.total_amount > 0
                  ? Math.min(100, Math.round(((debt.total_amount - debt.remaining_amount) / debt.total_amount) * 100))
                  : 100;
              return (
                <div
                  key={debt.id}
                  onClick={() => openEditDebtModal(debt)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openEditDebtModal(debt);
                  }}
                  className="rounded-2xl p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 border-l-4 border-l-rose-600 dark:border-l-rose-500 shadow-sm cursor-pointer flex flex-col justify-between gap-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/80"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-extrabold text-[#0A192F] dark:text-white truncate">
                          {debt.name}
                        </div>
                        {(debt.due_date || debt.note) && (
                          <p className="text-[11px] sm:text-xs font-medium text-[#334155] dark:text-[#CBD5E1] mb-0 mt-0.5 truncate">
                            {[debt.due_date ? `${t("Jatuh tempo", "Due")}: ${debt.due_date}` : "", debt.note]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          isPaidOff
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                        }`}
                      >
                        {isPaidOff ? t("Lunas", "Paid") : `${progressPct}%`}
                      </span>
                    </div>

                    <div className="mt-2.5">
                      <div
                        className={`text-lg font-extrabold leading-tight ${
                          isPaidOff
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {showBalance
                          ? isPaidOff
                            ? "Rp 0"
                            : `-Rp ${debt.remaining_amount.toLocaleString("id-ID")}`
                          : "Rp ••••••"}
                      </div>
                      <div className="text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1] mt-0.5">
                        {t("Total awal", "Initial")}:{" "}
                        {showBalance ? `Rp ${debt.total_amount.toLocaleString("id-ID")}` : "Rp ••••••"}
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden mt-2.5">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isPaidOff ? "bg-emerald-500" : "bg-rose-500"
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {!isPaidOff && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPayDebtModal(debt);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#112F58] hover:bg-[#0c2240] dark:bg-[#B9AB8C] dark:hover:bg-[#a69878] text-white dark:text-[#0A192F] font-bold text-xs border-0 cursor-pointer transition-colors"
                      >
                        {t("Cicil", "Pay")}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* QUICK INPUT AI 1-BARIS (PENGGANTI BUKU CATATAN CEPAT) */}
      <form
        onSubmit={handleQuickInputSubmit}
        className="mb-4 flex items-center gap-2 rounded-2xl bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 p-2 pl-3.5 shadow-sm focus-within:border-[#112F58] dark:focus-within:border-[#B9AB8C] transition-colors"
      >
        <input
          type="text"
          value={quickInputText}
          onChange={(e) => setQuickInputText(e.target.value)}
          disabled={isQuickInputSubmitting}
          placeholder={t(
            "Catat cepat (misal: kopi 15rb, utang ke Budi 50rb)...",
            "Quick log (e.g. coffee 15k, debt to Budi 50k)..."
          )}
          className="flex-1 min-w-0 bg-transparent border-0 outline-none text-xs sm:text-sm font-medium text-[#0A192F] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400"
        />
        <button
          type="submit"
          disabled={!quickInputText.trim() || isQuickInputSubmitting}
          aria-label={t("Kirim catatan cepat", "Send quick note")}
          className="px-3.5 py-2 rounded-xl bg-[#112F58] hover:bg-[#0c2240] dark:bg-[#B9AB8C] dark:hover:bg-[#a69878] text-white dark:text-[#0A192F] font-bold text-xs sm:text-sm border-0 cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 transition-colors"
        >
          {isQuickInputSubmitting ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Send size={14} />
          )}
          <span className="hidden sm:inline">{t("Catat", "Log")}</span>
        </button>
      </form>

      {/* SECTION TRANSAKSI TERAKHIR (RIWAYAT) */}
      <div className="mb-6">
        <div className="card-mooduit p-4 shadow-sm bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl">
          <div className="d-flex justify-content-between align-items-center mb-4">
            <h2
              className="fw-800 text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0"
            >
              {t("Transaksi Terakhir", "Recent Transactions")}
            </h2>
            <button
              type="button"
              className="text-[#112F58] hover:text-[#0c2240] dark:text-[#B9AB8C] dark:hover:text-white font-bold no-underline text-xs sm:text-sm p-0 border-0 bg-transparent cursor-pointer transition-colors"
              onClick={() => onNavigate("history")}
            >
              {t("Lihat Semua", "See All")}
            </button>
          </div>

          {isLoading ? (
            <div className="d-flex flex-column gap-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="d-flex justify-content-between align-items-center p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 animate-pulse">
                  <div className="space-y-1.5">
                    <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-3 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                  </div>
                  <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                </div>
              ))}
            </div>
          ) : transactions.length > 0 ? (
            <div
              className="d-flex flex-column gap-3 overflow-y-auto"
              style={{ maxHeight: "400px" }}
            >
              {transactions.slice(0, 3).map((tx, idx) => {
                const walletName = tx.wallet_id
                  ? activeWallets.find((w) => String(w.id) === String(tx.wallet_id))?.name
                  : undefined;
                const metaParts = [tx.tanggal, tx.kategori, walletName].filter(Boolean);
                return (
                  <div
                    key={tx.id || idx}
                    className="d-flex justify-content-between align-items-center p-3 rounded-2xl bg-white border border-[#CBD5E1] shadow-sm dark:bg-slate-900 dark:border-slate-700 gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="fw-800 text-[#0A192F] dark:text-white text-sm sm:text-base leading-tight mb-0.5 truncate line-clamp-1">
                        {tx.catatan || tx.kategori}
                      </div>
                      <div className="text-[#334155] dark:text-[#CBD5E1] text-xs font-medium truncate">
                        {metaParts.join(" • ")}
                      </div>
                    </div>
                    <div
                      className={`fw-800 text-sm sm:text-base shrink-0 whitespace-nowrap ${
                        tx.jenis === "pemasukan"
                          ? "text-[#047857] dark:text-[#34D399]"
                          : "text-[#B91C1C] dark:text-[#F87171]"
                      }`}
                    >
                      {tx.jenis === "pemasukan" ? "+" : "-"} Rp{" "}
                      {Number(tx.nominal).toLocaleString("id-ID")}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="d-flex flex-column align-items-center justify-content-center py-5">
              <div className="bg-slate-100 dark:bg-slate-900 p-3 rounded-circle mb-3 border border-[#CBD5E1] dark:border-slate-700">
                <ArrowUpRight size={24} className="text-[#334155] dark:text-[#CBD5E1]" />
              </div>
              <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm sm:text-base text-center mb-3 leading-relaxed">
                {t(
                  "Belum ada transaksi. Yuk mulai catat pengeluaran pertamamu!",
                  "No transactions yet. Let's start tracking your first expense!",
                )}
              </p>
              <button
                className="btn btn-mooduit-outline px-4 py-2 rounded-xl font-bold text-xs sm:text-sm"
                onClick={() => onNavigate("scanner")}
              >
                + {t("Scan Struk AI", "Scan Receipt AI")}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Floating AI Widget & Chat Window */}
      <AnimatePresence>
        {isChatOpen && (
          <motion.div
            initial={isMobile ? { y: "100%" } : { opacity: 0, scale: 0.9, y: 50 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={isMobile ? { y: "100%" } : { opacity: 0, scale: 0.9, y: 50 }}
            transition={{ type: "spring", damping: 25, stiffness: 220 }}
            style={
              isMobile
                ? undefined
                : {
                    width: `${chatBox.width}px`,
                    height: `${chatBox.height}px`,
                    minWidth: "420px",
                    minHeight: "580px",
                    maxWidth: "92vw",
                    maxHeight: "88vh",
                    left: `${chatBox.x}px`,
                    top: `${chatBox.y}px`,
                  }
            }
            className="fixed inset-0 md:inset-auto w-full md:w-auto h-[100dvh] md:h-auto max-h-[100dvh] md:max-h-none flex flex-col overflow-hidden bg-white dark:bg-slate-900 md:rounded-3xl shadow-2xl md:border border-[#CBD5E1] dark:border-slate-700 z-[99999]"
          >
            {/* 8 invisible resize handles (desktop md: and above, 6px thin edges) */}
            <div data-no-drag="true" onPointerDown={startChatResize("n")} className="hidden md:block absolute -top-[3px] left-3 right-3 h-[6px] cursor-n-resize touch-none z-20" />
            <div data-no-drag="true" onPointerDown={startChatResize("s")} className="hidden md:block absolute -bottom-[3px] left-3 right-3 h-[6px] cursor-s-resize touch-none z-20" />
            <div data-no-drag="true" onPointerDown={startChatResize("w")} className="hidden md:block absolute top-3 bottom-3 -left-[3px] w-[6px] cursor-w-resize touch-none z-20" />
            <div data-no-drag="true" onPointerDown={startChatResize("e")} className="hidden md:block absolute top-3 bottom-3 -right-[3px] w-[6px] cursor-e-resize touch-none z-20" />
            <div data-no-drag="true" onPointerDown={startChatResize("nw")} className="hidden md:block absolute -top-[3px] -left-[3px] w-3.5 h-3.5 cursor-nw-resize touch-none z-30" />
            <div data-no-drag="true" onPointerDown={startChatResize("ne")} className="hidden md:block absolute -top-[3px] -right-[3px] w-3.5 h-3.5 cursor-ne-resize touch-none z-30" />
            <div data-no-drag="true" onPointerDown={startChatResize("sw")} className="hidden md:block absolute -bottom-[3px] -left-[3px] w-3.5 h-3.5 cursor-sw-resize touch-none z-30" />
            <div data-no-drag="true" onPointerDown={startChatResize("se")} className="hidden md:block absolute -bottom-[3px] -right-[3px] w-3.5 h-3.5 cursor-se-resize touch-none z-30" />

            {/* INNER LOCKED FLEX CONTAINER (non-edge frame drag supported) */}
            <div
              onPointerDown={startChatDrag}
              className="flex flex-col w-full h-full overflow-hidden md:rounded-3xl"
            >
            {/* HEADER CHAT */}
            <div
              onPointerDown={startChatDrag}
              className="bg-[#112F58] p-4 flex justify-between items-center text-white shrink-0 mooduit-chat-header md:cursor-grab md:active:cursor-grabbing md:select-none"
            >
              <div className="flex items-center gap-2 shrink-0">
                <h3 className="font-bold flex items-center gap-2 mb-0 text-base sm:text-lg text-white whitespace-nowrap">
                  <Sparkles size={20} className="text-[#B9AB8C] shrink-0" />
                  <span className="whitespace-nowrap">MOODUIT AI Advisor</span>
                </h3>
              </div>
              <button 
                type="button"
                aria-label={t("Tutup chat AI", "Close AI chat")}
                onClick={() => {
                  if ("speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                  setIsChatOpen(false);
                }} 
                className="w-8 h-8 p-0 bg-transparent border-0 text-slate-200 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0 mooduit-chat-close"
                style={{ borderRadius: "9999px" }}
              >
                <X size={18} strokeWidth={2.2} />
              </button>
            </div>

            {/* AREA OBROLAN */}
            <div 
              ref={chatScrollRef}
              data-no-drag="true"
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 flex flex-col space-y-3 bg-slate-100 dark:bg-slate-950 cursor-auto select-text"
            >
              {messages.map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: msg.isAi ? -10 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={
                    msg.isAi
                      ? "mr-auto w-full max-w-[92%] min-w-0 shrink-0 h-auto max-h-none overflow-visible box-border bg-white border border-slate-200 p-3.5 shadow-sm text-[#0F172A] dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 break-words"
                      : "ml-auto max-w-[82%] min-w-0 shrink-0 h-auto max-h-none overflow-visible box-border bg-[#112F58] border border-[#112F58] px-3.5 py-2.5 shadow-sm text-white text-sm leading-relaxed break-words"
                  }
                  style={{
                    borderRadius: msg.isAi ? "4px 16px 16px 16px" : "16px 4px 16px 16px",
                  }}
                >
                  {msg.isAi && (
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5 pb-1.5 border-b border-slate-100 dark:border-slate-700/70">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#112F58] dark:text-[#B9AB8C]">
                        <span>✨</span>
                        <span>MOODUIT AI</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => speakMessage(msg.text, i)}
                        className={`p-0 border-0 bg-transparent inline-flex items-center gap-1 cursor-pointer text-[11px] font-medium transition-colors ${
                          speakingMsgIndex === i
                            ? "text-[#112F58] dark:text-[#B9AB8C] font-semibold"
                            : "text-slate-500 hover:text-[#112F58] dark:text-slate-400 dark:hover:text-[#B9AB8C]"
                        }`}
                        title={speakingMsgIndex === i ? t("Hentikan Suara", "Stop Voice") : t("Dengarkan Suara AI", "Listen to AI Voice")}
                        style={{ outline: "none" }}
                      >
                        {speakingMsgIndex === i ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        <span>
                          {speakingMsgIndex === i ? t("Stop", "Stop") : t("Dengarkan", "Listen")}
                        </span>
                      </button>
                    </div>
                  )}

                  <AnimatedMessageText
                    text={msg.text}
                    isAi={msg.isAi}
                    animate={Boolean(msg.isAi && msg.isNew)}
                    renderMarkdown={renderMarkdown}
                    onTick={() => {
                      if (chatScrollRef.current) {
                        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
                      }
                    }}
                    onComplete={() => {
                      setMessages((prev) =>
                        prev.map((m, mi) => (mi === i && m.isNew ? { ...m, isNew: false } : m)),
                      );
                    }}
                  />

                  {/* KARTU HASIL AKSI AI (SERAGAM NAVY/BEIGE + UNDO) */}
                  {msg.executedActions && msg.executedActions.length > 0 && (
                    <div className="flex flex-col">
                      {msg.executedActions.map((act, actIdx) => {
                        let cardKey = `act_${actIdx}`;
                        let badgeText = t("Selesai", "Done");
                        let titleText = t("Aksi Selesai", "Action Completed");
                        let detailText = "";
                        let subDetailText = "";
                        let canUndo = false;

                        if (act.action === "transfer" && act.transfer) {
                          const tr = act.transfer;
                          cardKey = `${tr.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : t("Transfer", "Transfer");
                          titleText = act.undone ? t("Transfer Dibatalkan", "Transfer Undone") : t("Transfer Antar-Dompet", "Wallet Transfer");
                          detailText = `Rp ${Number(tr.amount || 0).toLocaleString("id-ID")}`;
                          subDetailText = `${tr.from_wallet_name} → ${tr.to_wallet_name}`;
                          canUndo = !act.undone;
                        } else if (act.action === "pocket_move" && act.movement) {
                          const mv = act.movement;
                          const isOut = mv.direction === "out";
                          cardKey = `${mv.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : t("Kantong", "Pocket");
                          titleText = act.undone
                            ? t("Mutasi Kantong Dibatalkan", "Pocket Move Undone")
                            : isOut
                            ? t("Tarik dari Kantong", "Withdrawn from Pocket")
                            : t("Alokasi ke Kantong", "Allocated to Pocket");
                          detailText = `Rp ${Number(mv.amount || 0).toLocaleString("id-ID")} • ${mv.pocket_icon} ${mv.pocket_name}`;
                          if (mv.wallet_name) subDetailText = isOut ? `→ ${mv.wallet_name}` : `← ${mv.wallet_name}`;
                          canUndo = !act.undone;
                        } else if (act.action === "pocket_create" && act.pocket) {
                          const pk = act.pocket;
                          cardKey = `${pk.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : t("Kantong Baru", "New Pocket");
                          titleText = act.undone ? t("Kantong Dibatalkan", "Pocket Undone") : t("Kantong Masa Depan Dibuat", "Future Pocket Created");
                          detailText = `${pk.icon} ${pk.name}`;
                          canUndo = !act.undone;
                        } else if ((act.action === "pocket_edit" || act.action === "pocket_delete") && act.pocket) {
                          const pk = act.pocket;
                          const isDel = act.action === "pocket_delete";
                          cardKey = `${pk.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : isDel ? t("Dihapus", "Deleted") : t("Diperbarui", "Updated");
                          titleText = act.undone
                            ? t("Dibatalkan (Undo)", "Undone")
                            : act.label || (isDel ? t("Kantong Dihapus", "Pocket Deleted") : t("Kantong Diperbarui", "Pocket Updated"));
                          detailText = `${pk.icon} ${pk.name}`;
                          canUndo = !act.undone && Boolean(isDel || act.previousData);
                        } else if ((act.action === "wallet_create" || act.action === "wallet_edit" || act.action === "wallet_delete") && act.wallet) {
                          const wl = act.wallet;
                          const isDel = act.action === "wallet_delete";
                          const isCreate = act.action === "wallet_create";
                          cardKey = `${wl.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : isDel ? t("Dihapus", "Deleted") : isCreate ? t("Dompet Baru", "New Wallet") : t("Diperbarui", "Updated");
                          titleText = act.undone
                            ? t("Dibatalkan (Undo)", "Undone")
                            : act.label || (isDel ? t("Dompet Dihapus", "Wallet Deleted") : isCreate ? t("Dompet Baru Dibuat", "New Wallet Created") : t("Dompet Diperbarui", "Wallet Updated"));
                          detailText = `${wl.name} • Rp ${Number(wl.current_balance ?? wl.initial_balance ?? 0).toLocaleString("id-ID")}`;
                          canUndo = !act.undone && Boolean(isCreate || isDel || act.previousData);
                        } else if (act.action === "target_update" || act.action === "budget_update") {
                          cardKey = `${act.action}_${actIdx}`;
                          badgeText = act.action === "budget_update" ? t("Budget", "Budget") : t("Target", "Target");
                          titleText =
                            act.label ||
                            (act.action === "budget_update"
                              ? t("Smart Budget Diperbarui", "Smart Budget Updated")
                              : t("Target Impian Diperbarui", "Dream Target Updated"));
                          if (act.target?.price) {
                            detailText = `${act.target.name} • Rp ${Number(act.target.price).toLocaleString("id-ID")}`;
                          } else if (act.budget?.total_income !== undefined) {
                            detailText = `${t("Anggaran", "Budget")}: Rp ${Number(act.budget.total_income || 0).toLocaleString("id-ID")}`;
                          }
                        } else if ((act.action === "debt_create" || act.action === "debt_pay" || act.action === "debt_delete") && act.debt) {
                          const dbItem = act.debt;
                          cardKey = `${dbItem.id || actIdx}_${actIdx}`;
                          if (act.action === "debt_create") {
                            badgeText = t("Utang Baru", "New Debt");
                            titleText = t("Catatan Utang Ditambahkan", "Debt Recorded");
                            detailText = `${dbItem.name} • -Rp ${Number(dbItem.remaining_amount || dbItem.total_amount || 0).toLocaleString("id-ID")}`;
                          } else if (act.action === "debt_pay") {
                            badgeText = t("Cicilan", "Payment");
                            titleText = t("Cicilan Utang Dicatat", "Debt Payment Logged");
                            detailText = `${dbItem.name} • Rp ${Number(act.paid || 0).toLocaleString("id-ID")}`;
                            subDetailText = `${t("Sisa utang", "Remaining")}: Rp ${Number(dbItem.remaining_amount || 0).toLocaleString("id-ID")}${act.wallet_name ? ` • ${act.wallet_name}` : ""}`;
                          } else {
                            badgeText = t("Dihapus", "Deleted");
                            titleText = t("Catatan Utang Dihapus", "Debt Deleted");
                            detailText = String(dbItem.name || "");
                          }
                        } else if (act.transaction) {
                          const tx = act.transaction;
                          const isIncome = tx?.jenis === "pemasukan";
                          cardKey = `${tx?.id || actIdx}_${actIdx}`;
                          badgeText = act.undone ? t("Dibatalkan", "Undone") : act.action === "edit" ? t("Diubah", "Edited") : t("Tercatat", "Recorded");
                          titleText = act.undone
                            ? t("Dibatalkan (Undo)", "Undone")
                            : act.action === "edit"
                            ? t("Transaksi Diperbarui", "Transaction Updated")
                            : t("Transaksi Tercatat", "Transaction Recorded");
                          detailText = `${isIncome ? "+" : "-"} Rp ${Number(tx?.nominal || 0).toLocaleString("id-ID")} • ${tx?.kategori}`;
                          subDetailText = `${tx?.catatan || ""} (${tx?.tanggal || ""})${tx?.wallet_name ? ` • ${tx.wallet_name}` : ""}`.trim();
                          canUndo = !act.undone;
                        } else {
                          return null;
                        }

                        return (
                          <div
                            key={cardKey}
                            className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                              act.undone
                                ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                : "border-l-[#112F58] dark:border-l-[#B9AB8C]"
                            } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                            style={{ borderRadius: "12px" }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <span className="inline-block bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                                  {badgeText}
                                </span>
                                <div className="text-xs font-semibold text-[#112F58] dark:text-white leading-snug mt-1 break-words">
                                  {titleText}
                                </div>
                                {detailText && (
                                  <div className={`text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums font-medium break-words ${act.undone ? "line-through" : ""}`}>
                                    {detailText}
                                  </div>
                                )}
                                {subDetailText && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                                    {subDetailText}
                                  </div>
                                )}
                              </div>
                              {canUndo && (
                                <button
                                  type="button"
                                  onClick={() => handleUndoExecutedAction(i, actIdx)}
                                  disabled={act.isUndoing}
                                  className="bg-[#B9AB8C] hover:bg-[#A69776] text-[#0A192F] text-xs font-semibold px-2.5 py-1 rounded-lg border-0 cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors"
                                  style={{ borderRadius: "8px" }}
                                >
                                  <RotateCcw size={12} />
                                  {act.isUndoing ? t("Proses...", "Undoing...") : "Undo"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* KARTU KONFIRMASI HAPUS TRANSAKSI (SERAGAM NAVY/BEIGE) */}
                  {msg.pendingDeletes && msg.pendingDeletes.length > 0 && (
                    <div className="flex flex-col">
                      {msg.pendingDeletes.map((delItem, delIdx) => {
                        const tx = delItem.transaction;
                        const isIncome = tx?.jenis === "pemasukan";
                        const isConfirmed = delItem.status === "confirmed";
                        const isCancelled = delItem.status === "cancelled";
                        return (
                          <div
                            key={`${tx?.id || delIdx}_${delIdx}`}
                            className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                              isConfirmed
                                ? "border-l-[#112F58] dark:border-l-[#B9AB8C]"
                                : isCancelled
                                ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                : "border-l-[#B9AB8C] dark:border-l-[#B9AB8C]"
                            } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                            style={{ borderRadius: "12px" }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <span className="inline-block bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                                  {isConfirmed
                                    ? t("Selesai", "Done")
                                    : isCancelled
                                    ? t("Dibatalkan", "Cancelled")
                                    : t("Konfirmasi", "Confirm")}
                                </span>
                                <div className="text-xs font-semibold text-[#112F58] dark:text-white mt-1 leading-snug break-words">
                                  {isConfirmed
                                    ? t("Transaksi Dihapus", "Transaction Deleted")
                                    : isCancelled
                                    ? t("Penghapusan Dibatalkan", "Deletion Cancelled")
                                    : t("Konfirmasi Hapus Transaksi?", "Confirm Delete Transaction?")}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums font-medium break-words">
                                  {tx?.catatan || tx?.kategori} • {isIncome ? "+" : "-"} Rp {Number(tx?.nominal || 0).toLocaleString("id-ID")}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                                  {tx?.kategori} • {tx?.tanggal}
                                </div>
                              </div>
                            </div>

                            {delItem.status === "pending" && (
                              <div className="grid grid-cols-2 gap-2 w-full mt-3">
                                <button
                                  type="button"
                                  disabled={delItem.isProcessing}
                                  onClick={() => handleConfirmDeleteAction(i, delIdx, true)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-[#112F58] hover:bg-[#0A192F] text-white border-0 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {delItem.isProcessing
                                    ? t("Menghapus...", "Deleting...")
                                    : t("Ya, Hapus", "Yes, Delete")}
                                </button>
                                <button
                                  type="button"
                                  disabled={delItem.isProcessing}
                                  onClick={() => handleConfirmDeleteAction(i, delIdx, false)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {t("Batal", "Cancel")}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* KARTU PERSETUJUAN PERUBAHAN AI (APPROVAL GATE: SETUJUI / BATAL + UNDO) */}
                  {msg.pendingApprovals && msg.pendingApprovals.length > 0 && (
                    <div className="flex flex-col">
                      {msg.pendingApprovals.map((appr, apprIdx) => {
                        if (appr.status === "approved") {
                          return (
                            <div
                              key={`${appr.id}_${apprIdx}`}
                              className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                                appr.undone
                                  ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                  : "border-l-[#112F58] dark:border-l-[#B9AB8C]"
                              } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                              style={{ borderRadius: "12px" }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="inline-block bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                                    {appr.undone ? t("Dipulihkan", "Undone") : t("Berhasil Diterapkan", "Applied")}
                                  </span>
                                  <div className="text-xs font-semibold text-[#112F58] dark:text-white leading-snug mt-1 break-words">
                                    {appr.title}
                                  </div>
                                  <div className={`text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words ${appr.undone ? "line-through" : ""}`}>
                                    {appr.summary || appr.description}
                                  </div>
                                </div>
                                {!appr.undone && appr.snapshotId && (
                                  <button
                                    type="button"
                                    onClick={() => handleUndoApprovalAction(i, apprIdx)}
                                    disabled={appr.isUndoing}
                                    className="bg-[#B9AB8C] hover:bg-[#A69776] text-[#0A192F] text-xs font-semibold px-2.5 py-1 rounded-lg border-0 cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors"
                                    style={{ borderRadius: "8px" }}
                                  >
                                    <RotateCcw size={12} />
                                    {appr.isUndoing ? t("Memulihkan...", "Restoring...") : "Undo"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        const isCancelled = appr.status === "cancelled";
                        return (
                          <div
                            key={`${appr.id}_${apprIdx}`}
                            className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                              isCancelled
                                ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                : appr.isDestructive
                                ? "border-l-red-500"
                                : "border-l-[#B9AB8C]"
                            } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                            style={{ borderRadius: "12px" }}
                          >
                            <div className="min-w-0">
                              <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                isCancelled
                                  ? "bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                                  : appr.isDestructive
                                  ? "bg-red-600 text-white"
                                  : "bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F]"
                              }`}>
                                {isCancelled
                                  ? t("Dibatalkan", "Cancelled")
                                  : t("Konfirmasi Aksi", "Confirm Action")}
                              </span>
                              <div className="text-xs font-semibold text-[#112F58] dark:text-white mt-1 leading-snug break-words">
                                {appr.title}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                {appr.description}
                              </div>
                              {appr.details && appr.details.length > 0 && (
                                <div className="mt-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
                                  {appr.details.map((d, di) => (
                                    <div key={di} className="flex items-start justify-between gap-2 px-2.5 py-1.5 text-[11px]">
                                      <span className="text-slate-500 dark:text-slate-400 shrink-0">{d.label}</span>
                                      <span className="font-semibold text-[#0A192F] dark:text-white text-right break-words">{d.value}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {appr.status === "pending" && (
                              <div className="grid grid-cols-2 gap-2 w-full mt-3">
                                <button
                                  type="button"
                                  disabled={appr.isProcessing}
                                  onClick={() => handleConfirmApprovalAction(i, apprIdx, true)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-[#112F58] hover:bg-[#0A192F] text-white border-0 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {appr.isProcessing ? t("Menyimpan...", "Saving...") : t("Iya", "Yes")}
                                </button>
                                <button
                                  type="button"
                                  disabled={appr.isProcessing}
                                  onClick={() => handleConfirmApprovalAction(i, apprIdx, false)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {t("Tidak", "No")}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* KARTU KONFIRMASI & HASIL RESET / HAPUS MASSAL (SERAGAM NAVY/BEIGE + UNDO) */}
                  {msg.pendingBulkActions && msg.pendingBulkActions.length > 0 && (
                    <div className="flex flex-col">
                      {msg.pendingBulkActions.map((bulk, bulkIdx) => {
                        if (bulk.status === "confirmed") {
                          return (
                            <div
                              key={`${bulk.id || bulkIdx}_${bulkIdx}`}
                              className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                                bulk.undone
                                  ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                  : "border-l-[#112F58] dark:border-l-[#B9AB8C]"
                              } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                              style={{ borderRadius: "12px" }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="inline-block bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                                    {bulk.undone ? t("Dipulihkan", "Restored") : t("Selesai", "Completed")}
                                  </span>
                                  <div className="text-xs font-semibold text-[#112F58] dark:text-white leading-snug mt-1 break-words">
                                    {bulk.undone
                                      ? t("Data Berhasil Dipulihkan (Undo)", "Data Restored (Undo)")
                                      : t("Reset & Hapus Massal Selesai", "Bulk Reset Completed")}
                                  </div>
                                  <div className={`text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words ${bulk.undone ? "line-through" : ""}`}>
                                    {bulk.summary || bulk.description}
                                  </div>
                                </div>
                                {!bulk.undone && bulk.snapshotId && (
                                  <button
                                    type="button"
                                    onClick={() => handleUndoBulkAction(i, bulkIdx)}
                                    disabled={bulk.isUndoing}
                                    className="bg-[#B9AB8C] hover:bg-[#A69776] text-[#0A192F] text-xs font-semibold px-2.5 py-1 rounded-lg border-0 cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors"
                                    style={{ borderRadius: "8px" }}
                                  >
                                    <RotateCcw size={12} />
                                    {bulk.isUndoing ? t("Memulihkan...", "Restoring...") : "Undo"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        const isCancelled = bulk.status === "cancelled";
                        return (
                          <div
                            key={`${bulk.id || bulkIdx}_${bulkIdx}`}
                            className={`bg-slate-50 border border-slate-200 border-l-4 shrink-0 h-auto max-h-none overflow-visible break-words ${
                              isCancelled
                                ? "border-l-slate-400 dark:border-l-slate-500 opacity-80"
                                : "border-l-[#B9AB8C] dark:border-l-[#B9AB8C]"
                            } p-3 mt-2.5 dark:bg-slate-900/80 dark:border-slate-700 font-sans`}
                            style={{ borderRadius: "12px" }}
                          >
                            <div className="min-w-0">
                              <span className="inline-block bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                                {isCancelled ? t("Dibatalkan", "Cancelled") : t("Persetujuan Perubahan", "Approval Required")}
                              </span>
                              <div className="text-xs font-semibold text-[#112F58] dark:text-white mt-1 leading-snug break-words">
                                {isCancelled
                                  ? t("Aksi Massal Dibatalkan", "Bulk Action Cancelled")
                                  : bulk.title}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                {bulk.description}
                              </div>
                            </div>

                            {bulk.status === "pending" && (
                              <div className="grid grid-cols-2 gap-2 w-full mt-3">
                                <button
                                  type="button"
                                  disabled={bulk.isProcessing}
                                  onClick={() => handleConfirmBulkAction(i, bulkIdx, true)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-[#112F58] hover:bg-[#0A192F] text-white border-0 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {bulk.isProcessing
                                    ? t("Memproses...", "Processing...")
                                    : t("Iya", "Yes")}
                                </button>
                                <button
                                  type="button"
                                  disabled={bulk.isProcessing}
                                  onClick={() => handleConfirmBulkAction(i, bulkIdx, false)}
                                  className="w-full min-w-0 text-xs font-semibold py-2 px-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 cursor-pointer disabled:opacity-60 transition-colors break-words"
                                  style={{ borderRadius: "8px" }}
                                >
                                  {t("Tidak", "No")}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              ))}
              {isTyping && (
                <div
                  className={`mr-auto shrink-0 h-auto max-h-none overflow-visible p-2.5 px-3.5 shadow-sm border ${darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-white border-slate-200 text-[#0A192F]"}`}
                  style={{ borderRadius: "4px 16px 16px 16px" }}
                >
                  <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                    <Sparkles size={15} className="text-[#112F58] dark:text-[#B9AB8C] animate-pulse shrink-0" />
                    <span>{t("Sedang memproses dengan AI Agent...", "Processing with AI Agent...")}</span>
                  </div>
                </div>
              )}
            </div>

            {/* INPUT AREA */}
            <div className={`p-3 border-t shrink-0 ${darkMode ? "bg-slate-900 border-slate-700" : "bg-white border-[#CBD5E1]"}`}>
              {isListening && (
                <div className="mb-2 px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-950 border border-[#B91C1C] dark:border-[#F87171] flex items-center gap-2 text-[#B91C1C] dark:text-[#F87171] text-xs sm:text-sm font-semibold">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] dark:bg-[#F87171] animate-ping shrink-0" />
                  <span>{t("🎙️ Bicara sekarang... MOODUIT sedang mendengarkan", "🎙️ Speak now... MOODUIT is listening")}</span>
                </div>
              )}
              <div className="flex items-center gap-2 mooduit-chat-input-wrapper bg-slate-100 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-2xl px-3 py-2">
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="bg-transparent border-0 outline-none focus:ring-0 resize-none shadow-none p-0 pr-2 flex-1 min-w-0 text-[#0A192F] dark:text-white placeholder:text-[#334155] dark:placeholder:text-[#CBD5E1] text-sm sm:text-base font-medium leading-normal"
                  placeholder={isListening ? t("Mendengarkan suara kamu...", "Listening to your voice...") : t("Catat, edit, hapus, atau tanya saldo...", "Log, edit, delete, or check balance...")}
                  style={{
                    minHeight: "44px",
                    maxHeight: "120px",
                    outline: "none",
                    border: 0,
                    boxShadow: "none",
                    background: "transparent",
                  }}
                />
                <button
                  type="button"
                  onClick={toggleListening}
                  className={`p-2 rounded-full border-0 transition-all flex items-center justify-center shrink-0 cursor-pointer bg-transparent ${
                    isListening
                      ? "text-[#B91C1C] dark:text-[#F87171]"
                      : "text-[#0A192F] dark:text-white"
                  }`}
                  title={isListening ? t("Hentikan Merekam", "Stop Recording") : t("Kirim Pesan Suara (Voice Note)", "Voice Input")}
                  style={{ width: "38px", height: "38px" }}
                >
                  {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
                <button
                  type="button"
                  onClick={handleSendMessage}
                  disabled={!chatInput.trim() || isTyping}
                  className={`p-2 rounded-xl border-0 transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                    chatInput.trim() && !isTyping
                      ? "bg-[#112F58] text-white"
                      : "bg-slate-200 dark:bg-slate-700 text-[#334155] dark:text-[#CBD5E1] cursor-not-allowed"
                  }`}
                  style={{ width: "38px", height: "38px" }}
                  title={t("Kirim Pesan", "Send Message")}
                >
                  <Send size={18} />
                </button>
              </div>
            </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating AI Toggle Button */}
      {!(isMobile && isChatOpen) && (
        <div 
          className="position-fixed end-0 m-4 d-flex flex-column align-items-end"
          style={{
            zIndex: 1050,
            bottom: isMobile ? "85px" : "20px",
            right: "20px",
            transform: `translate(${pos.x}px, ${pos.y}px)`,
            transition: isDragging.current ? "none" : "transform 0.15s ease-out",
            touchAction: "none"
          }}
        >
          <motion.button
            className={`btn rounded-circle p-3 shadow-lg border border-white border-2 transition-all duration-200 floating-ai-btn ${
              isChatOpen
                ? "bg-white text-primary-mooduit"
                : "bg-white text-[#112F58] hover:bg-gray-100"
            }`}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ touchAction: "none", cursor: isDragging.current ? "grabbing" : "grab" }}
            title="Tanya AI Mooduit"
          >
            {isChatOpen ? (
              <X size={28} />
            ) : (
              <Sparkles size={28} className="animate-pulse" />
            )}
          </motion.button>
        </div>
      )}

      {/* Edit Modal Target Impian */}
      <AnimatePresence>
        {isEditModalOpen && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center px-3"
            role="presentation"
            onClick={() => {
              setIsEditModalOpen(false);
              setEditTargetId(null);
            }}
            style={{
              zIndex: 2000,
              backgroundColor: "rgba(0,0,0,0.4)",
              backdropFilter: "blur(4px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-xl w-100 border border-slate-200 dark:border-slate-700"
              style={{ maxWidth: "440px" }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-dream-target-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h3 id="edit-dream-target-title" className="fw-800 text-primary-mooduit dark:text-white text-xl sm:text-2xl mb-0">
                  {t("Edit Target Impian", "Edit Dream Target")}
                </h3>
                <button
                  type="button"
                  className="w-9 h-9 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                  aria-label={t("Tutup popup edit target", "Close edit target popup")}
                  onClick={() => {
                    setIsEditModalOpen(false);
                    setEditTargetId(null);
                  }}
                >
                  <X size={20} strokeWidth={2.3} />
                </button>
              </div>

              <div className="space-y-3 mb-4">
                <div>
                  <label className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold mb-1 block">
                    {t("Nama Target Impian", "Target Name")}
                  </label>
                  <input
                    type="text"
                    className="form-control rounded-xl text-sm sm:text-base bg-white dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold"
                    value={editNama}
                    onChange={(e) => setEditNama(e.target.value)}
                    placeholder="Contoh: Beli Laptop Baru"
                  />
                </div>

                <div>
                  <label className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold mb-1 block">
                    {t("Target Harga (Rp)", "Target Price (IDR)")}
                  </label>
                  <input
                    type="text"
                    className="form-control rounded-xl text-sm sm:text-base bg-white dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold"
                    value={editHarga}
                    onChange={(e) => setEditHarga(formatInput(e.target.value))}
                    placeholder="Contoh: 15.000.000"
                  />
                </div>
              </div>

              <div className="d-flex align-items-stretch gap-2">
                {editTargetId !== null && (
                  <button
                    type="button"
                    className="rounded-xl px-3 py-2 d-flex align-items-center justify-content-center gap-2 text-xs sm:text-sm font-bold bg-[#B91C1C] text-white border-0"
                    style={{
                      flex: 1,
                      minHeight: "44px",
                    }}
                    title={t("Hapus", "Delete")}
                    aria-label={t("Hapus target impian", "Delete dream target")}
                    onClick={(e) => handleDeleteItem(editTargetId, e)}
                  >
                    <Trash2 size={17} />
                    {t("Hapus", "Delete")}
                  </button>
                )}
                <button
                  type="button"
                  className="rounded-xl px-4 py-2 text-xs sm:text-sm font-bold bg-[#112F58] text-white border-0"
                  style={{
                    flex: 1,
                    minHeight: "44px",
                  }}
                  onClick={handleUpdateItem}
                >
                  {t("Simpan", "Save")}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal Target Impian */}
      <AnimatePresence>
        {targetToDelete && (
          <motion.div
            className="fixed inset-0 z-[2200] flex items-center justify-center bg-[#112F58]/55 backdrop-blur-sm p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="presentation"
            onClick={() => {
              if (!isDeletingTarget) setTargetToDelete(null);
            }}
          >
            <motion.div
              className="relative w-full max-w-[420px] overflow-hidden rounded-[28px] bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 shadow-2xl"
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: "spring", damping: 25, stiffness: 320 }}
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={isDeletingTarget}
                onClick={() => setTargetToDelete(null)}
                aria-label={t("Tutup konfirmasi hapus", "Close delete confirmation")}
                className="absolute right-4 top-4 w-9 h-9 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0 disabled:cursor-not-allowed"
                style={{ borderRadius: "9999px" }}
              >
                <X size={20} strokeWidth={2.3} />
              </button>

              <div className="px-5 pb-6 pt-7 text-center sm:px-7">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-[#B91C1C] dark:bg-red-950/40 dark:text-[#F87171] ring-1 ring-red-200 dark:ring-red-900/50">
                  <Trash2 size={26} strokeWidth={2.2} />
                </div>
                <h3 className="mb-1.5 text-lg font-extrabold text-[#0A192F] dark:text-white sm:text-xl">
                  {t("Hapus Target Impian?", "Delete Dream Target?")}
                </h3>
                <p className="mx-auto mb-4 text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                  {t(
                    "Target yang dihapus tidak dapat dikembalikan.",
                    "Deleted targets cannot be restored.",
                  )}
                </p>

                <div className="mb-5 rounded-2xl border border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] px-4 py-3 text-left flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-[#0A192F] dark:text-white truncate">
                    {getDreamTargetName(targetToDelete) || t("Target Impian", "Dream Target")}
                  </span>
                  <span className="text-sm font-extrabold text-[#112F58] dark:text-[#B9AB8C] shrink-0">
                    Rp {getDreamTargetPrice(targetToDelete).toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isDeletingTarget}
                    onClick={() => setTargetToDelete(null)}
                    className="min-h-11 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-bold text-[#0A192F] dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed"
                  >
                    {t("Batal", "Cancel")}
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingTarget}
                    onClick={confirmDeleteTarget}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border-0 bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 cursor-pointer disabled:cursor-wait"
                  >
                    <Trash2 size={16} />
                    {isDeletingTarget ? t("Menghapus...", "Deleting...") : t("Hapus", "Delete")}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Modal Target Impian */}
      <AnimatePresence>
        {isTargetModalOpen && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center px-3"
            style={{
              zIndex: 2000,
              backgroundColor: "rgba(0,0,0,0.5)",
              backdropFilter: "blur(4px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-xl w-100 border border-[#CBD5E1] dark:border-slate-700"
              style={{ maxWidth: "440px" }}
            >
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h3 className="fw-800 text-[#0A192F] dark:text-white text-xl sm:text-2xl mb-0">
                  {t("Tambah Target Impian Baru", "Add New Dream Target")}
                </h3>
                <button
                  type="button"
                  className="btn-close dark:filter dark:invert"
                  onClick={() => setIsTargetModalOpen(false)}
                />
              </div>

              <div className="space-y-3 mb-4">
                <div>
                  <label className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold mb-1 block">
                    {t("Nama Impian", "Dream Target Name")}
                  </label>
                  <input
                    type="text"
                    className="form-control rounded-xl text-sm sm:text-base bg-white dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold"
                    value={newTargetName}
                    onChange={(e) => setNewTargetName(e.target.value)}
                    placeholder="Contoh: Beli Sepeda Lipat"
                  />
                </div>

                <div>
                  <label className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold mb-1 block">
                    {t("Target Harga (Rp)", "Target Price (IDR)")}
                  </label>
                  <input
                    type="text"
                    className="form-control rounded-xl text-sm sm:text-base bg-white dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold"
                    value={newTargetPrice}
                    onChange={(e) => setNewTargetPrice(formatInput(e.target.value))}
                    placeholder="Contoh: 5.000.000"
                  />
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn bg-slate-100 dark:bg-slate-700 text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold"
                  onClick={() => setIsTargetModalOpen(false)}
                >
                  {t("Batal", "Cancel")}
                </button>
                <button
                  type="button"
                  disabled={!newTargetName || !newTargetPrice}
                  className="btn rounded-xl px-4 py-2 text-xs sm:text-sm font-bold bg-[#112F58] text-white border-0 shadow-sm disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-700 dark:disabled:text-slate-300"
                  onClick={handleAddTarget}
                >
                  {t("Tambah Target", "Add Target")}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Celebration Modal Target Impian Tercapai */}
      <AnimatePresence>
        {isCelebrationOpen && selectedTargetForCelebration && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center px-3"
            style={{
              zIndex: 2000,
              backgroundColor: "rgba(0,0,0,0.5)",
              backdropFilter: "blur(5px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-2xl w-100 text-center border border-[#CBD5E1] dark:border-slate-700"
              style={{ maxWidth: "440px" }}
            >
              <div className="text-5xl mb-3 animate-bounce">🎉</div>
              <h3 className="fw-800 text-[#0A192F] dark:text-white text-xl sm:text-2xl mb-2">
                {t("Selamat, Impianmu Tercapai!", "Congratulations, You Reached Your Dream!")}
              </h3>
              <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm sm:text-base leading-relaxed mb-4">
                {t(
                  `Hebat! Dana untuk "${getDreamTargetName(selectedTargetForCelebration)}" sudah terkumpul 100%. Semoga pembeliannya bermanfaat dan menjadi awal tercapainya impian-impian berikutnya.`,
                  `Amazing! The funds for "${getDreamTargetName(selectedTargetForCelebration)}" are now 100% complete. May your purchase be useful and mark the beginning of many more dreams achieved.`
                )}
              </p>

              <div className="d-flex justify-content-center">
                <button
                  type="button"
                  disabled={isCompletingTarget}
                  className="btn rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold bg-[#112F58] text-white border-0"
                  onClick={handleCompleteTarget}
                >
                  {isCompletingTarget
                    ? t("Menyelesaikan...", "Completing...")
                    : `🎊 ${t("Mantap, Selesaikan Target", "Awesome, Complete Target")}`}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Nyicil Target Impian */}
      <AnimatePresence>
        {isNyicilModalOpen && selectedTargetForNyicil && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center px-3"
            role="presentation"
            onPointerDown={(event) => {
              if (!isSavingInstallment && event.target === event.currentTarget) {
                setIsNyicilModalOpen(false);
              }
            }}
            onClick={(event) => {
              if (!isSavingInstallment && event.target === event.currentTarget) {
                setIsNyicilModalOpen(false);
              }
            }}
            style={{
              zIndex: 2000,
              backgroundColor: "rgba(0,0,0,0.5)",
              backdropFilter: "blur(5px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-2xl w-100 border border-[#CBD5E1] dark:border-slate-700"
              style={{ maxWidth: "420px" }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="installment-dream-target-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h3 id="installment-dream-target-title" className="fw-800 text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0">
                  {t("Nyicil", "Installment")}
                </h3>
                <button
                  type="button"
                  className="w-9 h-9 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0 disabled:cursor-not-allowed"
                  style={{ borderRadius: "9999px" }}
                  aria-label={t("Tutup popup cicilan", "Close installment popup")}
                  onClick={() => {
                    if (!isSavingInstallment) setIsNyicilModalOpen(false);
                  }}
                  disabled={isSavingInstallment}
                >
                  <X size={20} strokeWidth={2.3} />
                </button>
              </div>

              <div className="mb-4">
                <label className="text-xs sm:text-sm font-bold text-[#334155] dark:text-[#CBD5E1] mb-1 block">
                  {t("Nominal Cicilan (Rp)", "Installment Amount (IDR)")}
                </label>
                <input
                  type="text"
                  className="form-control rounded-xl text-base bg-white dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-bold"
                  placeholder="Contoh: 100.000"
                  value={nyicilNominal}
                  onChange={(e) => setNyicilNominal(formatInput(e.target.value))}
                  disabled={isSavingInstallment}
                />
              </div>

              <div className="d-flex justify-content-end">
                <button
                  type="button"
                  disabled={!nyicilNominal || isSavingInstallment}
                  className="w-100 px-4 py-2.5 bg-[#112F58] text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-[#1a447d] transition-all border-0 cursor-pointer disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-700 dark:disabled:text-slate-300"
                  onClick={handleSetorNyicil}
                  aria-busy={isSavingInstallment}
                >
                  <span className="d-flex align-items-center justify-content-center gap-2">
                    {isSavingInstallment && <Loader2 size={17} className="animate-spin" />}
                    {isSavingInstallment ? t("Menyimpan cicilan...", "Saving installment...") : t("Simpan Cicilan", "Save Installment")}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Daily Streak Celebration Modal */}
      <AnimatePresence>
        {showCelebration && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center px-3"
            style={{
              zIndex: 99999,
              backgroundColor: "rgba(0,0,0,0.6)",
              backdropFilter: "blur(6px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-2xl w-100 text-center border border-[#CBD5E1] dark:border-slate-700"
              style={{ maxWidth: "420px" }}
            >
              <div className="position-relative d-flex align-items-center justify-content-center mb-3" style={{ height: "82px" }}>
                <motion.div
                  className="position-absolute rounded-circle"
                  style={{ width: "72px", height: "72px", background: "rgba(251,146,60,0.22)", filter: "blur(10px)" }}
                  animate={{ scale: [0.82, 1.18, 0.9, 1.12, 0.82], opacity: [0.35, 0.75, 0.45, 0.7, 0.35] }}
                  transition={{ duration: 1.45, repeat: Infinity, ease: "easeInOut" }}
                />
                <motion.div
                  className="position-relative text-6xl"
                  style={{ filter: "drop-shadow(0 8px 12px rgba(249,115,22,0.35))", transformOrigin: "50% 85%" }}
                  animate={{ y: [2, -7, 1, -4, 2], scale: [0.96, 1.08, 1, 1.05, 0.96], rotate: [-3, 3, -2, 2, -3] }}
                  transition={{ duration: 1.15, repeat: Infinity, ease: "easeInOut" }}
                >
                  🔥
                </motion.div>
              </div>
              <h3 className="fw-800 text-[#0A192F] dark:text-white text-2xl mb-1">
                {streakCount === 1
                  ? t("Streak Dimulai! 🔥", "Streak Started! 🔥")
                  : streakIncreasedToday
                  ? t("Streak Bertambah! 🔥", "Streak Increased! 🔥")
                  : t("Streak Menyala! 🔥", "Streak is Glowing! 🔥")}
              </h3>
              <div
                className="inline-block px-4 py-1.5 font-extrabold rounded-full text-sm mb-3"
                style={{
                  backgroundColor: streakCount === 1 ? "#ffffff" : (darkMode ? "#431407" : "#ffedd5"),
                  color: streakCount === 1 ? "#ea580c" : (darkMode ? "#fb923c" : "#c2410c"),
                  border: streakCount === 1 ? "1px solid #fed7aa" : "1px solid transparent",
                  boxShadow: streakCount === 1 ? "0 5px 14px rgba(234,88,12,0.12)" : "none",
                }}
              >
                {streakCount === 1
                  ? t("1 Hari", "1 Day")
                  : `${streakCount} ${t("Hari Beruntun", "Day Streak")}`}
              </div>
              <p 
                className="text-sm sm:text-base font-bold mb-0 leading-relaxed italic transition-colors"
                style={{ color: darkMode ? '#ffffff' : '#0A192F' }}
              >
                {streakCount === 1 ? (
                  t(
                    "Langkah awal yang bagus! Catatan pertamamu hari ini resmi menyalakan streak. Yuk lanjutkan besok!",
                    "Great first step! Your first log today officially started your streak. Keep it going tomorrow!"
                  )
                ) : isMotivationLoading ? (
                  <span className="italic animate-pulse" style={{ color: darkMode ? '#CBD5E1' : '#334155' }}>
                    {t("Menyiapkan motivasi khusus dari AI...", "Preparing AI motivation...")}
                  </span>
                ) : aiMotivationText ? (
                  aiMotivationText
                ) : (
                  language === "en" ? motivationQuotes[quoteIndex].en : motivationQuotes[quoteIndex].id
                )}
              </p>

              <button
                type="button"
                className="w-full py-2.5 bg-[#112F58] text-white font-bold rounded-xl text-sm hover:bg-[#1a447d] transition-all border-0 cursor-pointer shadow-md mt-4"
                onClick={handleCloseCelebration}
              >
                {t("Lanjutkan Catat Keuangan", "Continue")}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Tambah / Edit Dompet Aktif */}
      <AnimatePresence>
        {isWalletModalOpen && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.form
              onSubmit={handleSaveWallet}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.18 }}
              className="max-w-lg w-full max-h-[88vh] overflow-y-auto rounded-2xl p-6 shadow-2xl border border-slate-200 bg-white dark:bg-slate-900 dark:border-slate-700 space-y-5"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-extrabold tracking-tight text-[#0A192F] dark:text-white mb-0">
                  {editingWallet ? t("Edit Dompet Aktif", "Edit Active Wallet") : t("Tambah Dompet Aktif", "Add Active Wallet")}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setIsWalletModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* Fintech Preview Card */}
              {(() => {
                const previewStyle = getWalletCardStyle(walletFormPreset);
                const sheenColor = previewStyle.isLight
                  ? "rgba(255, 255, 255, 0.55)"
                  : "rgba(255, 255, 255, 0.22)";
                return (
                  <div
                    style={{
                      background: previewStyle.background,
                      color: previewStyle.textColor,
                      border: previewStyle.borderColor !== "transparent" ? `1px solid ${previewStyle.borderColor}` : "none",
                    }}
                    className="rounded-2xl p-4 shadow-md relative overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        background: `radial-gradient(circle at top right, ${sheenColor} 0%, transparent 65%)`,
                      }}
                      className="pointer-events-none absolute -top-8 -right-8 w-40 h-40 rounded-full"
                    />
                    <div
                      aria-hidden="true"
                      style={{
                        background: `radial-gradient(circle at bottom left, ${previewStyle.isLight ? "rgba(10,25,47,0.06)" : "rgba(185,171,140,0.18)"} 0%, transparent 65%)`,
                      }}
                      className="pointer-events-none absolute -bottom-10 -left-10 w-36 h-36 rounded-full"
                    />
                    <div className="relative z-10 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          style={{ color: previewStyle.subTextColor }}
                          className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-90"
                        >
                          {t("DOMPET AKTIF", "ACTIVE WALLET")}
                        </span>
                      </div>
                      <div>
                        <div
                          style={{ color: previewStyle.textColor }}
                          className="text-sm font-semibold truncate opacity-95"
                        >
                          {walletFormName || t("Nama Dompet / Sumber Dana", "Wallet / Funding Source")}
                        </div>
                        <div
                          style={{ color: previewStyle.textColor }}
                          className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 tabular-nums"
                        >
                          Rp {(Number(walletFormBalance.replace(/\D/g, "")) || 0).toLocaleString("id-ID")}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 2-Column Form Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    {t("Nama Dompet / Sumber Dana", "Wallet / Funding Source")}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={walletFormName}
                    onChange={(e) => setWalletFormName(e.target.value)}
                    placeholder={t("Misal: BCA, GoPay, Tunai", "e.g., BCA, GoPay, Cash")}
                    className="w-full rounded-xl px-3 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-300 dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-[#112F58]/30 focus:border-[#112F58] dark:focus:border-[#B9AB8C]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    {t("SALDO DOMPET (RP)", "WALLET BALANCE (RP)")}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={walletFormBalance}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, "");
                      setWalletFormBalance(raw ? Number(raw).toLocaleString("id-ID") : "");
                    }}
                    placeholder="0"
                    className="w-full rounded-xl px-3 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-300 dark:border-slate-600 text-[#0A192F] dark:text-white font-bold text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#112F58]/30 focus:border-[#112F58] dark:focus:border-[#B9AB8C]"
                  />
                </div>
              </div>

              {/* Minimalist Color Swatch Picker (1 row: 6 circles + rainbow '+') */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#334155] dark:text-[#CBD5E1] mb-0">
                    {t("Warna Kartu", "Card Color")}
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {isCustomColorOpen
                      ? t("Kustom aktif", "Custom active")
                      : WALLET_GRADIENT_PRESETS.find((p) => p.key === walletFormPreset)?.label || t("Kustom", "Custom")}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {WALLET_GRADIENT_PRESETS.map((preset) => {
                    const isSelected = walletFormPreset === preset.key && !isCustomColorOpen;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        aria-label={preset.label}
                        title={preset.label}
                        onClick={() => {
                          setWalletFormPreset(preset.key);
                          setIsCustomColorOpen(false);
                        }}
                        style={{
                          background: `linear-gradient(135deg, ${preset.from} 0%, ${preset.to} 100%)`,
                          borderRadius: "10px",
                        }}
                        className={`w-9 h-9 rounded-xl shrink-0 cursor-pointer flex items-center justify-center border-2 transition-transform hover:scale-105 ${
                          isSelected
                            ? "border-white dark:border-slate-900 ring-2 ring-[#112F58] dark:ring-[#B9AB8C] scale-105"
                            : "border-transparent"
                        }`}
                      >
                        {isSelected && <Check size={16} className="text-white drop-shadow" strokeWidth={3} />}
                      </button>
                    );
                  })}

                  {(() => {
                    const isCustomActive =
                      isValidRichGradient(walletFormPreset) ||
                      isValidCustomGradient(walletFormPreset) ||
                      isValidHexColor(walletFormPreset);
                    return (
                      <button
                        type="button"
                        aria-label={t("Warna Kustom", "Custom Color")}
                        title={t("Warna Kustom (Solid / Gradient)", "Custom Color (Solid / Gradient)")}
                        onClick={() => {
                          setIsCustomColorOpen((prev) => {
                            const nextOpen = !prev;
                            if (nextOpen && !isCustomActive) {
                              if (customColorTab === "solid") {
                                setWalletFormPreset(customSolidHex.toUpperCase());
                              } else {
                                setWalletFormPreset(
                                  buildGradientColorValue(customGradientDir, customGradientStops)
                                );
                              }
                            }
                            return nextOpen;
                          });
                        }}
                        style={{
                          background:
                            "conic-gradient(from 0deg, #EF4444, #F59E0B, #EAB308, #22C55E, #06B6D4, #3B82F6, #8B5CF6, #EC4899, #EF4444)",
                          borderRadius: "10px",
                        }}
                        className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center cursor-pointer border-2 transition-transform hover:scale-105 ${
                          isCustomActive || isCustomColorOpen
                            ? "border-white dark:border-slate-900 ring-2 ring-[#112F58] dark:ring-[#B9AB8C]"
                            : "border-white dark:border-slate-700 shadow-sm"
                        }`}
                      >
                        <span
                          style={{ borderRadius: "6px" }}
                          className="w-5 h-5 rounded-md bg-white dark:bg-slate-900 flex items-center justify-center shadow-sm"
                        >
                          <Plus size={12} className="text-[#0A192F] dark:text-white" strokeWidth={3} />
                        </span>
                      </button>
                    );
                  })()}
                </div>

                {/* Canva-style Custom Color Panel (Live Preview, NO Apply button) */}
                {isCustomColorOpen && (
                  <div className="mt-3 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A]">
                    {/* Solid / Gradient tabs (outer-only rounded corners) */}
                    <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 mb-3">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomColorTab("solid");
                          setWalletFormPreset(customSolidHex.toUpperCase());
                        }}
                        style={{ borderRadius: "8px 0 0 8px" }}
                        className={`flex-1 py-1.5 rounded-l-lg rounded-r-none hover:rounded-l-lg hover:rounded-r-none text-xs font-bold cursor-pointer border-0 transition-all ${
                          customColorTab === "solid"
                            ? "bg-white dark:bg-[#112F58] text-[#0A192F] dark:text-white shadow-sm"
                            : "bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-slate-700/60"
                        }`}
                      >
                        Solid
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomColorTab("gradient");
                          setWalletFormPreset(
                            buildGradientColorValue(customGradientDir, customGradientStops)
                          );
                        }}
                        style={{ borderRadius: "0 8px 8px 0" }}
                        className={`flex-1 py-1.5 rounded-r-lg rounded-l-none hover:rounded-r-lg hover:rounded-l-none text-xs font-bold cursor-pointer border-0 transition-all ${
                          customColorTab === "gradient"
                            ? "bg-white dark:bg-[#112F58] text-[#0A192F] dark:text-white shadow-sm"
                            : "bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-slate-700/60"
                        }`}
                      >
                        Gradient
                      </button>
                    </div>

                    {customColorTab === "solid" ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2.5">
                          <label className="relative w-9 h-9 rounded-xl overflow-hidden border-2 border-slate-300 dark:border-slate-500 shrink-0 cursor-pointer shadow-sm" style={{ borderRadius: "10px" }}>
                            <input
                              type="color"
                              value={customSolidHex}
                              onChange={(e) => {
                                const hex = e.target.value.toUpperCase();
                                setCustomSolidHex(hex);
                                setCustomSolidInput(hex);
                                setWalletFormPreset(hex);
                              }}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <span
                              className="block w-full h-full"
                              style={{ backgroundColor: customSolidHex }}
                            />
                          </label>
                          <div className="flex-1 min-w-0">
                            <span className="block text-[10px] font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                              Hex Color
                            </span>
                            <input
                              type="text"
                              value={customSolidInput}
                              maxLength={7}
                              placeholder="#112F58"
                              onChange={(e) => {
                                const raw = e.target.value.toUpperCase();
                                const normalized = raw.startsWith("#") ? raw : `#${raw.replace(/[^0-9A-F]/gi, "")}`;
                                const clipped = normalized.slice(0, 7);
                                setCustomSolidInput(clipped);
                                if (isValidHexColor(clipped)) {
                                  setCustomSolidHex(clipped);
                                  setWalletFormPreset(clipped);
                                }
                              }}
                              onBlur={() => setCustomSolidInput(customSolidHex)}
                              className="w-full rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-mono font-bold text-[#0A192F] dark:text-white focus:outline-none focus:border-[#112F58]"
                            />
                          </div>
                        </div>

                        <div>
                          <span className="block text-[10px] font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                            {t("Warna Cepat", "Quick Colors")}
                          </span>
                          <div className="flex items-center gap-2 flex-wrap">
                            {SOLID_COLOR_PALETTE.map((hex) => {
                              const selected = customSolidHex.toUpperCase() === hex.toUpperCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={hex}
                                  onClick={() => {
                                    const up = hex.toUpperCase();
                                    setCustomSolidHex(up);
                                    setCustomSolidInput(up);
                                    setWalletFormPreset(up);
                                  }}
                                  style={{ backgroundColor: hex, borderRadius: "8px" }}
                                  className={`w-7 h-7 rounded-lg shrink-0 cursor-pointer border-2 transition-transform hover:scale-110 ${
                                    selected
                                      ? "border-white dark:border-slate-900 ring-2 ring-[#112F58] dark:ring-[#B9AB8C]"
                                      : "border-black/10 dark:border-white/20"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* Gradient Colors (2-3 circular swatches + '+' add button) */}
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-2">
                            Gradient Colors
                          </span>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            {customGradientStops.map((stopHex, stopIdx) => (
                              <div key={`stop-${stopIdx}`} className="relative">
                                <label
                                  title={stopHex}
                                  className="relative block w-9 h-9 rounded-full overflow-hidden border-2 border-white dark:border-slate-600 shadow-sm ring-1 ring-black/15 cursor-pointer hover:scale-105 transition-transform"
                                >
                                  <input
                                    type="color"
                                    value={stopHex}
                                    onChange={(e) => {
                                      const hex = e.target.value.toUpperCase();
                                      const nextStops = customGradientStops.map((c, idx) =>
                                        idx === stopIdx ? hex : c
                                      );
                                      setCustomGradientStops(nextStops);
                                      setWalletFormPreset(
                                        buildGradientColorValue(customGradientDir, nextStops)
                                      );
                                    }}
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                  />
                                  <span
                                    className="block w-full h-full"
                                    style={{ backgroundColor: stopHex }}
                                  />
                                </label>
                                {customGradientStops.length > 2 && (
                                  <button
                                    type="button"
                                    aria-label={t("Hapus warna", "Remove color")}
                                    onClick={() => {
                                      const nextStops = customGradientStops.filter((_, idx) => idx !== stopIdx);
                                      setCustomGradientStops(nextStops);
                                      setWalletFormPreset(
                                        buildGradientColorValue(customGradientDir, nextStops)
                                      );
                                    }}
                                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white border border-white flex items-center justify-center cursor-pointer p-0"
                                  >
                                    <X size={9} strokeWidth={3} />
                                  </button>
                                )}
                              </div>
                            ))}

                            {customGradientStops.length < 3 && (
                              <button
                                type="button"
                                aria-label={t("Tambah warna gradasi", "Add gradient stop")}
                                onClick={() => {
                                  const nextStops = [...customGradientStops, "#0F766E"];
                                  setCustomGradientStops(nextStops);
                                  setWalletFormPreset(
                                    buildGradientColorValue(customGradientDir, nextStops)
                                  );
                                }}
                                className="w-9 h-9 rounded-full border-2 border-dashed border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800 text-[#0A192F] dark:text-white flex items-center justify-center cursor-pointer hover:border-[#112F58] dark:hover:border-[#B9AB8C] transition-colors"
                              >
                                <Plus size={15} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Style (4 gradient direction thumbnail boxes) */}
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-2">
                            Style
                          </span>
                          <div className="grid grid-cols-4 gap-2">
                            {GRADIENT_STYLE_OPTIONS.map((opt) => {
                              const active = customGradientDir === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  aria-label={opt.label}
                                  title={opt.label}
                                  onClick={() => {
                                    setCustomGradientDir(opt.key);
                                    setWalletFormPreset(
                                      buildGradientColorValue(opt.key, customGradientStops)
                                    );
                                  }}
                                  style={{
                                    background: buildGradientCss(opt.key, customGradientStops),
                                  }}
                                  className={`h-10 rounded-xl cursor-pointer border-2 transition-all ${
                                    active
                                      ? "border-[#112F58] dark:border-[#B9AB8C] ring-2 ring-[#B9AB8C]/60 scale-[1.03]"
                                      : "border-black/10 dark:border-white/15 opacity-85 hover:opacity-100"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 dark:border-slate-700 pt-4 flex items-center justify-between gap-3">
                {editingWallet && (
                  <button
                    type="button"
                    disabled={isSavingWallet}
                    onClick={handleDeleteWallet}
                    className="px-4 py-2.5 rounded-xl bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800 dark:hover:bg-red-900/50 font-semibold text-sm cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    <Trash2 size={15} />
                    <span>{t("Hapus", "Delete")}</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingWallet}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-semibold text-sm border-0 cursor-pointer transition-colors"
                >
                  {isSavingWallet ? t("Menyimpan...", "Saving...") : t("Simpan Dompet", "Save Wallet")}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Transfer Antar-Dompet */}
      <AnimatePresence>
        {isTransferModalOpen && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.form
              onSubmit={handleSaveTransfer}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0A192F] dark:text-white mb-0 flex items-center gap-2">
                  <ArrowLeftRight size={18} />
                  {t("Transfer Dana", "Transfer Funds")}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setIsTransferModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
              <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1] mb-0">
                {t(
                  "Mendukung transfer 2 arah antar Dompet Aktif dan Kantong Masa Depan. TIDAK dihitung sebagai pemasukan/pengeluaran di Analisa.",
                  "Supports 2-way transfers between Active Wallets and Future Pockets without affecting analytics."
                )}
              </p>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Dari (Sumber)", "From (Source)")}
                </label>
                <select
                  value={transferFromId}
                  onChange={(e) => setTransferFromId(e.target.value)}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                >
                  {activeWallets.length > 0 && (
                    <optgroup label={t("Dompet Aktif", "Active Wallets")}>
                      {activeWallets.map((w) => (
                        <option key={`wallet:${w.id}`} value={`wallet:${w.id}`}>
                          {w.name} — Rp {getWalletLiveBalance(w).toLocaleString("id-ID")}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {activePockets.length > 0 && (
                    <optgroup label={t("Kantong Masa Depan", "Future Pockets")}>
                      {activePockets.map((p) => (
                        <option key={`pocket:${p.id}`} value={`pocket:${p.id}`}>
                          {p.icon} {p.name} — Rp {Number(p.balance || 0).toLocaleString("id-ID")}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {(() => {
                  const srcInfo = getAccountInfo(transferFromId);
                  if (!srcInfo) return null;
                  return (
                    <div className="mt-1 text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                      {t("Saldo tersedia:", "Available:")}{" "}
                      <span className="text-[#0A192F] dark:text-white font-bold">
                        Rp {srcInfo.balance.toLocaleString("id-ID")}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Ke (Tujuan)", "To (Destination)")}
                </label>
                <select
                  value={transferToId}
                  onChange={(e) => setTransferToId(e.target.value)}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                >
                  {activeWallets.length > 0 && (
                    <optgroup label={t("Dompet Aktif", "Active Wallets")}>
                      {activeWallets.map((w) => (
                        <option key={`wallet:${w.id}`} value={`wallet:${w.id}`}>
                          {w.name} — Rp {getWalletLiveBalance(w).toLocaleString("id-ID")}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {activePockets.length > 0 && (
                    <optgroup label={t("Kantong Masa Depan", "Future Pockets")}>
                      {activePockets.map((p) => (
                        <option key={`pocket:${p.id}`} value={`pocket:${p.id}`}>
                          {p.icon} {p.name} — Rp {Number(p.balance || 0).toLocaleString("id-ID")}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {(() => {
                  const srcInfo = getAccountInfo(transferFromId);
                  const dstInfo = getAccountInfo(transferToId);
                  if (!srcInfo || !dstInfo) return null;
                  if (srcInfo.type === "pocket" && dstInfo.type === "pocket") {
                    return (
                      <div className="mt-1 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                        {t(
                          "Pilih minimal satu Dompet Aktif sebagai sumber atau tujuan.",
                          "Choose at least one Active Wallet as source or destination."
                        )}
                      </div>
                    );
                  }
                  if (srcInfo.type === dstInfo.type && srcInfo.id === dstInfo.id) {
                    return (
                      <div className="mt-1 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                        {t("Sumber dan tujuan tidak boleh sama.", "Source and destination must differ.")}
                      </div>
                    );
                  }
                  return (
                    <div className="mt-1 text-xs font-semibold text-[#047857] dark:text-[#34D399]">
                      {srcInfo.name} → {dstInfo.name}
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nominal Transfer (Rp)", "Transfer Amount (Rp)")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={transferAmount}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setTransferAmount(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-extrabold text-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Biaya Admin / Pajak (Rp) — Opsional", "Admin Fee / Tax (Rp) — Optional")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={transferAdminFee}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setTransferAdminFee(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-bold text-sm"
                />
                {(() => {
                  const amt = Number(transferAmount.replace(/\D/g, "")) || 0;
                  const fee = Number(transferAdminFee.replace(/\D/g, "")) || 0;
                  if (fee <= 0) return null;
                  return (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 space-y-1 text-xs font-semibold">
                      <div className="flex items-center justify-between text-[#0A192F] dark:text-white">
                        <span>{t("Total dipotong dari sumber", "Total deducted from source")}</span>
                        <span className="font-bold">Rp {(amt + fee).toLocaleString("id-ID")}</span>
                      </div>
                      <div className="flex items-center justify-between text-[#047857] dark:text-[#34D399]">
                        <span>{t("Diterima di tujuan", "Received at destination")}</span>
                        <span className="font-bold">Rp {amt.toLocaleString("id-ID")}</span>
                      </div>
                      <div className="flex items-center justify-between text-[#B91C1C] dark:text-[#F87171]">
                        <span>{t("Dicatat sbg Pengeluaran (Lainnya)", "Logged as Expense (Other)")}</span>
                        <span className="font-bold">Rp {fee.toLocaleString("id-ID")}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Catatan (Opsional)", "Note (Optional)")}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder={t("Contoh: Top up GoPay", "e.g., Top up GoPay")}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingTransfer}
                className="w-full py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer"
              >
                {isSavingTransfer ? t("Memproses...", "Processing...") : t("Konfirmasi Transfer", "Confirm Transfer")}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Tambah / Edit Kantong Masa Depan */}
      <AnimatePresence>
        {isPocketModalOpen && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.form
              onSubmit={handleSavePocket}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0A192F] dark:text-white mb-0">
                  {editingPocket ? t("Edit Kantong", "Edit Pocket") : t("Tambah Kantong Baru", "Add New Pocket")}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setIsPocketModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nama Kantong", "Pocket Name")}
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={pocketFormName}
                  onChange={(e) => setPocketFormName(e.target.value)}
                  placeholder={t("Contoh: Saham, Crypto, Dana Darurat", "e.g., Stocks, Crypto, Emergency Fund")}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Saldo Kantong (Rp)", "Pocket Balance (Rp)")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pocketFormBalance}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setPocketFormBalance(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-bold text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                  {t("Pilih Ikon", "Select Icon")}
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {POCKET_ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setPocketFormIcon(ic)}
                      className={`h-10 rounded-xl text-xl flex items-center justify-center border cursor-pointer transition-all ${
                        pocketFormIcon === ic
                          ? "bg-[#112F58] border-[#112F58] scale-105"
                          : "bg-slate-50 dark:bg-slate-800 border-[#CBD5E1] dark:border-slate-600"
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {editingPocket && (
                  <button
                    type="button"
                    disabled={isSavingPocket}
                    onClick={handleDeletePocket}
                    className="px-3.5 py-2.5 rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white font-semibold text-sm border-0 cursor-pointer inline-flex items-center gap-1"
                  >
                    <Trash2 size={15} />
                    <span>{t("Hapus", "Delete")}</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingPocket}
                  className="flex-1 py-2.5 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer"
                >
                  {isSavingPocket ? t("Menyimpan...", "Saving...") : t("Simpan Kantong", "Save Pocket")}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Alokasi / Tarik Dana Kantong Masa Depan */}
      <AnimatePresence>
        {pocketMoveModal.open && pocketMoveModal.pocket && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.form
              onSubmit={handleSavePocketMove}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0A192F] dark:text-white mb-0">
                  {pocketMoveModal.direction === "in"
                    ? `${t("Alokasi ke", "Allocate to")} ${pocketMoveModal.pocket.icon} ${pocketMoveModal.pocket.name}`
                    : `${t("Tarik dari", "Withdraw from")} ${pocketMoveModal.pocket.icon} ${pocketMoveModal.pocket.name}`}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setPocketMoveModal({ open: false, pocket: null, direction: "in" })}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                {t("Saldo kantong saat ini:", "Current pocket balance:")}{" "}
                <strong className="text-[#0A192F] dark:text-white">
                  Rp {Number(pocketMoveModal.pocket.balance || 0).toLocaleString("id-ID")}
                </strong>
              </div>

              {activeWallets.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                    {pocketMoveModal.direction === "in"
                      ? t("Ambil dari Dompet Aktif", "From Active Wallet")
                      : t("Kembalikan ke Dompet Aktif", "To Active Wallet")}
                  </label>
                  <select
                    value={pocketMoveWalletId}
                    onChange={(e) => setPocketMoveWalletId(e.target.value)}
                    className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                  >
                    {activeWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.icon} {w.name} — Rp {getWalletLiveBalance(w).toLocaleString("id-ID")}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nominal (Rp)", "Amount (Rp)")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={pocketMoveAmount}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setPocketMoveAmount(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-extrabold text-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Catatan (Opsional)", "Note (Optional)")}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={pocketMoveNote}
                  onChange={(e) => setPocketMoveNote(e.target.value)}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingPocketMove}
                className={`w-full py-3 rounded-xl font-bold text-sm border-0 cursor-pointer ${
                  pocketMoveModal.direction === "in"
                    ? "bg-[#112F58] hover:bg-[#0c2240] text-white"
                    : "bg-[#B9AB8C] hover:bg-[#A69776] text-[#0A192F]"
                }`}
              >
                {isSavingPocketMove
                  ? t("Memproses...", "Processing...")
                  : pocketMoveModal.direction === "in"
                  ? t("Simpan Alokasi", "Save Allocation")
                  : t("Konfirmasi Penarikan", "Confirm Withdrawal")}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Tambah / Edit Catatan Utang */}
      <AnimatePresence>
        {isDebtModalOpen && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center p-4 bg-[#0A192F]/60 backdrop-blur-sm">
            <motion.form
              onSubmit={handleSaveDebt}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0A192F] dark:text-white mb-0">
                  {editingDebt ? t("Edit Catatan Utang", "Edit Debt") : t("Tambah Utang", "Add Debt")}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setIsDebtModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nama Pemberi / Keperluan", "Creditor / Purpose")}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={debtFormName}
                  onChange={(e) => setDebtFormName(e.target.value)}
                  placeholder={t("Contoh: Budi / Paylater", "e.g. John / Paylater")}
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nominal Utang (Rp)", "Total Debt (Rp)")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={debtFormAmount}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setDebtFormAmount(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-bold text-sm"
                />
              </div>

              {editingDebt && (
                <div>
                  <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                    {t("Sisa Utang Saat Ini (Rp)", "Remaining Debt (Rp)")}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={debtFormRemaining}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, "");
                      setDebtFormRemaining(raw ? Number(raw).toLocaleString("id-ID") : "");
                    }}
                    placeholder="0"
                    className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-rose-600 dark:text-rose-400 font-bold text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                    {t("Jatuh Tempo (Opsional)", "Due Date (Optional)")}
                  </label>
                  <input
                    type="date"
                    value={debtFormDueDate}
                    onChange={(e) => setDebtFormDueDate(e.target.value)}
                    className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                    {t("Catatan (Opsional)", "Note (Optional)")}
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={debtFormNote}
                    onChange={(e) => setDebtFormNote(e.target.value)}
                    placeholder={t("Cicilan / keterangan...", "Installment note...")}
                    className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                {editingDebt && (
                  <button
                    type="button"
                    disabled={isSavingDebt}
                    onClick={handleDeleteDebt}
                    className="px-4 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 font-bold text-sm border border-rose-200 dark:border-rose-900 cursor-pointer shrink-0"
                  >
                    {t("Hapus", "Delete")}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingDebt}
                  className="flex-1 py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer disabled:opacity-60"
                >
                  {isSavingDebt ? t("Menyimpan...", "Saving...") : t("Simpan Utang", "Save Debt")}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Cicil Utang */}
      <AnimatePresence>
        {payDebtModal.open && payDebtModal.debt && (
          <div className="fixed inset-0 z-[2200] flex items-center justify-center p-4 bg-[#0A192F]/60 backdrop-blur-sm">
            <motion.form
              onSubmit={handlePayDebt}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0A192F] dark:text-white mb-0">
                  {t("Cicil Utang:", "Pay Debt:")} {payDebtModal.debt.name}
                </h3>
                <button
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setPayDebtModal({ open: false, debt: null })}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: "9999px" }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                {t("Sisa utang saat ini:", "Remaining balance:")}{" "}
                <strong className="text-rose-600 dark:text-rose-400">
                  Rp {payDebtModal.debt.remaining_amount.toLocaleString("id-ID")}
                </strong>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                  {t("Nominal Cicilan (Rp)", "Payment Amount (Rp)")}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={payDebtAmount}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setPayDebtAmount(raw ? Number(raw).toLocaleString("id-ID") : "");
                  }}
                  placeholder="0"
                  className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-bold text-sm"
                />
              </div>

              {activeWallets.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-[#334155] dark:text-[#CBD5E1] mb-1">
                    {t("Potong dari Dompet Aktif", "Deduct from Active Wallet")}
                  </label>
                  <select
                    value={payDebtWalletId}
                    onChange={(e) => setPayDebtWalletId(e.target.value)}
                    className="w-full rounded-xl p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white font-semibold text-sm"
                  >
                    <option value="">{t("Kas Umum (Tanpa Dompet)", "General Cash (No Wallet)")}</option>
                    {activeWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Rp {getWalletLiveBalance(w).toLocaleString("id-ID")})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={isPayingDebt}
                className="w-full py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer disabled:opacity-60"
              >
                {isPayingDebt ? t("Memproses...", "Processing...") : t("Konfirmasi Cicilan", "Confirm Payment")}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Birthday Surprise Modal */}
      <BirthdayModal
        isOpen={showBirthdayModal}
        onClose={() => setShowBirthdayModal(false)}
        userName={userName}
        userDob={userDob}
        userAvatar={localStorage.getItem("userAvatar") || undefined}
        userKey={localStorage.getItem("userEmail") || userName}
        customAiMessage={birthdayCustomMessage || undefined}
        posterDataUrl={birthdayPosterUrl || undefined}
      />
    </div>
  );
}
