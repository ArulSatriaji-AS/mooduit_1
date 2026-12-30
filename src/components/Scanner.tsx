import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Camera, Image as ImageIcon, Check, X, Loader2, Save, AlertCircle, RefreshCw, Sparkles, Lock, Keyboard } from 'lucide-react';
import { insertTransaction } from '../utils/api';
import { getDeviceLocalDate } from '../utils/monthlyCycle';
import { Wallet, fetchWalletsDataResult, matchWalletBySource, dispatchWalletsUpdated, formatWalletName } from '../utils/wallets';
import { callGeminiHybrid } from '../utils/geminiClient';
import { toast } from 'react-hot-toast';
import { EXPENSE_CATEGORIES } from './CategoryIcon';

interface ScannerProps {
  onNavigate: (page: string, data?: any) => void;
  transactions?: any[];
  setTransactions?: React.Dispatch<React.SetStateAction<any[]>>;
  wallets?: Wallet[];
  isLoggedIn?: boolean;
  onRequestAuth?: () => void;
}

export default function Scanner({ onNavigate, transactions, setTransactions, wallets: propWallets, isLoggedIn = true, onRequestAuth }: ScannerProps) {
  const [step, setStep] = useState<'capture' | 'loading' | 'result'>('capture');
  const [kameraError, setKameraError] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [localWallets, setLocalWallets] = useState<Wallet[]>([]);
  const availableWallets = propWallets && propWallets.length > 0 ? propWallets : localWallets;

  useEffect(() => {
    const loadW = async () => {
      const email = localStorage.getItem('userEmail') || '';
      if (!email) return;
      const result = await fetchWalletsDataResult(email);
      if (!result.ok) {
        if (result.data.wallets.length > 0) {
          setLocalWallets((prev) => (prev.length > 0 ? prev : result.data.wallets));
        }
        return;
      }
      setLocalWallets(result.data.wallets);
    };
    if (!propWallets) loadW();
    window.addEventListener('walletsUpdated', loadW);
    return () => window.removeEventListener('walletsUpdated', loadW);
  }, [propWallets]);

  const [hasilOcr, setHasilOcr] = useState<{
    totalHarga: number;
    tanggal: string;
    kategori: string;
    nama: string;
    uangBayar: number;
    icon: string;
    walletId: string;
    paymentSource: string;
    items?: { namaItem: string; harga: number }[];
  }>({
    totalHarga: 0,
    tanggal: '',
    kategori: 'Lainnya',
    nama: '',
    uangBayar: 0,
    icon: 'Lainnya',
    walletId: '',
    paymentSource: '',
    items: []
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);

  const daftarKategori = EXPENSE_CATEGORIES;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: any = null;

    const startCamera = async () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }

      try {
        try {
          // Memaksa kamera menangkap resolusi tinggi (FHD) agar teks struk tidak buram
          stream = await navigator.mediaDevices.getUserMedia({ 
            video: { 
              facingMode: facingMode,
              width: { ideal: 1920 },
              height: { ideal: 1080 } 
            } 
          });
        } catch (err) {
          console.warn(`Gagal memuat resolusi tinggi, mencoba fallback kamera standard...`);
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(e => console.warn("Auto-play dicegah browser:", e));
        }
        setKameraError(false);
        setIsCameraActive(true);
      } catch (err) {
        console.warn("Akses kamera ditolak atau diblokir sandbox:", err);
        setKameraError(true);
        setIsCameraActive(false);
      }
    };

    if (step === 'capture') {
      timer = setTimeout(() => {
        startCamera();
      }, 150);
    }

    return () => {
      clearTimeout(timer);
      setIsCameraActive(false);
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
      if (videoRef.current && videoRef.current.srcObject) {
        const activeStream = videoRef.current.srcObject as MediaStream;
        activeStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [facingMode, step]);

  const toggleCamera = () => {
    setFacingMode(prev => prev === 'environment' ? 'user' : 'environment');
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64String = reader.result as string;
        const base64Data = base64String.split(',')[1];
        resolve(base64Data);
      };
      reader.onerror = error => reject(error);
    });
  };

  const memprosesGambarDenganVisionAPI = async (file: File) => {
    try {
      const rawImage = await fileToBase64(file);
      const cleanBase64 = rawImage.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, "");
      const mimeType = file.type || "image/jpeg";
      
      const userEmail = localStorage.getItem("userEmail") || "";
      const response = await fetch("/api/scan-receipt", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          image: cleanBase64,
          mimeType: mimeType,
          user_email: userEmail
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        let errMsg = errorData.error || "Gagal menganalisa struk";
        if (errorData.details) {
          if (errorData.details.includes("503") || errorData.details.includes("high demand") || errorData.details.includes("UNAVAILABLE")) {
            errMsg = "Server AI sedang sibuk (high demand). Silakan coba scan beberapa saat lagi.";
          } else {
            errMsg = `${errMsg}: ${errorData.details}`;
          }
        }
        throw new Error(errMsg);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.warn("Server /api/scan-receipt tidak tersedia, mencoba fallback Gemini hybrid:", error);
      try {
        const rawImage = await fileToBase64(file);
        const cleanBase64 = rawImage.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, "");
        const mimeType = file.type || "image/jpeg";
        const prompt = `Ekstrak data struk belanja ini menjadi JSON valid saja tanpa markdown: {"merchantName":string,"totalAmount":number,"date":"YYYY-MM-DD","category":"Kebutuhan|Hiburan|Belanja","cashPaid":number,"paymentSource":string,"items":[{"namaItem":string,"harga":number}]}`;
        const hybridRes = await callGeminiHybrid({
          contents: [
            { type: "image", mime_type: mimeType, data: cleanBase64 },
            { type: "text", text: prompt },
          ],
          model: "gemini-2.5-flash",
        });
        const cleanJson = hybridRes.text.replace(/```json/g, "").replace(/```/g, "").trim();
        return JSON.parse(cleanJson);
      } catch (fallbackErr) {
        console.warn("Fallback Gemini hybrid gagal:", fallbackErr);
        throw error;
      }
    }
  };

  const handleProsesStrukAsli = async (file: File) => {
    setStep('loading');
    
    try {
      const data = await memprosesGambarDenganVisionAPI(file);
      
      const detectedSource = String(data.paymentSource || "").trim();
      const matchedLocal = !data.matchedWalletId && detectedSource
        ? matchWalletBySource(detectedSource, availableWallets)
        : null;
      const autoWalletId =
        data.matchedWalletId ||
        matchedLocal?.id ||
        "";

      setHasilOcr({
        totalHarga: data.totalAmount || 0,
        tanggal: data.date || getDeviceLocalDate(),
        kategori: data.category || data.suggestedCategory || "Lainnya",
        nama: data.merchantName && data.merchantName.trim() !== "" ? data.merchantName : "Merchant Tidak Terdeteksi",
        uangBayar: data.cashPaid || data.totalAmount || 0,
        icon: data.icon || "🧾",
        walletId: autoWalletId,
        paymentSource: detectedSource,
        items: data.items || []
      });
      
      setStep('result');
      if (data.isFallback) {
        toast.success("Struk diproses dengan Simulasi AI Ekstraksi!");
      } else {
        toast.success(
          autoWalletId && detectedSource
            ? `Struk dianalisis! Sumber dana terdeteksi: ${detectedSource}`
            : "Struk berhasil dianalisis oleh Gemini!"
        );
      }
    } catch (error: any) {
      console.error("Gagal membaca struk secara fisik:", error);
      setHasilOcr({
        totalHarga: 0,
        tanggal: getDeviceLocalDate(),
        kategori: "Lainnya",
        nama: "Merchant Tidak Terdeteksi",
        uangBayar: 0,
        icon: "📦",
        walletId: "",
        paymentSource: "",
        items: []
      });
      setStep('result');
      toast.error(error.message || "Gagal menganalisis struk. Silakan coba lagi.");
    }
  };

  const saveTransaction = () => {
    const tempId = Date.now();
    const newTransaction = {
      id: tempId,
      nominal: hasilOcr.totalHarga,
      catatan: hasilOcr.nama,
      kategori: hasilOcr.kategori,
      tanggal: hasilOcr.tanggal,
      jenis: 'pengeluaran',
      wallet_id: hasilOcr.walletId || null,
      icon: hasilOcr.icon
    };

    const user_email = localStorage.getItem("userEmail") || "";
    if (setTransactions) {
      setTransactions(prev => [newTransaction, ...prev]);
    }
    
    onNavigate('dashboard', {
      nominal: hasilOcr.totalHarga.toString(),
      catatan: hasilOcr.nama,
      kategori: hasilOcr.kategori,
      openManual: false
    });

    insertTransaction(newTransaction, user_email).then((inserted) => {
      if (setTransactions) {
        setTransactions(prev => {
          const index = prev.findIndex(t => String(t.id) === String(tempId));
          if (index !== -1) {
            const next = [...prev];
            next[index] = inserted;
            return next;
          }
          return prev;
        });
      }
      dispatchWalletsUpdated();
      if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
        (window as any).triggerTransactionSuccess(inserted.currentStreak, inserted.streakIncreasedToday, {
          type: inserted.type,
          amount: inserted.amount,
          category: inserted.category
        });
      }
    }).catch((err) => {
      console.error("Failed to persist OCR transaction to DB:", err);
      if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
        (window as any).triggerTransactionSuccess(undefined, undefined, {
          type: 'expense',
          amount: hasilOcr.totalHarga || 0,
          category: hasilOcr.kategori || 'Scanning Struk'
        });
      }
    });
  };

  const captureImage = async () => {
    if (videoRef.current && canvasRef.current) {
      const canvas = canvasRef.current;
      canvas.width = videoRef.current.videoWidth || 1920;
      canvas.height = videoRef.current.videoHeight || 1080;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(async (blob) => {
          if (blob) {
            const file = new File([blob], "capture.jpg", { type: "image/jpeg" });
            handleProsesStrukAsli(file);
          }
        }, 'image/jpeg');
      }
    }
  };

  if (!isLoggedIn) {
    return (
      <div className="container py-6 min-vh-80 d-flex flex-column align-items-center justify-content-center">
        <div className="w-full max-w-md bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-6 sm:p-8 shadow-lg text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#112F58]/10 dark:bg-[#B9AB8C]/15 text-[#112F58] dark:text-[#B9AB8C] flex items-center justify-center">
            <Lock size={26} strokeWidth={1.75} />
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-[#0A192F] dark:text-white mb-2">
            Scan Struk AI Terkunci
          </h3>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] font-medium mb-6 leading-relaxed">
            Login untuk menggunakan Scan Struk AI
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onRequestAuth?.()}
              className="w-full py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer transition-colors"
            >
              Masuk Sekarang
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigate('dashboard', {
                  openManual: true,
                  nominal: '',
                  catatan: '',
                  kategori: 'Kebutuhan',
                })
              }
              className="w-full py-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-[#0A192F] dark:text-white font-bold text-sm border border-[#CBD5E1] dark:border-slate-600 cursor-pointer transition-colors inline-flex items-center justify-center gap-2"
            >
              <Keyboard size={16} strokeWidth={1.75} />
              <span>Gunakan Input Manual</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4 min-vh-80 d-flex flex-column align-items-center justify-content-center">
      <AnimatePresence mode="wait">
        {step === 'capture' && (
          <motion.div 
            key="capture"
            initial={{ opacity: 0, y: 20 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: -20 }}
            className="w-100 text-center"
            style={{ maxWidth: '420px' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-4 w-100 px-2">
              <button
                type="button"
                aria-label="Tutup"
                className="w-9 h-9 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                style={{ borderRadius: '9999px' }}
                onClick={() => onNavigate('dashboard')}
              >
                <X size={20} strokeWidth={2.2} />
              </button>
              <h4 className="fw-800 text-[#0A192F] dark:text-white mb-0">Scan Transaksi</h4>
              <div style={{ width: '36px' }}></div>
            </div>

            <div className="relative w-full max-w-sm aspect-[3/4] bg-black rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center mb-5 mx-auto">
              <video 
                ref={videoRef} 
                autoPlay={true}
                playsInline={true}
                muted={true}
                className="absolute top-0 left-0 w-full h-full object-cover z-0" 
              ></video>
              
              <canvas ref={canvasRef} className="hidden"></canvas>
              
              <div className="absolute inset-x-8 top-12 bottom-20 border-2 border-white/30 z-10 rounded-xl pointer-events-none">
                 <div className="absolute top-1/2 left-0 w-full h-[2px] bg-teal-400 shadow-[0_0_15px_rgba(45,212,191,0.8)] z-30 animate-pulse"></div>
              </div>
              
              <p className="absolute bottom-6 left-0 right-0 text-center text-white text-xs font-bold tracking-wider z-20 bg-black/40 py-1">
                ARAHKAN KE STRUK
              </p>
            </div>

            <div className="d-flex align-items-center justify-content-center gap-4">
              <button 
                className="d-flex flex-column align-items-center gap-1 btn border-0 p-0 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white transition-all"
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 text-[#0A192F] dark:text-white rounded-circle p-3 shadow-sm mb-1">
                  <ImageIcon size={22} />
                </div>
                <span className="fw-bold x-small">Upload</span>
              </button>

              <button 
                className="btn bg-white rounded-circle p-1 shadow-lg border-2 border-[#112F58] transition-all hover:scale-105" 
                style={{ width: '82px', height: '82px' }}
                onClick={captureImage}
              >
                <div className="bg-[#112F58] rounded-circle w-100 h-100 d-flex align-items-center justify-content-center text-white">
                  <Camera size={28} />
                </div>
              </button>

              <button 
                className="d-flex flex-column align-items-center gap-1 btn border-0 p-0 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white transition-all"
                onClick={toggleCamera}
              >
                <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 text-[#0A192F] dark:text-white rounded-circle p-3 shadow-sm mb-1">
                  <RefreshCw size={22} />
                </div>
                <span className="fw-bold x-small">Tukar</span>
              </button>
            </div>

            <input type="file" ref={fileInputRef} hidden accept="image/*" onChange={(e) => {
              if (e.target.files?.[0]) {
                handleProsesStrukAsli(e.target.files[0]);
              }
            }} />
          </motion.div>
        )}

        {step === 'loading' && (
          <motion.div 
            key="loading"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="min-h-screen d-flex flex-column align-items-center justify-center text-center p-4"
          >
            <div className="p-5 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 shadow-sm rounded-xl w-100" style={{ maxWidth: '400px' }}>
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                className="mb-4 d-inline-block text-[#0A192F] dark:text-white"
              >
                <Loader2 size={48} />
              </motion.div>
              <h5 className="fw-bold mb-3 text-[#0A192F] dark:text-white">Menganalisis Struk...</h5>
              <div className="skeleton-loader h-2 rounded-full mb-2 w-100"></div>
              <div className="skeleton-loader h-2 rounded-full mb-4 w-75 mx-auto"></div>
              <p className="text-[#334155] dark:text-[#CBD5E1] small font-medium inline-flex items-center justify-center gap-1.5">
                <Sparkles size={14} className="text-[#112F58] dark:text-[#B9AB8C] shrink-0" />
                <span>AI sedang menganalisa strukmu...</span>
              </p>
            </div>
          </motion.div>
        )}

        {step === 'result' && (
          <motion.div 
            key="result"
            initial={{ opacity: 0, scale: 0.95 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-100"
            style={{ maxWidth: '440px' }}
          >
            <div className="text-center mb-5">
              <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-circle shadow-lg d-inline-flex align-items-center justify-content-center mb-4" style={{ width: '80px', height: '80px', fontSize: '32px' }}>
                {hasilOcr.icon}
              </div>
              <h3 className="fw-800 text-[#0A192F] dark:text-white mb-1">{hasilOcr.nama}</h3>
              <p className="text-[#334155] dark:text-[#CBD5E1] small fw-bold tracking-widest uppercase inline-flex items-center justify-center gap-1.5">
                <Sparkles size={14} className="text-[#112F58] dark:text-[#B9AB8C] shrink-0" />
                <span>Analisa AI MOODUIT (Cek & Edit Hasil)</span>
              </p>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-[2.5rem] p-6 shadow-2xl border border-[#CBD5E1] dark:border-slate-700 mb-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4">
                <div className="bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-[#047857] dark:text-[#34D399] px-3 py-1 rounded-full text-[10px] font-bold flex items-center gap-1.5 shadow-sm">
                  <span className="flex h-1.5 w-1.5 rounded-full bg-[#047857] dark:bg-[#34D399] animate-pulse"></span>
                  AKURAT
                </div>
              </div>

              <div className="space-y-6 pt-4">
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] x-small fw-bold uppercase tracking-widest mb-2 block">Total Belanja (Dicatat)</label>
                  <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0F172A] p-3 rounded-2xl border border-[#CBD5E1] dark:border-slate-600">
                    <span className="text-2xl font-bold text-[#0A192F] dark:text-white whitespace-nowrap shrink-0">Rp</span>
                    <input 
                      type="text" 
                      className="bg-transparent border-0 text-4xl font-extrabold text-[#0A192F] dark:text-white focus:outline-none w-full" 
                      value={hasilOcr.totalHarga.toLocaleString('id-ID')}
                      onChange={(e) => {
                        const rawValue = e.target.value.replace(/\D/g, "");
                        setHasilOcr(prev => ({ ...prev, totalHarga: Number(rawValue) }));
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] x-small fw-bold uppercase tracking-widest mb-1 block">Merchant</label>
                    <input 
                      type="text" 
                      className="w-full bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl p-3 text-sm font-bold text-[#0A192F] dark:text-white focus:border-[#112F58] focus:outline-none" 
                      value={hasilOcr.nama}
                      onChange={(e) => setHasilOcr(prev => ({ ...prev, nama: e.target.value }))}
                    />
                  </div>

                  {hasilOcr.items && hasilOcr.items.length > 0 && (
                    <div className="bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl p-3">
                      <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] fw-bold uppercase tracking-widest mb-2 block">Daftar Barang Belanja (Itemized)</label>
                      <div className="space-y-1.5" style={{ maxHeight: '120px', overflowY: 'auto' }}>
                        {hasilOcr.items.map((it, idx) => (
                          <div key={idx} className="d-flex justify-content-between align-items-center text-xs">
                            <span className="text-[#334155] dark:text-[#CBD5E1] font-medium">{it.namaItem}</span>
                            <span className="text-[#0A192F] dark:text-white font-bold">Rp {it.harga.toLocaleString('id-ID')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-4 w-full">
                    <div className="flex-1 w-full">
                      <label className="text-[#334155] dark:text-[#CBD5E1] x-small fw-800 uppercase block mb-1">Tanggal</label>
                      <input 
                        type="date" 
                        className="w-full bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl p-3 text-xs font-bold text-[#0A192F] dark:text-white focus:border-[#112F58] focus:outline-none" 
                        value={hasilOcr.tanggal}
                        onChange={(e) => setHasilOcr(prev => ({ ...prev, tanggal: e.target.value }))}
                      />
                    </div>
                    <div className="flex-1 w-full">
                      <label className="text-[#334155] dark:text-[#CBD5E1] x-small fw-800 uppercase block mb-1">Kategori</label>
                      <select 
                        className="w-full bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl p-3 text-xs font-bold text-[#0A192F] dark:text-white focus:border-[#112F58] focus:outline-none appearance-none"
                        value={hasilOcr.kategori}
                        onChange={(e) => {
                          const selectedKat = daftarKategori.find(k => k.id === e.target.value);
                          setHasilOcr(prev => ({ ...prev, kategori: e.target.value, icon: selectedKat ? selectedKat.id : "Lainnya" }));
                        }}
                      >
                        {daftarKategori.map(kat => (
                          <option key={kat.id} value={kat.id}>{kat.id}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] x-small fw-800 uppercase flex items-center justify-between gap-2 mb-1">
                      <span>SUMBER / TUJUAN DANA</span>
                      {hasilOcr.paymentSource && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#B9AB8C] text-[#0A192F]">
                          Terdeteksi: {hasilOcr.paymentSource}
                        </span>
                      )}
                    </label>
                    <select
                      className="w-full bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl p-3 text-xs font-bold text-[#0A192F] dark:text-white focus:border-[#112F58] focus:outline-none appearance-none"
                      value={hasilOcr.walletId}
                      onChange={(e) => setHasilOcr(prev => ({ ...prev, walletId: e.target.value }))}
                    >
                      <option value="">Kas Umum (Saldo Utama)</option>
                      {availableWallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {`${formatWalletName(w.name)} — Rp ${Number(w.current_balance ?? w.initial_balance ?? 0).toLocaleString('id-ID')}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <button 
                className="w-100 py-4 rounded-[1.5rem] bg-[#112F58] border-0 text-white font-bold text-lg shadow-xl hover:scale-[0.98] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                onClick={saveTransaction}
              >
                <Save size={24} />
                <span>Konfirmasi & Simpan</span>
              </button>
              
              <button 
                className="w-100 py-3 rounded-xl bg-transparent border-0 text-[#334155] dark:text-[#CBD5E1] text-sm font-bold hover:text-[#0A192F] dark:hover:text-white transition-colors cursor-pointer"
                onClick={() => setStep('capture')}
              >
                Ulangi Scan Struk
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
