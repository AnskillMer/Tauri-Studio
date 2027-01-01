import { describe, expect, it } from 'vitest';
import { lucideIconFor, lucideIconNames, resolveLucideIconName } from '../../runtime/generatedRuntime';

describe('иконки Lucide в runtime', () => {
  it('находит иконку по каноническому имени и в разных форматах', () => {
    expect(resolveLucideIconName('Sparkles')).toBe('Sparkles');
    expect(resolveLucideIconName('sparkles')).toBe('Sparkles');
    expect(resolveLucideIconName('arrow-right')).toBe('ArrowRight');
    expect(resolveLucideIconName('Arrow Right')).toBe('ArrowRight');
    expect(resolveLucideIconName('arrow_right')).toBe('ArrowRight');
  });

  it('поддерживает старые алиасы и отклоняет неизвестные имена', () => {
    expect(resolveLucideIconName('Home')).toBe('Home');
    expect(resolveLucideIconName('AlertTriangle')).toBe('AlertTriangle');
    expect(resolveLucideIconName('alert-triangle')).toBe('AlertTriangle');
    expect(lucideIconFor('Home')).toBeTruthy();
    expect(lucideIconFor('alert-triangle')).toBeTruthy();
    expect(resolveLucideIconName('not-a-real-icon-xyz')).toBeUndefined();
    expect(lucideIconFor('')).toBeUndefined();
    expect(lucideIconFor('toString')).toBeUndefined();
  });

  it('содержит полный набор иконок', () => {
    expect(lucideIconNames().length).toBeGreaterThan(1400);
    expect(lucideIconNames()).toContain('Rocket');
    expect(lucideIconNames()).toContain('Sparkles');
  });
});
