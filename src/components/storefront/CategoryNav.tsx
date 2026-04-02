import { useState, useEffect, useRef, type CSSProperties } from 'react';
import type { Category } from '../../types/catalog';

interface CategoryNavProps {
  categories: Category[];
}

export function CategoryNav({ categories }: CategoryNavProps): JSX.Element {
  const [activeId, setActiveId] = useState<string>('');
  const navRef = useRef<HTMLElement>(null);

  // Track which section is in view via IntersectionObserver
  useEffect(() => {
    if (categories.length === 0) return;

    const observers: IntersectionObserver[] = [];
    const sectionVisibility = new Map<string, number>();

    categories.forEach((cat) => {
      const el = document.getElementById(`category-${cat.id}`);
      if (!el) return;

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            sectionVisibility.set(cat.id, entry.intersectionRatio);
          }
          // Set active to the category with highest visibility
          let bestId = '';
          let bestRatio = -1;
          sectionVisibility.forEach((ratio, id) => {
            if (ratio > bestRatio) {
              bestRatio = ratio;
              bestId = id;
            }
          });
          if (bestId) setActiveId(bestId);
        },
        { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] }
      );
      observer.observe(el);
      observers.push(observer);
    });

    return () => {
      observers.forEach((o) => o.disconnect());
    };
  }, [categories]);

  function handleTabClick(cat: Category): void {
    const el = document.getElementById(`category-${cat.id}`);
    if (el) {
      // Account for sticky nav height (~56px)
      const top = el.getBoundingClientRect().top + window.scrollY - 64;
      window.scrollTo({ top, behavior: 'smooth' });
    }
    setActiveId(cat.id);
  }

  const navStyle: CSSProperties = {
    position: 'sticky',
    top: 0,
    zIndex: 'var(--z-raised)' as CSSProperties['zIndex'],
    backgroundColor: 'var(--color-bg-card)',
    borderBottom: '1px solid var(--color-border)',
    boxShadow: 'var(--shadow-sm)',
  };

  const scrollContainerStyle: CSSProperties = {
    display: 'flex',
    overflowX: 'auto',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    gap: 'var(--space-1)',
    padding: '0 var(--space-4)',
  };

  return (
    <nav ref={navRef} style={navStyle} aria-label="Categorías del menú">
      <div style={scrollContainerStyle}>
        {categories.map((cat) => {
          const isActive = activeId === cat.id;

          const tabStyle: CSSProperties = {
            flexShrink: 0,
            padding: 'var(--space-4) var(--space-4)',
            fontSize: 'var(--text-sm)',
            fontWeight: isActive
              ? ('var(--font-semibold)' as CSSProperties['fontWeight'])
              : ('var(--font-normal)' as CSSProperties['fontWeight']),
            fontFamily: 'var(--font-body)',
            color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
            background: 'none',
            border: 'none',
            borderBottom: isActive
              ? '2px solid var(--color-primary)'
              : '2px solid transparent',
            cursor: 'pointer',
            transition:
              'color var(--transition-base), border-color var(--transition-base), font-weight var(--transition-base)',
            whiteSpace: 'nowrap',
            lineHeight: 1,
          };

          return (
            <button
              key={cat.id}
              style={tabStyle}
              onClick={() => handleTabClick(cat)}
              aria-pressed={isActive}
              aria-label={`Ir a la categoría ${cat.name}`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
