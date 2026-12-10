import fs from 'fs';
import path from 'path';

const source = fs.readFileSync(path.join(__dirname, '..', 'TabBar.tsx'), 'utf8');

function styleBlock(name: string): string {
  return source.match(new RegExp(`${name}:\\s*\\{([\\s\\S]*?)\\n\\s{2}\\},`))?.[1] ?? '';
}

it('gives Poppins room for the longest tab label', () => {
  expect(styleBlock('item')).toMatch(/width:\s*50\b/);
  expect(styleBlock('itemCompact')).toMatch(/width:\s*46\b/);
  expect(styleBlock('label')).toMatch(/fontSize:\s*8\.5\b/);
  expect(styleBlock('labelCompact')).toMatch(/fontSize:\s*8\b/);
  expect(styleBlock('label')).toMatch(/fontFamily:\s*fonts\.medium/);
  expect(styleBlock('labelActive')).toMatch(/fontFamily:\s*fonts\.bold/);
  expect(source).not.toMatch(/fontFamily:\s*isFocused/);
  expect(source).toContain('adjustsFontSizeToFit');
});
