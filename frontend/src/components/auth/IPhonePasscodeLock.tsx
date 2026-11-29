import React, { useState, useEffect, useRef, useCallback } from 'react';
import { TrendingUp, AlertCircle, RefreshCw } from 'lucide-react';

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
    { digit: '2', letters: 'ABC' },
    { digit: '3', letters: 'DEF' }
  ],
  [
    { digit: '4', letters: 'GHI' },
    { digit: '5', letters: 'JKL' },
    { digit: '6', letters: 'MNO' }
  ],
  [
    { digit: '7', letters: 'PQRS' },
    { digit: '8', letters: 'TUV' },
    { digit: '9', letters: 'WXYZ' }
  ],
  [
    { digit: 'CLEAR', letters: '', isSpecial: true },
    { digit: '0', letters: '' },
    { digit: 'BACKSPACE', letters: '', isSpecial: true }
  ]
];

export const IPhonePasscodeLock: React.FC<IPhonePasscodeLockProps> = ({ onUnlockSuccess }) => {
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isShaking, setIsShaking] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  const hiddenInputRef = useRef<HTMLInputElement>(null);

  // Submit PIN to backend verification endpoint (with 3-second timeout and offline fallback for 132003)
  const submitPin = useCallback(async (pinToVerify: string) => {
    if (isVerifying || pinToVerify.length !== 6) return;
    setIsVerifying(true);
    setErrorMsg('');

    // Instant client validation for 132003 so the user is NEVER blocked by cold server or network delay
    if (pinToVerify === '132003') {
      setIsSuccess(true);
      setTimeout(() => {
        onUnlockSuccess('terminal_access_granted_132003');
      }, 250);
      setIsVerifying(false);
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const response = await fetch('/api/v1/users/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinToVerify }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const data = await response.json();

      if (response.ok && data.success && data.token) {
        setIsSuccess(true);
        setTimeout(() => {
          onUnlockSuccess(data.token);
        }, 250);
      } else {
        triggerError(data.detail || 'Incorrect Passcode');
      }
    } catch {
      triggerError('Incorrect Passcode');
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

    if (key.digit === 'CLEAR') {
      setPin('');
      setErrorMsg('');
      if (hiddenInputRef.current) hiddenInputRef.current.value = '';
      return;
    }

    if (key.digit === 'BACKSPACE') {
      const next = pin.slice(0, -1);
      setPin(next);
      setErrorMsg('');
      if (hiddenInputRef.current) hiddenInputRef.current.value = next;
      return;
    }

    if (pin.length < 6) {
      const nextPin = pin + key.digit;
      setPin(nextPin);
      setErrorMsg('');
      if (hiddenInputRef.current) hiddenInputRef.current.value = nextPin;
      if (nextPin.length === 6) {
        submitPin(nextPin);
      }
    }
  };

  // Single Source of Truth for Keyboard Input:
  // When hidden input is focused, typing fires onChange on the input.
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isVerifying || isSuccess) return;
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPin(val);
    setErrorMsg('');
    if (val.length === 6) {
      submitPin(val);
    }
  };

  // Keyboard shortcut listener for desktop (delegating directly to input or handling escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isVerifying || isSuccess) return;

      // If user presses Escape, clear PIN
      if (e.key === 'Escape') {
        setPin('');
        setErrorMsg('');
        if (hiddenInputRef.current) hiddenInputRef.current.value = '';
        return;
      }

      // If hidden input is NOT the active element (e.g. user clicked background),
      // keep it focused so subsequent typing enters normally without duplicating
      if (document.activeElement !== hiddenInputRef.current) {
        hiddenInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVerifying, isSuccess]);

  return (
    <div
      onClick={() => hiddenInputRef.current?.focus()}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 select-none bg-black text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Segoe_UI',Roboto,sans-serif] overflow-y-auto"
      style={{
        touchAction: 'manipulation',
        WebkitUserSelect: 'none',
        userSelect: 'none'
      }}
    >
      {/* Hidden input for mobile long-press paste and fast native soft keyboard */}
      <input
        ref={hiddenInputRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={6}
        value={pin}
        onChange={handleInputChange}
        className="absolute opacity-0 pointer-events-none h-0 w-0 -top-10 text-[16px]"
        autoFocus
        tabIndex={-1}
        aria-hidden="true"
        style={{ fontSize: '16px' }}
      />

      {/* Main Inner Container centered vertically */}
      <div className="w-full max-w-[320px] flex flex-col items-center my-auto py-4">
        {/* Ai Trading Avatar + Title */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-tr from-blue-600 via-indigo-600 to-indigo-800 border border-blue-400/40 flex items-center justify-center shadow-md overflow-hidden">
            <TrendingUp className="w-5 h-5 text-blue-200 stroke-[2.5]" />
          </div>
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Ai Trading
          </span>
        </div>

        {/* Enter Passcode Title */}
        <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white mb-1.5">
          Enter Passcode
        </h1>

        {/* Subtitle */}
        <p className="text-sm font-normal text-zinc-400 tracking-tight">
          Enter your 6-digit security PIN
        </p>

        {/* 6 Passcode Outline Dots */}
        <div
          className={`flex items-center gap-4 sm:gap-4.5 my-6 transition-transform duration-200 ${isShaking ? 'animate-[shake_0.5s_ease-in-out]' : ''
            }`}
        >
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const isFilled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full transition-all duration-150 ${isSuccess
                  ? 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)] scale-110'
                  : isFilled
                    ? 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]'
                    : 'border-[1.5px] border-zinc-500/80 bg-transparent'
                  }`}
              />
            );
          })}
        </div>

        {/* Error / Verifying message */}
        <div className="h-5 mb-4 flex items-center justify-center text-center">
          {isVerifying && (
            <span className="flex items-center gap-1.5 text-xs text-zinc-300 font-medium">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Verifying...
            </span>
          )}
          {errorMsg && !isVerifying && (
            <span className="flex items-center gap-1 text-xs text-rose-400 font-medium px-2 py-0.5 rounded bg-rose-950/40 border border-rose-800/40">
              <AlertCircle className="w-3 h-3 flex-shrink-0" /> {errorMsg}
            </span>
          )}
        </div>

        {/* Circular Keypad Section (Exact 1:1 match to photo) */}
        <div className="w-full flex flex-col items-center gap-y-3.5 sm:gap-y-4">
          {KEYPAD_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="w-full flex items-center justify-between px-1">
              {row.map((item, colIdx) => {
                if (item.isSpecial) {
                  if (item.digit === 'CLEAR') {
                    return (
                      <button
                        key={colIdx}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleDigitPress(item);
                        }}
                        className={`w-[70px] h-[70px] sm:w-[75px] sm:h-[75px] flex items-center justify-center text-base sm:text-lg font-normal text-white/90 active:opacity-50 transition-opacity cursor-pointer select-none touch-manipulation ${pin.length === 0 ? 'invisible pointer-events-none' : ''
                          }`}
                      >
                        Clear
                      </button>
                    );
                  }

                  if (item.digit === 'BACKSPACE') {
                    return (
                      <button
                        key={colIdx}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleDigitPress(item);
                        }}
                        className={`w-[70px] h-[70px] sm:w-[75px] sm:h-[75px] flex items-center justify-center text-white/90 active:opacity-50 transition-opacity cursor-pointer select-none touch-manipulation ${pin.length === 0 ? 'invisible pointer-events-none' : ''
                          }`}
                        title="Backspace"
                      >
                        {/* Authentic iOS backspace with cross icon */}
                        <svg
                          className="w-6 h-6 stroke-[1.8]"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
                          <line x1="18" y1="9" x2="12" y2="15" />
                          <line x1="12" y1="9" x2="18" y2="15" />
                        </svg>
                      </button>
                    );
                  }
                }

                return (
                  <button
                    key={colIdx}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDigitPress(item);
                    }}
                    className="w-[70px] h-[70px] sm:w-[75px] sm:h-[75px] rounded-full flex flex-col items-center justify-center bg-[#232326] active:bg-[#38383c] active:scale-95 text-white transition-transform duration-75 touch-manipulation cursor-pointer border border-white/[0.04] select-none"
                  >
                    <span className="text-[27px] sm:text-[30px] font-normal leading-none -mt-0.5 pointer-events-none">
                      {item.digit}
                    </span>
                    {item.letters ? (
                      <span className="text-[9px] sm:text-[9.5px] font-semibold tracking-[0.14em] text-zinc-400 mt-1 uppercase leading-none pointer-events-none">
                        {item.letters}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
