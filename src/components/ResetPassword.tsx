import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Lock, Eye, EyeOff, CheckCircle, Shield, ArrowLeft } from 'lucide-react';

interface ResetPasswordProps {
  token: string;
  onClose: () => void;
}

export default function ResetPassword({ token, onClose }: ResetPasswordProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const language = localStorage.getItem('language') || 'id';

  const t = (idText: string, enText: string) => {
    return language === 'id' ? idText : enText;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!password.trim()) {
      setErrorMessage(t('Kata sandi baru wajib diisi!', 'New password is required!'));
      return;
    }

    if (password.length < 6) {
      setErrorMessage(t('Kata sandi minimal harus 6 karakter!', 'Password must be at least 6 characters!'));
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage(t('Konfirmasi kata sandi tidak cocok!', 'Password confirmation does not match!'));
      return;
    }

    setStatus('submitting');
    try {
      const res = await fetch('/api/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          token,
          newPassword: password
        })
      });

      const responseText = await res.text();
      let data: any = {};
      try {
        data = responseText ? JSON.parse(responseText) : {};
      } catch (error) {
        console.error("Gagal parse JSON Reset Password:", responseText);
        throw new Error(t("Terjadi kesalahan pada server. Silakan coba lagi.", "Server error occurred. Please try again."));
      }

      if (!res.ok) {
        setErrorMessage(data.message || data.error || t('Gagal mengatur ulang kata sandi!', 'Failed to reset password!'));
        setStatus('idle');
        return;
      }

      setStatus('success');
    } catch (err: any) {
      setErrorMessage(err.message || 'Error occurred');
      setStatus('idle');
    }
  };

  return (
    <div className="auth-container d-flex align-items-center justify-content-center min-vh-100 px-3">
      <motion.div 
        className="auth-card card shadow-lg bg-white dark:bg-slate-900 border-0 overflow-hidden"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        style={{ maxWidth: '420px', width: '100%', borderRadius: '16px' }}
      >
        <div className="p-4 sm:p-5">
          {/* Header */}
          <div className="text-center mb-4">
            <div className="mx-auto mb-3 flex items-center justify-center w-12 h-12 rounded-full bg-[#B9AB8C] text-[#0A192F]">
              <Shield size={24} />
            </div>
            <h3 className="auth-title text-2xl font-bold text-[#0A192F] dark:text-white mb-2">
              {t('Atur Ulang Kata Sandi', 'Reset Password')}
            </h3>
            <p className="small text-[#334155] dark:text-[#CBD5E1] font-medium">
              {t('Masukkan kata sandi baru Anda di bawah untuk memulihkan akses akun Anda.', 'Enter your new password below to regain access to your account.')}
            </p>
          </div>

          {status === 'success' ? (
            <div className="text-center py-4">
              <div className="mx-auto mb-3 flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-[#047857] dark:text-[#34D399]">
                <CheckCircle size={28} />
              </div>
              <h5 className="fw-bold text-[#0A192F] dark:text-white mb-2">
                {t('Berhasil Diperbarui!', 'Successfully Updated!')}
              </h5>
              <p className="small text-[#334155] dark:text-[#CBD5E1] font-medium mb-4">
                {t('Kata sandi baru Anda telah berhasil disimpan. Anda sekarang dapat masuk kembali ke MOODUIT.', 'Your new password has been successfully saved. You can now log back into MOODUIT.')}
              </p>
              <button 
                onClick={onClose}
                className="btn-auth-submit w-full py-2.5 bg-[#112F58] hover:bg-[#1a427a] text-white font-semibold rounded-lg border-0 shadow-sm transition-colors duration-200"
              >
                {t('Masuk Sekarang', 'Log In Now')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {errorMessage && (
                <div className="mb-3 p-3 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-[#B91C1C] dark:text-[#F87171] rounded-lg font-semibold">
                  {errorMessage}
                </div>
              )}

              {/* Password Baru */}
              <div className="mb-3">
                <label className="auth-input-label block text-xs font-bold text-[#0A192F] dark:text-white mb-1">
                  {t('Kata Sandi Baru', 'New Password')}
                </label>
                <div className="auth-input-group relative flex items-center border border-[#CBD5E1] dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-[#0F172A]">
                  <span className="auth-input-addon px-3 text-[#334155] dark:text-[#CBD5E1]">
                    <Lock size={18} />
                  </span>
                  <input 
                    type={showPassword ? 'text' : 'password'} 
                    className="auth-input-field w-full py-2.5 bg-transparent border-0 focus:outline-none focus:ring-0 text-[#0A192F] dark:text-white pr-10 font-semibold" 
                    placeholder={t('Kata sandi baru...', 'New password...')} 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required 
                  />
                  <button
                    type="button"
                    className="auth-eye-btn absolute right-3 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Konfirmasi Password */}
              <div className="mb-4">
                <label className="auth-input-label block text-xs font-bold text-[#0A192F] dark:text-white mb-1">
                  {t('Konfirmasi Kata Sandi Baru', 'Confirm New Password')}
                </label>
                <div className="auth-input-group relative flex items-center border border-[#CBD5E1] dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-[#0F172A]">
                  <span className="auth-input-addon px-3 text-[#334155] dark:text-[#CBD5E1]">
                    <Lock size={18} />
                  </span>
                  <input 
                    type={showConfirm ? 'text' : 'password'} 
                    className="auth-input-field w-full py-2.5 bg-transparent border-0 focus:outline-none focus:ring-0 text-[#0A192F] dark:text-white pr-10 font-semibold" 
                    placeholder={t('Ulangi kata sandi baru...', 'Repeat new password...')} 
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required 
                  />
                  <button
                    type="button"
                    className="auth-eye-btn absolute right-3 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white"
                    onClick={() => setShowConfirm(!showConfirm)}
                  >
                    {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button 
                type="submit" 
                disabled={status === 'submitting'}
                className="btn-auth-submit w-full py-2.5 bg-[#112F58] hover:bg-[#1a427a] text-white font-semibold rounded-lg border-0 shadow-sm transition-colors duration-200 mb-3"
              >
                {status === 'submitting' 
                  ? t('Memperbarui...', 'Updating...') 
                  : t('Perbarui Kata Sandi', 'Update Password')}
              </button>

              {/* Back to login */}
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 bg-transparent border-0 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors duration-200 cursor-pointer"
              >
                <ArrowLeft size={14} />
                {t('Kembali ke Halaman Utama', 'Back to Main Page')}
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
