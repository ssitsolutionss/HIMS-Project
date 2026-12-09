import React from 'react';
import { useToast } from '../context/ToastContext';

export default function ToastContainer() {
  const { toasts } = useToast();

  return (
    <div className="hims-toast-container" id="toastContainer">
      {toasts.map((t) => {
        const icon =
          t.type === 'success'
            ? 'check-circle'
            : t.type === 'error'
              ? 'exclamation-circle'
              : t.type === 'warning'
                ? 'exclamation-triangle'
                : 'info-circle';
        return (
          <div key={t.id} className={`hims-toast hims-toast-${t.type}`}>
            <i className={`fas fa-${icon}`} />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
