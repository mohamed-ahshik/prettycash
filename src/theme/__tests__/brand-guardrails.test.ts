import fs from 'fs';
import path from 'path';
import { fonts } from '../typography';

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

function matchingBrace(source: string, open: number): number {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function findStylesMissingFontFamily(source: string): string[] {
  const missing: string[] = [];
  let searchFrom = 0;

  while (true) {
    const createIndex = source.indexOf('StyleSheet.create(', searchFrom);
    if (createIndex === -1) break;
    const open = source.indexOf('{', createIndex);
    const close = matchingBrace(source, open);
    const body = source.slice(open + 1, close);
    let index = 0;

    while (index < body.length) {
      const entry = /^\s*([A-Za-z0-9_]+):\s*\{/.exec(body.slice(index));
      if (!entry) {
        index += 1;
        continue;
      }
      const entryOpen = index + entry[0].length - 1;
      const entryClose = matchingBrace(body, entryOpen);
      const block = body.slice(entryOpen, entryClose + 1);
      const hasFamily =
        block.includes('fontFamily:') || block.includes('...text.') || block.includes('...fonts');
      if (block.includes('fontSize:') && !hasFamily) missing.push(entry[1]);
      index = entryClose + 1;
    }

    searchFrom = close + 1;
  }

  return missing;
}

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

  it('uses Poppins weights only', () => {
    expect(fonts).toEqual({
      regular: 'Poppins_400Regular',
      medium: 'Poppins_500Medium',
      semibold: 'Poppins_600SemiBold',
      bold: 'Poppins_700Bold',
    });
  });

  it('has no DM Sans references', () => {
    const oldFamily = ['DM', 'Sans'].join('');
    const oldPackage = ['dm', 'sans'].join('-');
    const pattern = new RegExp(`${oldFamily}|${oldPackage}`, 'i');
    const files = [
      path.join(ROOT, 'App.tsx'),
      path.join(ROOT, 'package.json'),
      ...walk(path.join(ROOT, 'src')).filter((file) => !file.includes('__tests__')),
    ];
    const offenders = files.filter((file) => pattern.test(fs.readFileSync(file, 'utf8')));
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
  });

  it('detects a local text style without a family', () => {
    expect(findStylesMissingFontFamily('const s = StyleSheet.create({ a: { fontSize: 12 } });')).toEqual(['a']);
    expect(findStylesMissingFontFamily('const s = StyleSheet.create({ a: { fontSize: 12, fontFamily: fonts.body } });')).toEqual([]);
  });

  it('collects the UI files it claims to scan', () => {
    expect(collectUiFiles().length).toBeGreaterThan(10);
  });

  it('gives every local text style a font family', () => {
    const offenders = collectUiFiles().flatMap((file) => {
      const relative = path.relative(ROOT, file);
      return findStylesMissingFontFamily(fs.readFileSync(file, 'utf8')).map(
        (style) => `${relative}:${style}`,
      );
    });

    expect(offenders).toEqual([]);
  });

  it('starts all page headers at the same top padding', () => {
    const screens = ['HomeScreen', 'InsightsScreen', 'CategoriesScreen', 'ProfileScreen'];
    const misaligned = screens.filter((screen) => {
      const source = fs.readFileSync(path.join(ROOT, 'src/screens', `${screen}.tsx`), 'utf8');
      const content = source.match(/content:\s*\{([\s\S]*?)\n\s{2}\},/)?.[1] ?? '';
      return !/paddingTop:\s*24\b/.test(content);
    });

    expect(misaligned).toEqual([]);
  });

  it('keeps the tab fade transition', () => {
    const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    const screenOptions = app.match(/screenOptions=\{\{([\s\S]*?)\}\}/)?.[1] ?? '';
    expect(screenOptions).toContain("animation: 'fade'");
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
