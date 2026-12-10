import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../../..');

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(entryPath);
    return /\.(ts|tsx)$/.test(entry.name) ? [entryPath] : [];
  });
}

function collectUiFiles(): string[] {
  const candidates = [
    path.join(ROOT, 'App.tsx'),
    ...walk(path.join(ROOT, 'src/screens')),
    ...walk(path.join(ROOT, 'src/components')),
  ];

  return candidates.filter(
    (file) =>
      !file.includes('__tests__') &&
      !file.endsWith(path.join('src', 'components', 'SocialLogo.tsx')),
  );
}

type Violation = { line: number; value: string };

function findViolations(source: string): Violation[] {
  const violations: Violation[] = [];
  const withoutUrlRefs = source.replace(/url\(#[^)]*\)/g, 'url()');

  withoutUrlRefs.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      const value = match[0];
      if (!['#000', '#000000'].includes(value.toLowerCase())) {
        violations.push({ line: index + 1, value });
      }
    }

    for (const match of line.matchAll(/rgba?\(([^)]*)\)/g)) {
      const args = match[1].replace(/\s+/g, '');
      if (!args.startsWith('255,255,255') && !args.startsWith('0,0,0')) {
        violations.push({ line: index + 1, value: match[0] });
      }
    }

    if (/fontFamily:\s*['"`]/.test(line)) {
      violations.push({ line: index + 1, value: line.trim() });
    }

    if (/fontWeight:\s*['"]?(800|900)\b/.test(line)) {
      violations.push({ line: index + 1, value: line.trim() });
    }
  });

  return violations;
}

describe('brand guardrails', () => {
  it('finds raw colours, font names and unsupported weights', () => {
    expect(findViolations("const style = { color: '#123456' };")).toHaveLength(1);
    expect(findViolations("const style = { fontFamily: 'Poppins_700Bold' };")).toHaveLength(1);
    expect(findViolations("const style = { fontWeight: '800' };")).toHaveLength(1);
  });

  it('allows functional alpha values and SVG url references', () => {
    expect(findViolations("const style = { backgroundColor: 'rgba(0,0,0,0.1)' };")).toHaveLength(0);
    expect(findViolations("const style = { backgroundColor: 'rgba(255, 255, 255, 0.2)' };")).toHaveLength(0);
    expect(findViolations('<Rect fill="url(#fade)" />')).toHaveLength(0);
  });

  it('has no raw brand values in UI code', () => {
    const violations = collectUiFiles().flatMap((file) => {
      const relative = path.relative(ROOT, file);
      return findViolations(fs.readFileSync(file, 'utf8')).map(
        (violation) => `${relative}:${violation.line} — ${violation.value}`,
      );
    });

    expect(violations).toEqual([]);
  });
});
