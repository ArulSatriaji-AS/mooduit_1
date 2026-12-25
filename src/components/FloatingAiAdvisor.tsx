import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "react-hot-toast";
import {
  Sparkles,
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  Lock,
  ImagePlus,
  Loader2,
} from "lucide-react";
import { useThemeLanguage } from "../context/ThemeLanguageContext";
import {
  updateTransactionDB,
  deleteTransactionDB,
  safeFetchJson,
} from "../utils/api";
import { callGeminiHybrid } from "../utils/geminiClient";
import { getDeviceLocalDate } from "../utils/monthlyCycle";
import {
  createWalletAPI,
  updateWalletAPI,
  deleteWalletAPI,
  deleteWalletTransferAPI,
  createPocketAPI,
  updatePocketAPI,
  deletePocketAPI,
  deletePocketMovementAPI,
} from "../utils/wallets";
import { saveLocalDebts } from "../utils/debts";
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
  imageDataUrl?: string;
  executedActions?: ExecutedActionItem[];
  pendingDeletes?: PendingDeleteItem[];
  pendingBulkActions?: PendingBulkActionItem[];
  pendingApprovals?: PendingApprovalItem[];
}

interface PendingChatImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  name?: string;
}

const compressImageFileToPayload = (file: File): Promise<PendingChatImage> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawDataUrl) {
        reject(new Error("Data gambar kosong."));
        return;
      }
      const img = new Image();
      img.onerror = () => {
        const match = rawDataUrl.match(/^data:([^;]+);base64,(.+)$/s);
        if (!match) {
          reject(new Error("Format gambar tidak didukung."));
          return;
        }
        resolve({
          dataUrl: rawDataUrl,
          mimeType: match[1] || file.type || "image/jpeg",
          base64: match[2],
          name: file.name,
        });
      };
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          const match = rawDataUrl.match(/^data:([^;]+);base64,(.+)$/s);
          if (!match) {
            reject(new Error("Gagal memproses gambar."));
            return;
          }
          resolve({
            dataUrl: rawDataUrl,
            mimeType: match[1] || file.type || "image/jpeg",
            base64: match[2],
            name: file.name,
          });
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL("image/jpeg", 0.82);
        const match = compressedUrl.match(/^data:([^;]+);base64,(.+)$/s);
        if (!match) {
          reject(new Error("Gagal mengonversi gambar."));
          return;
        }
        resolve({
          dataUrl: compressedUrl,
          mimeType: "image/jpeg",
          base64: match[2],
          name: file.name,
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });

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

export interface FloatingAiAdvisorProps {
  isLoggedIn: boolean;
  onRequestAuth?: () => void;
  setTransactions: React.Dispatch<React.SetStateAction<any[]>>;
  onRefreshTransactions?: () => Promise<void> | void;
  onRefreshWallets?: () => Promise<void> | void;
}

