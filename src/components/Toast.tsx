import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { AUTO_REFRESH_EVENT } from '../utils/autoRefresh';
import { sanitizeToastMessage } from '../utils/errorFormatter';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const cleanMessage = type === 'error' || type === 'info' ? sanitizeToastMessage(message) : message;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message: cleanMessage, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  useEffect(() => {
    const handleAutoRefresh = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      const msg =
        customEvent.detail?.message ||
        'Pembaruan aplikasi tersedia. Menyegarkan halaman otomatis...';
      showToast(msg, 'info');
    };
    window.addEventListener(AUTO_REFRESH_EVENT, handleAutoRefresh);
    return () => window.removeEventListener(AUTO_REFRESH_EVENT, handleAutoRefresh);
  }, [showToast]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="no-print fixed bottom-5 right-5 z-[60] flex max-w-sm flex-col gap-2.5">
        {toasts.map((toast) => {
          const styleMap = {
            success: {
              wrap: 'border-emerald-200 bg-white text-slate-800',
              iconWrap: 'bg-emerald-50 text-emerald-600',
              Icon: CheckCircle2,
            },
            error: {
              wrap: 'border-rose-200 bg-white text-slate-800',
              iconWrap: 'bg-rose-50 text-rose-600',
              Icon: AlertCircle,
            },
            info: {
              wrap: 'border-navy-200 bg-white text-slate-800',
              iconWrap: 'bg-navy-50 text-navy-700',
              Icon: Info,
            },
          }[toast.type];
          const IconComponent = styleMap.Icon;
          return (
            <div
              key={toast.id}
              className={`toast-enter flex items-center gap-3 rounded-xl border px-4 py-3 shadow-lg ${styleMap.wrap}`}
            >
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styleMap.iconWrap}`}>
                <IconComponent className="h-4 w-4" />
              </div>
              <p className="text-sm font-medium leading-snug">{toast.message}</p>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
