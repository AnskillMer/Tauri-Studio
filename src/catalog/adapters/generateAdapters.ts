/**
 * Генерация код-адаптеров для внешних визуальных компонентов.
 *
 * Компоненты с `adapterRenderer` (например Recharts) не рисуются встроенным
 * рендерером Studio: для них при сборке создаётся настоящий модуль
 * `src/adapters.tsx`, импортирующий библиотеку из npm и преобразующий
 * стандартные поля компонента Studio в props библиотеки. Код генерируется
 * только для компонентов, реально добавленных на экраны проекта.
 */
import type { Project } from '../../studio/model';
import type { ExtensionComponent } from '../../studio/model';

export interface UsedExternalAdapter {
  exportName: string;
  renderer: string;
  packageName?: string;
  kind: string;
}

/** Компоненты расширений, которые используются на экранах и требуют внешнего рендера. */
export function collectUsedExternalAdapters(project: Project): UsedExternalAdapter[] {
  const usedKinds = new Set<string>();
  for (const screen of project.screens) {
    for (const node of screen.nodes) usedKinds.add(node.kind);
  }
  const components = new Map<string, ExtensionComponent>();
  for (const extension of project.extensions ?? []) {
    for (const component of extension.components ?? []) {
      if (component.adapterRenderer && component.adapterExport) components.set(component.kind, component);
    }
  }
  const result: UsedExternalAdapter[] = [];
  const seen = new Set<string>();
  for (const kind of usedKinds) {
    const component = components.get(kind);
    if (!component || !component.adapterExport || !component.adapterRenderer) continue;
    const key = `${component.adapterRenderer}:${component.adapterExport}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      exportName: component.adapterExport,
      renderer: component.adapterRenderer,
      packageName: component.adapterPackage,
      kind,
    });
  }
  return result;
}

const RECHARTS_EXPORTS = new Set(['RechartsAreaChart', 'RechartsBarChart', 'RechartsLineChart', 'RechartsPieChart']);

function rechartsImport(used: Set<string>): string {
  const names = new Set<string>(['ResponsiveContainer', 'Tooltip']);
  const cartesian = ['RechartsAreaChart', 'RechartsBarChart', 'RechartsLineChart'].some((name) => used.has(name));
  if (used.has('RechartsAreaChart')) { names.add('AreaChart'); names.add('Area'); }
  if (used.has('RechartsBarChart')) { names.add('BarChart'); names.add('Bar'); }
  if (used.has('RechartsLineChart')) { names.add('LineChart'); names.add('Line'); }
  if (used.has('RechartsPieChart')) { names.add('PieChart'); names.add('Pie'); names.add('Cell'); }
  if (cartesian) { names.add('XAxis'); names.add('YAxis'); names.add('CartesianGrid'); }
  return `import { ${[...names].sort().join(', ')} } from 'recharts';`;
}

function rechartsWrapper(exportName: string): string {
  const color = `  const color = chartColor(props);\n`;
  switch (exportName) {
    case 'RechartsAreaChart':
      return `export function RechartsAreaChart(props: AdapterProps) {
  const data = chartData(props);
${color}  if (!data.length) return emptyChart();
  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2b3350" />
          <XAxis dataKey="name" tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <YAxis tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Area type="monotone" dataKey="value" stroke={color} fill={color} fillOpacity={0.24} strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}`;
    case 'RechartsBarChart':
      return `export function RechartsBarChart(props: AdapterProps) {
  const data = chartData(props);
${color}  if (!data.length) return emptyChart();
  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2b3350" />
          <XAxis dataKey="name" tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <YAxis tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="value" fill={color} radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}`;
    case 'RechartsLineChart':
      return `export function RechartsLineChart(props: AdapterProps) {
  const data = chartData(props);
${color}  if (!data.length) return emptyChart();
  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2b3350" />
          <XAxis dataKey="name" tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <YAxis tick={{ fill: '#8f98b8', fontSize: 11 }} stroke="#2b3350" />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={{ r: 3, fill: color }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}`;
    case 'RechartsPieChart':
      return `export function RechartsPieChart(props: AdapterProps) {
  const data = chartData(props);
${color}  if (!data.length) return emptyChart();
  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="82%" paddingAngle={2}>
            {data.map((entry, index) => (
              <Cell key={\`cell-\${entry.name}-\${index}\`} fill={index === 0 ? color : PIE_COLORS[index % PIE_COLORS.length]} stroke="#0f1320" />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}`;
    default:
      return '';
  }
}

function unknownWrapper(exportName: string): string {
  return `export function ${exportName}(_props: AdapterProps) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', padding: 12, textAlign: 'center', color: '#8f98b8', fontSize: 12 }}>
      Внешний компонент ${exportName} не поддерживается генератором адаптеров Studio. Установите адаптер, совместимый с Tauri Studio 0.2.0.
    </div>
  );
}`;
}

/** Исходник `src/adapters.tsx` или null, если внешние адаптеры не используются. */
export function generateAdaptersSource(project: Project): string | null {
  const used = collectUsedExternalAdapters(project);
  if (!used.length) return null;
  const names = used.map((entry) => entry.exportName);
  const rechartsNames = used.filter((entry) => entry.renderer === 'recharts' && RECHARTS_EXPORTS.has(entry.exportName)).map((entry) => entry.exportName);
  const unknownNames = names.filter((name) => !rechartsNames.includes(name));
  const rechartsSet = new Set(rechartsNames);
  const lines: string[] = [];
  lines.push('// Сгенерировано Tauri Studio 0.2.0 — обёртки внешних компонентов адаптеров.');
  lines.push('// Этот файл создаётся только для компонентов, добавленных на экраны проекта.');
  lines.push("import React from 'react';");
  if (rechartsSet.size) lines.push(rechartsImport(rechartsSet));
  lines.push('');
  lines.push('type AdapterProps = Record<string, any>;');
  lines.push('');
  if (rechartsSet.size) {
    lines.push('const PIE_COLORS = [\'#7c6cff\', \'#22d3ee\', \'#45d3a2\', \'#fbbf24\', \'#fb7185\', \'#a78bfa\'];');
    lines.push("const TOOLTIP_STYLE = { background: '#141a2b', border: '1px solid #2b3350', borderRadius: 8, color: '#eef1ff' };");
    lines.push('');
    lines.push('function chartColor(props: AdapterProps): string {');
    lines.push("  const color = props.typography?.color;");
    lines.push("  return typeof color === 'string' && color ? color : '#7c6cff';");
    lines.push('}');
    lines.push('');
    lines.push('function chartData(props: AdapterProps): { name: string; value: number }[] {');
    lines.push('  const labels: any[] = Array.isArray(props.items) ? props.items : [];');
    lines.push('  const values: any[] = Array.isArray(props.values) ? props.values : [];');
    lines.push('  const length = Math.max(labels.length, values.length);');
    lines.push('  const data: { name: string; value: number }[] = [];');
    lines.push('  for (let index = 0; index < length; index += 1) {');
    lines.push('    const raw = Number(values[index]);');
    lines.push('    data.push({ name: String(labels[index] ?? index + 1), value: Number.isFinite(raw) ? raw : 0 });');
    lines.push('  }');
    lines.push('  return data;');
    lines.push('}');
    lines.push('');
    lines.push('function emptyChart(): React.ReactElement {');
    lines.push("  return <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#8f98b8', fontSize: 12 }}>Нет данных для графика</div>;");
    lines.push('}');
    lines.push('');
    for (const name of rechartsNames) {
      lines.push(rechartsWrapper(name));
      lines.push('');
    }
  }
  for (const name of unknownNames) {
    lines.push(unknownWrapper(name));
    lines.push('');
  }
  lines.push('export const adapters: Record<string, React.ComponentType<AdapterProps>> = {');
  for (const name of names) lines.push(`  ${name},`);
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}
