'use client';

import React, { createContext, useContext, useState } from 'react';
import type { ActiveIndicators } from '@/lib/indicators';

// ─── Context value ────────────────────────────────────────────────────────────

interface IndicatorContextValue {
  /** All added indicators (visible + hidden) */
  indicators:       ActiveIndicators;
  setIndicators:    (v: ActiveIndicators) => void;
  /** id → false means hidden; absent or true means visible */
  visibility:       Record<string, boolean>;
  toggleVisibility: (id: string) => void;
  /** Whether the "Add indicator" modal is open */
  modalOpen:        boolean;
  setModalOpen:     (v: boolean) => void;
}

const IndicatorContext = createContext<IndicatorContextValue | null>(null);

// ─── Provider ─────────────────────────────────────────────────────────────────

export function IndicatorProvider({ children }: { children: React.ReactNode }) {
  const [indicators, setIndicators] = useState<ActiveIndicators>([]);
  const [visibility, setVisibility] = useState<Record<string, boolean>>({});
  const [modalOpen,  setModalOpen]  = useState(false);

  function toggleVisibility(id: string) {
    setVisibility((prev) => ({ ...prev, [id]: prev[id] === false }));
  }

  return (
    <IndicatorContext.Provider
      value={{ indicators, setIndicators, visibility, toggleVisibility, modalOpen, setModalOpen }}
    >
      {children}
    </IndicatorContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useIndicators(): IndicatorContextValue {
  const ctx = useContext(IndicatorContext);
  if (!ctx) throw new Error('useIndicators must be used within <IndicatorProvider>');
  return ctx;
}
