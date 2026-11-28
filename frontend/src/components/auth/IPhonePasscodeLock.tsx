import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Lock, Unlock, AlertCircle, ShieldCheck, RefreshCw } from 'lucide-react';

interface IPhonePasscodeLockProps {
  onUnlockSuccess: (token: string) => void;
}

interface KeypadItem {
  digit: string;
  letters: string;
  isSpecial?: boolean;
}

const KEYPAD_ROWS: KeypadItem[][] = [
  [
    { digit: '1', letters: '' },
    { digit: '2', letters: 'A B C' },
    { digit: '3', letters: 'D E F' }
  ],
  [
    { digit: '4', letters: 'G H I' },
    { digit: '5', letters: 'J K L' },
    { digit: '6', letters: 'M N O' }
  ],
  [
    { digit: '7', letters: 'P Q R S' },
    { digit: '8', letters: 'T U V' },
    { digit: '9', letters: 'W X Y Z' }
  ],
  [
    { digit: 'PASTE', letters: '', isSpecial: true },
    { digit: '0', letters: '+' },
    { digit: 'DELETE', letters: '', isSpecial: true }
  ]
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

  // Real-time iOS Lock Screen clock & date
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

  const handleDigitPress = (key: KeypadItem) => {
    if (isVerifying || isSuccess) return;

    if (key.digit === 'PASTE') {
      handleClipboardPaste();
      return;
    }

    if (key.digit === 'DELETE') {
      setPin((prev) => prev.slice(0, -1));
      setErrorMsg('');
      return;
    }

    if (pin.length < 6) {
      const nextPin = pin + key.digit;
      setPin(nextPin);
      setErrorMsg('');
      if (nextPin.length === 6) {
        submitPin(nextPin);
      }
    }
  };

  // Instant clipboard paste for mobile & desktop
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
      // Fallback: trigger hidden input focus for mobile long-press paste
      hiddenInputRef.current?.focus();
    }
  };

  // Physical & mobile keyboard events listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isVerifying || isSuccess) return;

      if (e.key >= '0' && e.key <= '9') {
        if (pin.length < 6) {
          const nextPin = pin + e.key;
          setPin(nextPin);
          setErrorMsg('');
          if (nextPin.length === 6) {
            submitPin(nextPin);
          }
        }
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
        setErrorMsg('');
      } else if (e.key === 'Enter' && pin.length === 6) {
        submitPin(pin);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, isVerifying, isSuccess, submitPin]);

  return (
    <div 
      onClick={() => hiddenInputRef.current?.focus()}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-10 sm:py-12 select-none overflow-y-auto text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Segoe_UI',Roboto,sans-serif]"
      style={{
        background: 'linear-gradient(175deg, #182848 0%, #1a365d 25%, #0f2038 55%, #08111e 100%)'
      }}
    >
      {/* Background Soft iOS Frosted Aura */}
      <div className="absolute top-[18%] w-96 h-96 rounded-full bg-blue-400/15 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[20%] w-80 h-80 rounded-full bg-indigo-500/10 blur-[100px] pointer-events-none" />

      {/* Hidden input to support mobile native long-press paste & fast soft keyboard */}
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

      {/* Top Section: iOS Lock Icon, Time & Date */}
      <div className="w-full flex flex-col items-center pt-2 sm:pt-4">
        {/* iOS Lock Glyph */}
        <div className="mb-3">
          {isSuccess ? (
            <Unlock className="w-7 h-7 text-white stroke-[2.2] animate-bounce" />
          ) : (
            <Lock className="w-7 h-7 text-white/90 stroke-[2.2]" />
          )}
        </div>

        {/* Time (Authentic iOS Lock screen style) */}
        <h1 className="text-5xl sm:text-6xl font-extralight tracking-tight text-white/95 leading-none">
          {currentTime || '21:14'}
        </h1>

        {/* Date */}
        <p className="text-sm sm:text-base font-normal text-white/80 mt-2">
          {currentDate || 'Saturday, November 28'}
        </p>
      </div>

      {/* Middle Section: "Enter Passcode" & 6 iOS Circles */}
      <div className="w-full flex flex-col items-center my-auto py-6">
        <p className="text-[17px] font-normal tracking-tight text-white/90 mb-5">
          Enter Passcode
        </p>

        {/* 6 Passcode Circles - authentic iOS style */}
        <div
          className={`flex items-center gap-4 sm:gap-5 transition-transform duration-200 ${
            isShaking ? 'animate-[shake_0.5s_ease-in-out]' : ''
          }`}
        >
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const isFilled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full transition-all duration-150 ${
                  isSuccess
                    ? 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)] scale-110'
                    : isFilled
                    ? 'bg-white shadow-[0_0_10px_rgba(255,255,255,0.7)]'
                    : 'border-[1.5px] border-white/60 bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {/* Dynamic Verification / Error Notice */}
        <div className="h-6 mt-4 flex items-center justify-center text-center">
          {isVerifying && (
            <span className="flex items-center gap-1.5 text-xs text-white/90 font-medium">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Verifying...
            </span>
          )}
          {errorMsg && !isVerifying && (
            <span className="flex items-center gap-1 text-xs text-rose-300 font-medium px-2.5 py-1 rounded-full bg-rose-950/60 border border-rose-500/30 backdrop-blur-md">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {errorMsg}
            </span>
          )}
        </div>
      </div>

      {/* Keypad Section: Perfectly circular iOS frosted glass buttons */}
      <div className="w-full max-w-[320px] sm:max-w-[340px] flex flex-col items-center gap-y-4 sm:gap-y-5 pb-4">
        {KEYPAD_ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className="w-full flex items-center justify-between px-1">
            {row.map((item, colIdx) => {
              if (item.isSpecial) {
                const isDelete = item.digit === 'DELETE';
                const isPaste = item.digit === 'PASTE';

                return (
                  <button
                    key={colIdx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDigitPress(item);
                    }}
                    className={`w-[75px] h-[75px] sm:w-[80px] sm:h-[80px] rounded-full flex flex-col items-center justify-center text-[15px] sm:text-[16px] font-normal tracking-wide transition-all duration-150 touch-manipulation cursor-pointer ${
                      isDelete
                        ? pin.length === 0
                          ? 'opacity-0 pointer-events-none'
                          : 'text-white/90 hover:text-white active:opacity-50'
                        : isPaste
                        ? 'text-white/80 hover:text-white active:opacity-50'
                        : 'text-white/80'
                    }`}
                  >
                    <span>{item.digit === 'PASTE' ? 'Paste' : 'Delete'}</span>
                  </button>
                );
              }

              return (
                <button
                  key={colIdx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDigitPress(item);
                  }}
                  className="w-[75px] h-[75px] sm:w-[80px] sm:h-[80px] rounded-full flex flex-col items-center justify-center bg-white/[0.18] hover:bg-white/[0.28] active:bg-white/[0.45] active:scale-95 text-white backdrop-blur-2xl border border-white/20 transition-all duration-150 touch-manipulation cursor-pointer shadow-[0_4px_16px_rgba(0,0,0,0.15)]"
                >
                  <span className="text-3xl sm:text-4xl font-light leading-none -mt-0.5">
                    {item.digit}
                  </span>
                  {item.letters ? (
                    <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] text-white/80 mt-0.5 uppercase leading-none">
                      {item.letters}
                    </span>
                  ) : item.digit === '0' ? (
                    <span className="text-[12px] font-light text-white/70 leading-none mt-0.5">+</span>
                  ) : (
                    <span className="h-[9px]" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Subtle Security Badge Footer */}
      <div className="w-full flex items-center justify-center gap-1.5 pt-2 text-[11px] text-white/40 font-normal">
        <ShieldCheck className="w-3.5 h-3.5 text-white/40" />
        <span>End-to-End HMAC Encrypted Terminal</span>
      </div>
    </div>
  );
};
