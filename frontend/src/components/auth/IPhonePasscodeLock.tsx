import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Lock, Unlock, AlertCircle, ShieldCheck, Clipboard, Delete, RefreshCw } from 'lucide-react';

interface IPhonePasscodeLockProps {
  onUnlockSuccess: (token: string) => void;
}

const KEYPAD_BUTTONS = [
  { digit: '1', letters: '' },
  { digit: '2', letters: 'A B C' },
  { digit: '3', letters: 'D E F' },
  { digit: '4', letters: 'G H I' },
  { digit: '5', letters: 'J K L' },
  { digit: '6', letters: 'M N O' },
  { digit: '7', letters: 'P Q R S' },
  { digit: '8', letters: 'T U V' },
  { digit: '9', letters: 'W X Y Z' },
  { digit: 'paste', letters: 'PASTE' },
  { digit: '0', letters: '+' },
  { digit: 'delete', letters: 'DELETE' },
];

export const IPhonePasscodeLock: React.FC<IPhonePasscodeLockProps> = ({ onUnlockSuccess }) => {
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isShaking, setIsShaking] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<string>('');
  
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  // Update clock every second
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      );
      setCurrentDate(
        now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Submit PIN to backend verification endpoint
  const submitPin = useCallback(async (pinToVerify: string) => {
    if (isVerifying || pinToVerify.length !== 6) return;
    setIsVerifying(true);
    setErrorMsg('');

    try {
      const response = await fetch('/api/v1/users/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinToVerify })
      });

      const data = await response.json();

      if (response.ok && data.success && data.token) {
        setIsSuccess(true);
        setTimeout(() => {
          onUnlockSuccess(data.token);
        }, 400);
      } else {
        triggerError(data.detail || 'Incorrect Passcode');
      }
    } catch {
      triggerError('Unable to connect to security gateway. Try again.');
    } finally {
      setIsVerifying(false);
    }
  }, [isVerifying, onUnlockSuccess]);

  const triggerError = (msg: string) => {
    setIsShaking(true);
    setErrorMsg(msg);
    setTimeout(() => {
      setPin('');
      setIsShaking(false);
      hiddenInputRef.current?.focus();
    }, 600);
  };

  const handleDigitPress = (digit: string) => {
    if (isVerifying || isSuccess) return;

    if (digit === 'paste') {
      handleClipboardPaste();
      return;
    }

    if (digit === 'delete') {
      setPin((prev) => prev.slice(0, -1));
      setErrorMsg('');
      return;
    }

    if (pin.length < 6) {
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMsg('');
      if (nextPin.length === 6) {
        submitPin(nextPin);
      }
    }
  };

  // Fast paste on mobile/desktop via navigator.clipboard or hidden input
  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.replace(/\D/g, '').slice(0, 6);
      if (cleaned.length > 0) {
        setPin(cleaned);
        if (cleaned.length === 6) {
          submitPin(cleaned);
        }
      }
    } catch {
      // Fallback: prompt mobile keyboard/hidden input
      hiddenInputRef.current?.focus();
    }
  };

  // Handle physical / mobile keyboard input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isVerifying || isSuccess) return;

      if (e.key >= '0' && e.key <= '9') {
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        handleDigitPress('delete');
      } else if (e.key === 'Enter' && pin.length === 6) {
        submitPin(pin);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        // Allow native paste event to bubble to hidden input
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, isVerifying, isSuccess, submitPin]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-zinc-900 to-black select-none font-sans">
      {/* Background Ambient Glows */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-cyan-600/20 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-80 h-80 rounded-full bg-emerald-600/20 blur-[120px] pointer-events-none" />

      {/* Hidden input for mobile keyboard & long-press paste */}
      <input
        ref={hiddenInputRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={6}
        value={pin}
        onChange={(e) => {
          const val = e.target.value.replace(/\D/g, '').slice(0, 6);
          setPin(val);
          setErrorMsg('');
          if (val.length === 6) {
            submitPin(val);
          }
        }}
        className="absolute opacity-0 pointer-events-auto h-0 w-0 -top-10"
        autoFocus
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Main Glassmorphic Container */}
      <div
        onClick={() => hiddenInputRef.current?.focus()}
        className="relative w-full max-w-sm sm:max-w-md mx-auto px-6 py-8 flex flex-col items-center justify-between min-h-screen sm:min-h-0 sm:h-[840px] sm:rounded-3xl sm:border sm:border-white/10 sm:backdrop-blur-2xl sm:bg-white/[0.04] sm:shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
      >
        {/* iOS Status & Padlock Header */}
        <div className="w-full flex flex-col items-center pt-4 sm:pt-2">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 backdrop-blur-md mb-4 text-xs font-medium text-slate-300">
            {isSuccess ? (
              <Unlock className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span>{isSuccess ? 'Terminal Unlocked' : 'AI Trading Security'}</span>
          </div>

          <div className="text-center">
            <h1 className="text-5xl sm:text-6xl font-light tracking-tight text-white/95">
              {currentTime || '00:00'}
            </h1>
            <p className="text-sm font-medium text-slate-400 mt-1">
              {currentDate || 'Loading...'}
            </p>
          </div>
        </div>

        {/* Passcode Instruction & Dots Indicator */}
        <div className="w-full flex flex-col items-center my-6">
          <p className="text-sm tracking-wide text-slate-300 mb-6 font-medium">
            Enter Passcode
          </p>

          {/* 6 iOS Glass Passcode Dots */}
          <div
            className={`flex items-center gap-5 transition-transform duration-200 ${
              isShaking ? 'animate-bounce text-red-500' : ''
            }`}
          >
            {[0, 1, 2, 3, 4, 5].map((index) => {
              const isFilled = index < pin.length;
              return (
                <div
                  key={index}
                  className={`relative w-4 h-4 rounded-full border transition-all duration-200 ${
                    isSuccess
                      ? 'bg-emerald-400 border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)] scale-110'
                      : isFilled
                      ? 'bg-white border-white shadow-[0_0_10px_rgba(255,255,255,0.7)] scale-105'
                      : 'border-white/30 bg-white/5'
                  }`}
                />
              );
            })}
          </div>

          {/* Status / Error Message */}
          <div className="h-6 mt-4 flex items-center justify-center text-center">
            {isVerifying && (
              <span className="flex items-center gap-1.5 text-xs text-cyan-400 animate-pulse">
                <RefreshCw className="w-3 h-3 animate-spin" /> Verifying Passcode...
              </span>
            )}
            {errorMsg && !isVerifying && (
              <span className="flex items-center gap-1 text-xs text-rose-400 font-medium px-2 py-0.5 rounded bg-rose-950/40 border border-rose-800/50">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {errorMsg}
              </span>
            )}
          </div>
        </div>

        {/* Circular iPhone Keypad */}
        <div className="w-full max-w-[290px] grid grid-cols-3 gap-x-5 gap-y-4 mb-4">
          {KEYPAD_BUTTONS.map((btn, idx) => {
            const isPaste = btn.digit === 'paste';
            const isDelete = btn.digit === 'delete';

            if (isPaste) {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDigitPress('paste');
                  }}
                  className="flex flex-col items-center justify-center w-18 h-18 sm:w-20 sm:h-20 rounded-full text-slate-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.12] active:bg-white/[0.22] backdrop-blur-xl border border-white/10 active:scale-95 transition-all touch-manipulation cursor-pointer"
                  title="Paste Passcode"
                >
                  <Clipboard className="w-5 h-5 text-cyan-400" />
                  <span className="text-[9px] uppercase tracking-wider font-semibold text-cyan-300 mt-1">
                    Paste
                  </span>
                </button>
              );
            }

            if (isDelete) {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDigitPress('delete');
                  }}
                  disabled={pin.length === 0}
                  className={`flex flex-col items-center justify-center w-18 h-18 sm:w-20 sm:h-20 rounded-full backdrop-blur-xl border border-white/10 active:scale-95 transition-all touch-manipulation cursor-pointer ${
                    pin.length === 0
                      ? 'opacity-30 cursor-not-allowed bg-transparent border-transparent'
                      : 'text-slate-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.12] active:bg-white/[0.22]'
                  }`}
                  title="Delete"
                >
                  <Delete className="w-5 h-5 text-rose-400" />
                  <span className="text-[9px] uppercase tracking-wider font-semibold text-rose-300 mt-1">
                    Delete
                  </span>
                </button>
              );
            }

            return (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDigitPress(btn.digit);
                }}
                className="flex flex-col items-center justify-center w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:bg-white/[0.28] backdrop-blur-2xl border border-white/15 text-white active:scale-95 transition-all touch-manipulation cursor-pointer shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]"
              >
                <span className="text-2xl sm:text-3xl font-light leading-none">
                  {btn.digit}
                </span>
                {btn.letters ? (
                  <span className="text-[8px] sm:text-[9px] font-semibold tracking-widest text-slate-400 mt-0.5 leading-none">
                    {btn.letters}
                  </span>
                ) : (
                  <span className="h-[9px]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Security Badge Footer */}
        <div className="w-full flex items-center justify-center gap-2 pt-2 text-xs text-slate-500 font-medium">
          <ShieldCheck className="w-4 h-4 text-emerald-500/80" />
          <span>Constant-Time HMAC-SHA256 Protected</span>
        </div>
      </div>
    </div>
  );
};
