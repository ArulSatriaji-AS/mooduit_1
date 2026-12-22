import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Loader2, Share2, Sparkles, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import {
  dataUrlToBlob,
  downloadBirthdayPoster,
  generateBirthdayPoster,
} from '../utils/birthdayPoster';
import { fetchAiBirthdayWish } from '../utils/birthdayEmail';

export const isUserBirthdayToday = (dob: string) => {
  if (!dob) return false;
  const match = String(dob).match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!match) return false;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Makassar',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const month = Number(parts.find((part) => part.type === 'month')?.value || 0);
    const day = Number(parts.find((part) => part.type === 'day')?.value || 0);
    return month === Number(match[1]) && day === Number(match[2]);
  } catch {
    const today = new Date();
    return today.getMonth() + 1 === Number(match[1]) && today.getDate() === Number(match[2]);
  }
};

interface BirthdayModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName: string;
  userDob: string;
  userAvatar?: string;
  userKey?: string;
  customAiMessage?: string;
  posterDataUrl?: string;
}

export const BirthdayModal: React.FC<BirthdayModalProps> = ({
  isOpen,
  onClose,
  userName,
  customAiMessage,
  posterDataUrl: externalPosterDataUrl,
}) => {
  const { language, t } = useThemeLanguage();
  const [showConfetti, setShowConfetti] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [posterUrl, setPosterUrl] = useState<string>(externalPosterDataUrl || '');
  const [wishText, setWishText] = useState<string>(customAiMessage || '');

  useEffect(() => {
    if (!isOpen) return;
    setShowConfetti(true);
    const timer = window.setTimeout(() => setShowConfetti(false), 5000);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const preparePoster = async () => {
      if (externalPosterDataUrl) {
        setPosterUrl(externalPosterDataUrl);
        if (customAiMessage) setWishText(customAiMessage);
        return;
      }

      setIsGenerating(true);
      try {
        const resolvedWish =
          customAiMessage || (await fetchAiBirthdayWish(userName || 'Sobat Cuan', language));
        if (cancelled) return;
        setWishText(resolvedWish);

        const generatedDataUrl = await generateBirthdayPoster(
          userName || 'Sobat Cuan',
          resolvedWish
        );
        if (cancelled) return;
        setPosterUrl(generatedDataUrl);
      } catch (err) {
        console.error('Failed to generate 1080x1350 birthday poster:', err);
      } finally {
        if (!cancelled) setIsGenerating(false);
      }
    };

    preparePoster();
    return () => {
      cancelled = true;
    };
  }, [isOpen, externalPosterDataUrl, customAiMessage, userName, language]);

  const ensurePosterReady = async (): Promise<string> => {
    if (posterUrl) return posterUrl;
    const resolvedWish =
      wishText || customAiMessage || (await fetchAiBirthdayWish(userName || 'Sobat Cuan', language));
    const url = await generateBirthdayPoster(userName || 'Sobat Cuan', resolvedWish);
    setPosterUrl(url);
    return url;
  };

  const handleDownloadPoster = async () => {
    try {
      const url = await ensurePosterReady();
      downloadBirthdayPoster(url, userName);
      toast.success(
        t('Poster ulang tahun (1080x1350) berhasil diunduh! 🎉', 'Birthday poster (1080x1350) downloaded! 🎉')
      );
    } catch (error) {
      console.error('Failed to download birthday poster:', error);
      toast.error(t('Gagal mengunduh poster. Coba lagi.', 'Failed to download poster. Try again.'));
    }
  };

  const handleShare = async () => {
    try {
      const url = await ensurePosterReady();
      const blob = dataUrlToBlob(url);
      const safeName = (userName || 'mooduit-user')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const file = new File([blob], `mooduit-poster-ultah-${safeName || 'user'}.png`, {
        type: 'image/png',
      });
      const shareData = {
        title: t('Poster Ulang Tahun MOODUIT', 'MOODUIT Birthday Poster'),
        text: t(`Selamat ulang tahun, ${userName}! 🎂`, `Happy birthday, ${userName}! 🎂`),
        files: [file],
      };

      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
        return;
      }

      if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        toast.success(
          t(
            'Tautan disalin! Gunakan tombol Unduh Poster untuk menyimpan gambar.',
            'Link copied! Use Download Poster to save the image.'
          )
        );
      } else {
        toast.error(t('Perangkat ini belum mendukung fitur berbagi.', 'Sharing is not supported on this device.'));
      }
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        console.error('Failed to share birthday poster:', error);
        toast.error(t('Gagal membagikan poster. Coba lagi.', 'Failed to share poster.'));
      }
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center overflow-y-auto p-4 sm:p-6"
          style={{ backgroundColor: 'rgba(10, 25, 47, 0.78)', backdropFilter: 'blur(8px)' }}
          role="dialog"
          aria-modal="true"
          aria-label={t('Poster Ulang Tahun MOODUIT', 'MOODUIT Birthday Poster')}
        >
          {showConfetti && (
            <div className="fixed inset-0 pointer-events-none overflow-hidden">
              {[...Array(16)].map((_, index) => (
                <motion.div
                  key={index}
                  initial={{ top: '-10%', left: `${(index * 17) % 100}%`, rotate: 0 }}
                  animate={{ top: '110%', rotate: 360 }}
                  transition={{
                    duration: 3.2 + (index % 4) * 0.45,
                    repeat: Infinity,
                    ease: 'linear',
                    delay: (index % 6) * 0.22,
                  }}
                  className="absolute text-2xl sm:text-3xl"
                >
                  {['🎉', '✨', '🎈', '🎊', '🎂'][index % 5]}
                </motion.div>
              ))}
            </div>
          )}

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 24 }}
            transition={{ type: 'spring', damping: 24, stiffness: 230 }}
            className="relative z-10 w-full max-w-[440px] my-auto"
          >
            <div className="relative rounded-3xl bg-[#0A192F] p-3 border border-[#B9AB8C]/50 shadow-2xl">
              <div className="flex items-center justify-between px-2 pb-2.5">
                <div className="flex items-center gap-2 text-[#D8C9A7] text-xs font-bold tracking-wider uppercase">
                  <Sparkles size={15} className="text-[#B9AB8C]" />
                  <span>{t('Poster Ulang Tahun 1080×1350', 'Birthday Poster 1080×1350')}</span>
                </div>
                <button
                  onClick={onClose}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-300 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  type="button"
                  aria-label={t('Tutup', 'Close')}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* 4:5 Portrait Poster Canvas Preview */}
              <div className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden bg-[#112F58] border border-[#B9AB8C]/40 flex items-center justify-center">
                {isGenerating || !posterUrl ? (
                  <div className="flex flex-col items-center justify-center gap-3 text-center px-6">
                    <Loader2 size={32} className="animate-spin text-[#B9AB8C]" />
                    <p className="text-sm font-semibold text-white m-0">
                      {t('Merangkai poster & doa AI spesialmu...', 'Crafting your special AI birthday poster...')}
                    </p>
                  </div>
                ) : (
                  <img
                    src={posterUrl}
                    alt={t(`Poster Ulang Tahun ${userName}`, `${userName} Birthday Poster`)}
                    className="w-full h-full object-contain block"
                  />
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleDownloadPoster}
                  disabled={isGenerating}
                  className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border-0 bg-[#B9AB8C] px-4 py-2.5 text-sm font-bold text-[#0A192F] shadow-md transition hover:bg-[#cbbd9f] disabled:cursor-wait disabled:bg-slate-400 disabled:text-[#0A192F]"
                  type="button"
                >
                  <Download size={18} />
                  <span>{t('Unduh Poster', 'Download Poster')}</span>
                </button>
                <button
                  onClick={handleShare}
                  disabled={isGenerating}
                  className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#B9AB8C] bg-[#112F58] px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-[#1a447d] disabled:cursor-wait disabled:bg-slate-700 disabled:text-white"
                  type="button"
                >
                  <Share2 size={18} />
                  <span>{t('Bagikan', 'Share')}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
