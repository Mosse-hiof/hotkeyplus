import React, { useState, useEffect, useRef } from 'react';
import { getKeyName } from '../vk-names';

interface Props {
  value: number;
  onChange: (vkCode: number) => void;
  placeholder?: string;
}

export default function KeyCaptureButton({ value, onChange, placeholder }: Props) {
  const [capturing, setCapturing] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      if (cleanupRef.current) cleanupRef.current();
    };
  }, []);

  const startCapture = async () => {
    setCapturing(true);
    await window.hotkeyAPI.startKeyCapture();

    const unsub = window.hotkeyAPI.onKeyCaptured((vkCode) => {
      onChange(vkCode);
      stopCapture();
    });

    cleanupRef.current = () => {
      unsub();
      window.hotkeyAPI.stopKeyCapture();
    };
  };

  const stopCapture = async () => {
    setCapturing(false);
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
  };

  return (
    <button
      className={`key-capture-btn ${capturing ? 'capturing' : ''}`}
      onClick={capturing ? stopCapture : startCapture}
    >
      {capturing
        ? 'Press any key...'
        : value !== 0
          ? getKeyName(value)
          : (placeholder || 'Click to capture key')
      }
    </button>
  );
}