export const FloatingAiAdvisor: React.FC<FloatingAiAdvisorProps> = ({
  isLoggedIn,
  onRequestAuth,
  setTransactions,
  onRefreshTransactions,
  onRefreshWallets,
}) => {
  const { darkMode, language, t } = useThemeLanguage();

  const [isChatOpen, setIsChatOpen] = React.useState(false);
  const [chatInput, setChatInput] = React.useState("");
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [isTyping, setIsTyping] = React.useState(false);
  const [loadingStageIndex, setLoadingStageIndex] = React.useState(0);
  const [pendingImage, setPendingImage] = React.useState<PendingChatImage | null>(null);
  const [isLastRequestWithImage, setIsLastRequestWithImage] = React.useState(false);

  const [isListening, setIsListening] = React.useState(false);
  const [speakingMsgIndex, setSpeakingMsgIndex] = React.useState<number | null>(null);
  const [isVoiceInteraction, setIsVoiceInteraction] = React.useState(false);
  const recognitionRef = React.useRef<any>(null);

  const chatScrollRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const messagesRef = React.useRef<ChatMessage[]>([]);
  const pendingImageRef = React.useRef<PendingChatImage | null>(null);
  const isTypingRef = React.useRef(false);
  const autoSendingRef = React.useRef(false);
  const isLoggedInRef = React.useRef(isLoggedIn);

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  React.useEffect(() => {
    pendingImageRef.current = pendingImage;
  }, [pendingImage]);

  React.useEffect(() => {
    isTypingRef.current = isTyping;
    if (!isTyping) {
      setLoadingStageIndex(0);
      return;
    }
    setLoadingStageIndex(0);
    const t1 = window.setTimeout(() => setLoadingStageIndex(1), 1300);
    const t2 = window.setTimeout(() => setLoadingStageIndex(2), 3000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isTyping]);

  React.useEffect(() => {
    isLoggedInRef.current = isLoggedIn;
    if (!isLoggedIn && isChatOpen) {
      setIsChatOpen(false);
    }
  }, [isLoggedIn, isChatOpen]);

  // Reset textarea height when cleared
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!chatInput) {
      el.style.height = "auto";
    } else {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
    }
  }, [chatInput, isChatOpen]);

  const getUserName = React.useCallback(() => {
    try {
      return localStorage.getItem("userName") || "Sobat";
    } catch {
      return "Sobat";
    }
  }, []);

  React.useEffect(() => {
    if (isChatOpen && messages.length === 0 && !autoSendingRef.current) {
      const userName = getUserName();
      const welcome =
        language === "id"
          ? `Halo ${userName}! Aku Asisten AI MOODUIT. Kamu bisa tanya kondisi keuangan, minta edit/hapus catatan, atau langsung catat beberapa transaksi sekaligus (misal: 'Beli kopi 25rb & bensin 30rb tadi siang')!`
          : `Hello ${userName}! I'm MOODUIT AI Advisor. Ask about your finances, edit/delete entries, or log multiple transactions at once (e.g., 'Coffee 25k and gas 30k today')!`;
      setMessages([{ text: welcome, isAi: true }]);
    }
  }, [isChatOpen, messages.length, language, getUserName]);

  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const isDragging = React.useRef(false);
  const dragStart = React.useRef({ x: 0, y: 0 });
  const startCoords = React.useRef({ x: 0, y: 0 });
  const [isMobile, setIsMobile] = React.useState(
    () => (typeof window !== "undefined" ? window.innerWidth < 768 : false),
  );

  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  React.useEffect(() => {
    if (!isChatOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [messages, isTyping, isChatOpen]);

  const getDefaultChatBox = React.useCallback(() => {
    if (typeof window === "undefined") {
      return { width: 460, height: 680, x: 24, y: 24 };
    }
    if (window.innerWidth < 768) {
      const width = Math.min(360, window.innerWidth - 24);
      const height = Math.min(450, Math.round(window.innerHeight * 0.56));
      const x = Math.max(12, Math.round((window.innerWidth - width) / 2));
      const y = Math.max(64, window.innerHeight - height - 84);
      return { width, height, x, y };
    }
    const DEFAULT_WIDTH = Math.min(460, window.innerWidth - 48);
    const DEFAULT_HEIGHT = Math.min(680, window.innerHeight - 110);
    const width = Math.max(Math.min(420, window.innerWidth - 24), DEFAULT_WIDTH);
    const height = Math.max(Math.min(580, window.innerHeight - 24), DEFAULT_HEIGHT);
    const x = Math.max(24, window.innerWidth - width - 32);
    const y = Math.max(24, window.innerHeight - height - 88);
    return { width, height, x, y };
  }, []);

  const [chatBox, setChatBox] = React.useState<{
    width: number;
    height: number;
    x: number;
    y: number;
  }>(() => getDefaultChatBox());

  React.useEffect(() => {
    if (isChatOpen && typeof window !== "undefined") {
      setChatBox(getDefaultChatBox());
    }
  }, [isChatOpen, getDefaultChatBox]);

  const chatResizeRef = React.useRef<{
    dir: string;
    pointerId: number;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startPosX: number;
    startPosY: number;
  } | null>(null);

  const getChatBounds = React.useCallback(() => {
    if (typeof window === "undefined") {
      return { minW: 280, maxW: 600, minH: 300, maxH: 700 };
    }
    if (window.innerWidth < 768) {
      const maxW = Math.max(280, window.innerWidth - 16);
      const maxH = Math.max(300, window.innerHeight - 24);
      return {
        minW: Math.min(280, maxW),
        maxW,
        minH: Math.min(300, maxH),
        maxH,
      };
    }
    const minW = Math.min(420, window.innerWidth - 16);
    const maxW = Math.max(minW, Math.floor(window.innerWidth * 0.92));
    const minH = Math.min(580, window.innerHeight - 16);
    const maxH = Math.max(minH, Math.floor(window.innerHeight * 0.88));
    return { minW, maxW, minH, maxH };
  }, []);

  const clampChatBox = React.useCallback(
    (next: { width: number; height: number; x: number; y: number }) => {
      if (typeof window === "undefined") return next;
      const { minW, maxW, minH, maxH } = getChatBounds();
      const width = Math.min(maxW, Math.max(minW, next.width));
      const height = Math.min(maxH, Math.max(minH, next.height));
      const maxX = Math.max(8, window.innerWidth - width - 8);
      const maxY = Math.max(8, window.innerHeight - height - 8);
      const x = Math.min(maxX, Math.max(8, next.x));
      const y = Math.min(maxY, Math.max(8, next.y));
      return { width, height, x, y };
    },
    [getChatBounds],
  );

  React.useEffect(() => {
    const handleWinResize = () => {
      setChatBox((prev) => clampChatBox(prev));
    };
    window.addEventListener("resize", handleWinResize);
    return () => window.removeEventListener("resize", handleWinResize);
  }, [clampChatBox]);

  const handleChatResizePointerDown = React.useCallback(
    (dir: string) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      chatResizeRef.current = {
        dir,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startWidth: chatBox.width,
        startHeight: chatBox.height,
        startPosX: chatBox.x,
        startPosY: chatBox.y,
      };
    },
    [chatBox],
  );

  const handleChatResizePointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = chatResizeRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const { minW, maxW, minH, maxH } = getChatBounds();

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
    },
    [clampChatBox, getChatBounds],
  );

  const handleChatResizePointerUp = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (chatResizeRef.current && chatResizeRef.current.pointerId === e.pointerId) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {}
        chatResizeRef.current = null;
      }
    },
    [],
  );

  const chatDragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
  } | null>(null);

  const handleChatDragPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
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
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      chatDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPosX: chatBox.x,
        startPosY: chatBox.y,
      };
    },
    [chatBox.x, chatBox.y],
  );

  const handleChatDragPointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = chatDragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      setChatBox((prev) =>
        clampChatBox({
          width: prev.width,
          height: prev.height,
          x: state.startPosX + dx,
          y: state.startPosY + dy,
        }),
      );
    },
    [clampChatBox],
  );

  const handleChatDragPointerUp = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (chatDragRef.current && chatDragRef.current.pointerId === e.pointerId) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {}
        chatDragRef.current = null;
      }
    },
    [],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    isDragging.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}
    dragStart.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    startCoords.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDragging.current) return;
    const rawX = e.clientX - dragStart.current.x;
    const rawY = e.clientY - dragStart.current.y;

    const buttonWidth = 56;
    const buttonHeight = 56;
    const rightOffset = isMobile ? 16 : 24;
    const bottomOffset = isMobile ? 80 : 24;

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
      if (!isLoggedInRef.current) {
        onRequestAuth?.();
        return;
      }
      setIsChatOpen((prev) => !prev);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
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
          : "Speech recognition is not supported in this browser.",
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
            language === "id" ? "Suara berhasil ditranskrip!" : "Voice transcribed!",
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
              : "Failed to record voice. Check microphone permissions.",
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
          : "Cannot access microphone!",
      );
    }
  };

  const speakMessage = (text: string, index: number) => {
    if (!("speechSynthesis" in window)) {
      toast.error(
        language === "id"
          ? "Browser Anda tidak mendukung fitur pembaca suara (Text-to-Speech)."
          : "Your browser does not support Text-to-Speech.",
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
        (v) => v.lang.toLowerCase().includes("id") || v.lang.toLowerCase().includes("indonesia"),
      );
      if (idVoice) utterance.voice = idVoice;
    } catch (_) {}

    utterance.onend = () => setSpeakingMsgIndex(null);
    utterance.onerror = () => setSpeakingMsgIndex(null);

    window.speechSynthesis.speak(utterance);
  };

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

  const syncAfterAiMutation = React.useCallback(async () => {
    if (onRefreshTransactions) {
      await onRefreshTransactions();
    }
    if (onRefreshWallets) {
      await onRefreshWallets();
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("budgetsUpdated"));
      window.dispatchEvent(new Event("walletsUpdated"));
      window.dispatchEvent(new Event("debtsUpdated"));
    }
  }, [onRefreshTransactions, onRefreshWallets]);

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
          icon: targetAction.previousData.icon || "PiggyBank",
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
          icon: targetAction.pocket.icon || "PiggyBank",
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
        saveLocalDebts(userEmail, []);
      }
      if (applied.resetBudgets) {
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
        saveLocalDebts(userEmail, []);
      }
      if (applied?.resetBudgets) {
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

  const sendMessageText = React.useCallback(
    async (explicitText?: string) => {
      if (!isLoggedInRef.current) {
        toast.error(
          t(
            "Akses AI hanya tersedia untuk pengguna yang sudah masuk akun.",
            "AI access is only available for signed-in users.",
          ),
        );
        onRequestAuth?.();
        return;
      }

      const rawText = typeof explicitText === "string" ? explicitText : chatInput;
      const queuedImage = typeof explicitText === "string" ? null : pendingImageRef.current;
      const trimmedText = rawText.trim();
      if ((!trimmedText && !queuedImage) || isTypingRef.current) return;

      const userMessage =
        trimmedText ||
        t(
          "Tolong analisa gambar ini dan siapkan pencatatannya.",
          "Please analyze this image and prepare the matching record.",
        );

      const wasVoiceInput = typeof explicitText !== "string" && isVoiceInteraction;
      setIsVoiceInteraction(false);
      setIsLastRequestWithImage(Boolean(queuedImage));

      const baseMessages = messagesRef.current;
      const updatedMessages: ChatMessage[] = [
        ...baseMessages,
        {
          text: userMessage,
          isAi: false,
          ...(queuedImage ? { imageDataUrl: queuedImage.dataUrl } : {}),
        },
      ];
      messagesRef.current = updatedMessages;
      setMessages(updatedMessages);
      setChatInput("");
      if (queuedImage) {
        setPendingImage(null);
        pendingImageRef.current = null;
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
      setLoadingStageIndex(0);
      setIsTyping(true);
      isTypingRef.current = true;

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
              ...(queuedImage
                ? {
                    image: {
                      data: queuedImage.base64,
                      mimeType: queuedImage.mimeType,
                    },
                    inlineData: {
                      data: queuedImage.base64,
                      mimeType: queuedImage.mimeType,
                    },
                  }
                : {}),
              language,
              user_email,
              clientLocalDate: getDeviceLocalDate(),
              tempGeminiKey,
            }),
          });

          const status = fetchRes.status;
          const data = fetchRes.data || {};

          if (!fetchRes.ok) {
            const errStr = String(
              fetchRes.error || data?.error || data?.text || data?.reply || `Server error ${status}`,
            );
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
          const walletActions = executedActions.filter(
            (a) => a.action === "wallet_create" || a.action === "wallet_edit" || a.action === "wallet_delete",
          );
          const pocketActions = executedActions.filter(
            (a) =>
              a.action === "pocket_move" ||
              a.action === "pocket_create" ||
              a.action === "pocket_edit" ||
              a.action === "pocket_delete",
          );
          const targetBudgetActions = executedActions.filter(
            (a) => a.action === "target_update" || a.action === "budget_update",
          );
          const debtActions = executedActions.filter(
            (a) => a.action === "debt_create" || a.action === "debt_pay" || a.action === "debt_delete",
          );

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
                : t(
                    `${editedActions.length} transaksi berhasil diperbarui!`,
                    `${editedActions.length} transactions updated!`,
                  ),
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
            ? t(
                "Siap diterapkan. Silakan pilih **Iya** atau **Tidak** pada kartu di bawah:",
                "Ready to apply. Please tap **Iya** or **Tidak** below:",
              )
            : pendingBulkActions.length > 0
            ? t(
                "Silakan konfirmasi aksi reset/hapus massal pada kartu berikut:",
                "Please confirm the bulk reset action below:",
              )
            : pendingDeletes.length > 0
            ? t(
                "Silakan konfirmasi penghapusan transaksi di kartu berikut:",
                "Please confirm transaction deletion below:",
              )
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
          const hybridContents = updatedMessages.map((m, idx) => {
            const isLatestWithImg = Boolean(queuedImage && idx === updatedMessages.length - 1 && !m.isAi);
            const contentBlocks: any[] = [];
            if (isLatestWithImg && queuedImage) {
              contentBlocks.push({
                inlineData: {
                  data: queuedImage.base64,
                  mimeType: queuedImage.mimeType,
                },
              });
            }
            contentBlocks.push({ type: "text", text: String(m.text || "") });
            return {
              type: m.isAi ? "model_output" : "user_input",
              content: contentBlocks,
            };
          });
          const hybridRes = await callGeminiHybrid({
            contents: hybridContents,
            systemInstruction:
              language === "en"
                ? "You are MOODUIT AI Advisor, a concise personal finance assistant. If an image (receipt, transfer proof, wallet balance, or debt note) is attached, read the nominal, type (income/expense), wallet name, date, and debt notes accurately without fabricating data."
                : "Kamu adalah MOODUIT AI Advisor, asisten keuangan pribadi yang ringkas. Jika ada gambar terlampir (struk, bukti transfer, saldo dompet, atau catatan utang), baca nominal, jenis (pemasukan/pengeluaran), nama dompet, tanggal, dan catatan utang secara akurat tanpa mengarang data.",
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
          const errorBubble =
            lastError || t("Gagal menghubungi AI Advisor. Silakan coba lagi.", "Failed to reach AI Advisor. Please try again.");
          toast.error(errorBubble);
          setMessages((prev) => [...prev, { text: `⚠️ ${errorBubble}`, isAi: true }]);
        }
      }

      setIsTyping(false);
      isTypingRef.current = false;
      autoSendingRef.current = false;
      setTimeout(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      }, 60);
    },
    [chatInput, isVoiceInteraction, language, onRequestAuth, syncAfterAiMutation, t],
  );

  // Listen for openAiChat events (e.g. "Diskusikan di Chat AI" from Analisa)
  React.useEffect(() => {
    const consumePendingPrompt = (incoming?: string, autoSend = false) => {
      try {
        const prompt = incoming || sessionStorage.getItem("mooduit_pending_chat_prompt");
        if (!prompt) return;
        sessionStorage.removeItem("mooduit_pending_chat_prompt");
        if (!isLoggedInRef.current) {
          onRequestAuth?.();
          return;
        }
        if (autoSend) {
          autoSendingRef.current = true;
          setIsChatOpen(true);
          setChatInput("");
          setTimeout(() => {
            sendMessageText(prompt);
          }, 80);
        } else {
          setIsChatOpen(true);
          setChatInput(prompt);
        }
      } catch {}
    };
    consumePendingPrompt();
    const handleOpenEvent = (e: any) =>
      consumePendingPrompt(e?.detail?.prompt, Boolean(e?.detail?.autoSend));
    const handlePushApproval = (e: any) => {
      if (!isLoggedInRef.current) {
        onRequestAuth?.();
        return;
      }
      const detail = e?.detail;
      if (!detail) return;
      autoSendingRef.current = true;
      setIsChatOpen(true);
      setMessages((prev) => [
        ...prev,
        ...(detail.userText ? [{ text: String(detail.userText), isAi: false }] : []),
        {
          text: String(detail.aiText || ""),
          isAi: true,
          isNew: true,
          pendingApprovals: Array.isArray(detail.pendingApprovals) ? detail.pendingApprovals : undefined,
          pendingBulkActions: Array.isArray(detail.pendingBulkActions) ? detail.pendingBulkActions : undefined,
        },
      ]);
      setTimeout(() => {
        autoSendingRef.current = false;
      }, 150);
    };
    window.addEventListener("mooduit:openAiChat", handleOpenEvent);
    window.addEventListener("mooduit:pushAiApproval", handlePushApproval);
    return () => {
      window.removeEventListener("mooduit:openAiChat", handleOpenEvent);
      window.removeEventListener("mooduit:pushAiApproval", handlePushApproval);
    };
  }, [sendMessageText, onRequestAuth]);

  const handleSendMessage = () => {
    sendMessageText();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessageText();
    }
  };

  const attachImageFile = React.useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        toast.error(t("Hanya file gambar yang didukung.", "Only image files are supported."));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(t("Ukuran gambar maksimal 10 MB.", "Maximum image size is 10 MB."));
        return;
      }
      try {
        const compressed = await compressImageFileToPayload(file);
        setPendingImage(compressed);
        pendingImageRef.current = compressed;
      } catch (err: any) {
        toast.error(err?.message || t("Gagal memuat gambar.", "Failed to load image."));
      }
    },
    [t],
  );

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    await attachImageFile(file);
    e.target.value = "";
  };

  const handleChatPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await attachImageFile(file);
          return;
        }
      }
    }
  };

  const liveProgressStages = React.useMemo(
    () => [
      isLastRequestWithImage
        ? t("Membaca perintah & gambar...", "Reading prompt & image...")
        : t("Membaca perintah...", "Reading prompt..."),
      t("Menganalisa data keuangan...", "Analyzing financial data..."),
      t("Menyiapkan konfirmasi aksi...", "Preparing action confirmation..."),
    ],
    [isLastRequestWithImage, t],
  );

  return (
    <>
      {/* Floating AI Chat Window (draggable & resizable on both mobile touch and desktop) */}
      <AnimatePresence>
        {isChatOpen && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: "spring", damping: 26, stiffness: 260 }}
            style={{
              position: "fixed",
              left: `${chatBox.x}px`,
              top: `${chatBox.y}px`,
              width: `${chatBox.width}px`,
              height: `${chatBox.height}px`,
            }}
            className="rounded-2xl md:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 z-[1100] flex flex-col bg-white dark:bg-slate-900 overflow-visible"
          >
            {/* Touch-friendly 18px resize handles (sides + corners) */}
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("n")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute -top-[9px] left-5 right-5 h-[18px] cursor-n-resize touch-none z-20"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("s")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute -bottom-[9px] left-5 right-5 h-[18px] cursor-s-resize touch-none z-20"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("w")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute top-5 bottom-5 -left-[9px] w-[18px] cursor-w-resize touch-none z-20"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("e")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute top-5 bottom-5 -right-[9px] w-[18px] cursor-e-resize touch-none z-20"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("nw")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute -top-[9px] -left-[9px] w-[22px] h-[22px] cursor-nw-resize touch-none z-30"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("ne")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              className="absolute -top-[9px] -right-[9px] w-[22px] h-[22px] cursor-ne-resize touch-none z-30"
            />
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("sw")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              aria-label={t("Ubah ukuran dari kiri bawah", "Resize from bottom left")}
              className="absolute -bottom-[6px] -left-[6px] w-7 h-7 cursor-sw-resize touch-none z-30 flex items-end justify-start p-1.5 text-slate-400/80 dark:text-slate-500/80"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M1 2L8 9M1 6L4 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <div
              data-no-drag="true"
              onPointerDown={handleChatResizePointerDown("se")}
              onPointerMove={handleChatResizePointerMove}
              onPointerUp={handleChatResizePointerUp}
              onPointerCancel={handleChatResizePointerUp}
              aria-label={t("Ubah ukuran dari kanan bawah", "Resize from bottom right")}
              className="absolute -bottom-[6px] -right-[6px] w-7 h-7 cursor-se-resize touch-none z-30 flex items-end justify-end p-1.5 text-slate-400/80 dark:text-slate-500/80"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M9 2L2 9M9 6L6 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>

            {/* INNER LOCKED FLEX CONTAINER */}
            <div className="flex flex-col w-full h-full overflow-hidden rounded-2xl md:rounded-3xl">
              {/* HEADER CHAT (drag handle for mobile touch & desktop mouse) */}
              <div
                onPointerDown={handleChatDragPointerDown}
                onPointerMove={handleChatDragPointerMove}
                onPointerUp={handleChatDragPointerUp}
                onPointerCancel={handleChatDragPointerUp}
                className="bg-[#112F58] p-4 flex justify-between items-center text-white shrink-0 mooduit-chat-header touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-2 shrink-0">
                  <h3 className="font-bold flex items-center gap-2 mb-0 text-base sm:text-lg text-white whitespace-nowrap">
                    <Sparkles className="w-5 h-5 text-[#B9AB8C] shrink-0" strokeWidth={1.85} />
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
                {!isLoggedIn ? (
                  <div className="my-auto mx-auto w-full max-w-xs bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-6 text-center shadow-sm">
                    <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#112F58]/10 dark:bg-[#B9AB8C]/15 text-[#112F58] dark:text-[#B9AB8C] flex items-center justify-center">
                      <Lock size={22} strokeWidth={1.75} />
                    </div>
                    <p className="text-sm font-bold text-[#0A192F] dark:text-white mb-1.5">
                      {t("Akses AI Terkunci", "AI Access Locked")}
                    </p>
                    <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-4">
                      {t(
                        "Akses AI hanya tersedia untuk pengguna yang sudah masuk akun.",
                        "AI access is only available for users who have signed in.",
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => onRequestAuth?.()}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-xs border-0 cursor-pointer transition-colors"
                    >
                      {t("Masuk Sekarang", "Sign In Now")}
                    </button>
                  </div>
                ) : (
                  messages.map((msg, i) => (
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
                            <Sparkles size={12} strokeWidth={1.75} />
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
                            title={
                              speakingMsgIndex === i
                                ? t("Hentikan Suara", "Stop Voice")
                                : t("Dengarkan Suara AI", "Listen to AI Voice")
                            }
                            style={{ outline: "none" }}
                          >
                            {speakingMsgIndex === i ? <VolumeX size={13} /> : <Volume2 size={13} />}
                            <span>
                              {speakingMsgIndex === i ? t("Stop", "Stop") : t("Dengarkan", "Listen")}
                            </span>
                          </button>
                        </div>
                      )}

                      {!msg.isAi && msg.imageDataUrl && (
                        <div className="mb-2 rounded-xl overflow-hidden border border-white/20 bg-black/10">
                          <img
                            src={msg.imageDataUrl}
                            alt={t("Lampiran gambar", "Attached image")}
                            className="block w-full max-w-[240px] max-h-48 object-cover rounded-xl"
                          />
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

                      {/* KARTU HASIL AKSI AI */}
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
                              detailText = `Rp ${Number(mv.amount || 0).toLocaleString("id-ID")} • ${mv.pocket_name}`;
                              if (mv.wallet_name) subDetailText = isOut ? `→ ${mv.wallet_name}` : `← ${mv.wallet_name}`;
                              canUndo = !act.undone;
                            } else if (act.action === "pocket_create" && act.pocket) {
                              const pk = act.pocket;
                              cardKey = `${pk.id || actIdx}_${actIdx}`;
                              badgeText = act.undone ? t("Dibatalkan", "Undone") : t("Kantong Baru", "New Pocket");
                              titleText = act.undone ? t("Kantong Dibatalkan", "Pocket Undone") : t("Kantong Masa Depan Dibuat", "Future Pocket Created");
                              detailText = `${pk.name}`;
                              canUndo = !act.undone;
                            } else if ((act.action === "pocket_edit" || act.action === "pocket_delete") && act.pocket) {
                              const pk = act.pocket;
                              const isDel = act.action === "pocket_delete";
                              cardKey = `${pk.id || actIdx}_${actIdx}`;
                              badgeText = act.undone ? t("Dibatalkan", "Undone") : isDel ? t("Dihapus", "Deleted") : t("Diperbarui", "Updated");
                              titleText = act.undone
                                ? t("Dibatalkan (Undo)", "Undone")
                                : act.label || (isDel ? t("Kantong Dihapus", "Pocket Deleted") : t("Kantong Diperbarui", "Pocket Updated"));
                              detailText = `${pk.name}`;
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

                      {/* KARTU KONFIRMASI HAPUS TRANSAKSI */}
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

                      {/* KARTU PERSETUJUAN PERUBAHAN AI (APPROVAL GATE: IYA / TIDAK + UNDO) */}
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
                                  <span
                                    className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                      isCancelled
                                        ? "bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                                        : appr.isDestructive
                                        ? "bg-red-600 text-white"
                                        : "bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F]"
                                    }`}
                                  >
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

                      {/* KARTU KONFIRMASI & HASIL RESET / HAPUS MASSAL */}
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
                  ))
                )}
                {isTyping && (
                  <div
                    className={`mr-auto shrink-0 h-auto max-h-none overflow-visible p-2.5 px-3.5 shadow-sm border ${darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-white border-slate-200 text-[#0A192F]"}`}
                    style={{ borderRadius: "4px 16px 16px 16px" }}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold">
                        <Loader2 size={15} className="text-[#112F58] dark:text-[#B9AB8C] animate-spin shrink-0" />
                        <span className="animate-pulse">
                          {liveProgressStages[Math.min(loadingStageIndex, liveProgressStages.length - 1)]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 pl-5">
                        {liveProgressStages.map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-1 rounded-full transition-all duration-300 ${
                              idx <= loadingStageIndex
                                ? "w-5 bg-[#112F58] dark:bg-[#B9AB8C]"
                                : "w-2 bg-slate-200 dark:bg-slate-700"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* INPUT AREA */}
              <div className={`p-3 border-t shrink-0 ${darkMode ? "bg-slate-900 border-slate-700" : "bg-white border-[#CBD5E1]"}`}>
                {isListening && (
                  <div className="mb-2 px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-950 border border-[#B91C1C] dark:border-[#F87171] flex items-center gap-2 text-[#B91C1C] dark:text-[#F87171] text-xs sm:text-sm font-semibold">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] dark:bg-[#F87171] animate-ping shrink-0" />
                    <Mic size={14} strokeWidth={1.75} className="shrink-0" />
                    <span>{t("Bicara sekarang... MOODUIT sedang mendengarkan", "Speak now... MOODUIT is listening")}</span>
                  </div>
                )}
                {pendingImage && (
                  <div className="mb-2 flex items-center gap-2.5 px-2.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-fit max-w-full">
                    <div className="relative shrink-0">
                      <img
                        src={pendingImage.dataUrl}
                        alt={t("Pratinjau gambar", "Image preview")}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-600 block"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPendingImage(null);
                          pendingImageRef.current = null;
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        aria-label={t("Hapus gambar", "Remove image")}
                        title={t("Hapus gambar", "Remove image")}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#112F58] dark:bg-[#B9AB8C] text-white dark:text-[#0A192F] border-0 flex items-center justify-center cursor-pointer shadow-sm p-0"
                      >
                        <X size={11} strokeWidth={2.5} />
                      </button>
                    </div>
                    <div className="min-w-0 pr-1">
                      <div className="text-xs font-semibold text-[#0A192F] dark:text-white truncate max-w-[160px]">
                        {pendingImage.name || t("Gambar siap dikirim", "Image ready to send")}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {t("Struk, bukti transfer, atau catatan", "Receipt, transfer proof, or note")}
                      </div>
                    </div>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileChange}
                  className="hidden"
                />
                <div className={`flex items-center gap-1.5 sm:gap-2 mooduit-chat-input-wrapper bg-slate-100 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-2xl px-2.5 sm:px-3 py-2 ${!isLoggedIn ? "opacity-60" : ""}`}>
                  <button
                    type="button"
                    disabled={!isLoggedIn || isTyping}
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 rounded-full border-0 transition-all flex items-center justify-center shrink-0 bg-transparent text-[#0A192F] dark:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    title={t("Lampirkan / Foto Gambar (Struk, Bukti Transfer, Utang)", "Attach / Capture Image (Receipt, Transfer Proof, Debt)")}
                    aria-label={t("Lampirkan gambar", "Attach image")}
                    style={{ width: "36px", height: "36px" }}
                  >
                    <ImagePlus size={18} strokeWidth={1.85} />
                  </button>
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    disabled={!isLoggedIn}
                    value={chatInput}
                    onChange={(e) => {
                      setChatInput(e.target.value);
                      const el = e.target;
                      el.style.height = "auto";
                      el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
                    }}
                    onKeyDown={handleKeyDown}
                    onPaste={handleChatPaste}
                    className="!bg-transparent !border-0 !outline-none !ring-0 !shadow-none focus:!outline-none focus:!ring-0 focus:!border-0 p-0 pr-1 flex-1 min-w-0 text-[#0A192F] dark:text-white placeholder:text-[#334155] dark:placeholder:text-[#CBD5E1] text-xs sm:text-sm font-medium disabled:cursor-not-allowed overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] resize-none leading-snug max-h-24"
                    placeholder={
                      !isLoggedIn
                        ? t("Masuk akun untuk menggunakan AI Advisor", "Sign in to use AI Advisor")
                        : isListening
                        ? t("Mendengarkan suara kamu...", "Listening to your voice...")
                        : pendingImage
                        ? t("Tambahkan catatan gambar (opsional)...", "Add note for image (optional)...")
                        : t("Catat, edit, hapus, atau tanya saldo...", "Log, edit, delete, or check balance...")
                    }
                    style={{
                      minHeight: "24px",
                      outline: "none",
                      border: "none",
                      boxShadow: "none",
                      background: "transparent",
                      backgroundColor: "transparent",
                    }}
                  />
                  <button
                    type="button"
                    disabled={!isLoggedIn}
                    onClick={toggleListening}
                    className={`p-2 rounded-full border-0 transition-all flex items-center justify-center shrink-0 bg-transparent disabled:cursor-not-allowed disabled:opacity-50 ${
                      isListening
                        ? "text-[#B91C1C] dark:text-[#F87171] cursor-pointer"
                        : "text-[#0A192F] dark:text-white cursor-pointer"
                    }`}
                    title={isListening ? t("Hentikan Merekam", "Stop Recording") : t("Kirim Pesan Suara (Voice Note)", "Voice Input")}
                    style={{ width: "36px", height: "36px" }}
                  >
                    {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendMessage}
                    disabled={!isLoggedIn || (!chatInput.trim() && !pendingImage) || isTyping}
                    className={`p-2 rounded-xl border-0 transition-all flex items-center justify-center shrink-0 ${
                      isLoggedIn && (chatInput.trim() || pendingImage) && !isTyping
                        ? "bg-[#112F58] text-white cursor-pointer"
                        : "bg-slate-200 dark:bg-slate-700 text-[#334155] dark:text-[#CBD5E1] cursor-not-allowed"
                    }`}
                    style={{ width: "36px", height: "36px" }}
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
          className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex flex-col items-end"
          style={{
            transform: `translate(${pos.x}px, ${pos.y}px)`,
            transition: isDragging.current ? "none" : "transform 0.15s ease-out",
            touchAction: "none",
          }}
        >
          <motion.button
            type="button"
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
            title="MOODUIT AI Advisor"
            aria-label="MOODUIT AI Advisor"
          >
            {isChatOpen ? <X size={28} /> : <Sparkles size={28} className="animate-pulse" />}
          </motion.button>
        </div>
      )}
    </>
  );
};
