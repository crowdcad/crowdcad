'use client';

import React, { useEffect, useState } from 'react';
import { Tooltip } from '@heroui/react';

const HELD = 'data-ccad-title';

/**
 * Shows every `title` attribute as a HeroUI tooltip instead of the browser's own, app-wide. While the mouse is on
 * an element its title moves to `data-ccad-title` (so the browser's tooltip never shows) and comes back when it
 * leaves. Mouse only: touch screens never showed titles. Mounted once in the root layouts.
 */
export default function TitleTooltips() {
  const [tip, setTip] = useState<{ text: string; rect: DOMRect } | null>(null);

  useEffect(() => {
    let el: Element | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restore = () => {
      clearTimeout(timer);
      if (el) {
        const text = el.getAttribute(HELD);
        if (text !== null) el.setAttribute('title', text);
        el.removeAttribute(HELD);
        el = null;
      }
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !(e.target instanceof Element)) return;
      if (el && el.contains(e.target)) return;
      const target = e.target.closest('[title]');
      restore();
      const text = target?.getAttribute('title');
      if (!target || !text) return;
      target.setAttribute(HELD, text);
      target.removeAttribute('title');
      el = target;
      timer = setTimeout(() => {
        if (el === target && target.isConnected) setTip({ text, rect: target.getBoundingClientRect() });
      }, 350);
    };
    const out = (e: PointerEvent) => {
      if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) restore();
    };
    // An element removed while hovered (its button closed a panel) never sends pointerout.
    const move = () => {
      if (el && !el.isConnected) restore();
    };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', out, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerdown', restore, true);
    window.addEventListener('scroll', restore, true);
    window.addEventListener('blur', restore);
    return () => {
      restore();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('pointerout', out, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerdown', restore, true);
      window.removeEventListener('scroll', restore, true);
      window.removeEventListener('blur', restore);
    };
  }, []);

  if (!tip) return null;
  const { rect } = tip;
  return (
    <Tooltip isOpen content={<span className="block max-w-72 normal-case tracking-normal">{tip.text}</span>} placement="top" closeDelay={0}>
      <span aria-hidden className="pointer-events-none fixed" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} />
    </Tooltip>
  );
}
