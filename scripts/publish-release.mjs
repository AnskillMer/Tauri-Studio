#!/usr/bin/env node
/**
 * Публикует GitHub Release для тега vX.Y.Z:
 *  - проверяет, что версия в package.json и tauri.conf.json совпадает с тегом;
 *  - берёт двуязычные заметки из docs/releases/<tag>.md;
 *  - переименовывает ассеты без пробелов, кладёт рядом их .sig;
 *  - формирует latest.json для tauri-plugin-updater (Linux + Windows);
 *  - создаёт или обновляет релиз через gh CLI и загружает ассеты.
 *
 * Требует переменную окружения GH_TOKEN (или GITHUB_TOKEN) с правом contents: write.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const repo = process.env.GITHUB_REPOSITORY || 'AnskillMer/Tauri-Studio';
const tag = process.argv[2];
if (!tag || !/^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(tag)) {
  console.error('Использование: node scripts/publish-release.mjs vX.Y.Z');
  process.exit(1);
}
const version = tag.replace(/^v/, '');

const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
if (config.version !== version || pkg.version !== version) {
  console.error(`Тег ${tag} не совпадает с версией приложения: tauri.conf.json=${config.version}, package.json=${pkg.version}.`);
  process.exit(1);
}

const notesPath = `docs/releases/${tag}.md`;
if (!existsSync(notesPath)) {
  console.error(`Нет файла заметок релиза ${notesPath}. Создайте его (разделы «## Русский» и «## English») и повторите.`);
  process.exit(1);
}
const notes = readFileSync(notesPath, 'utf8').replace(/\r\n?/g, '\n').trim();
if (!/^##\s+(Русский|Russian)\s*$/im.test(notes) || !/^##\s+(English)\s*$/im.test(notes)) {
  console.error(`В ${notesPath} должны быть разделы «## Русский» и «## English».`);
  process.exit(1);
}

const artifactsDir = process.env.ARTIFACTS_DIR || 'artifacts';
const outDir = process.env.RELEASE_ASSETS_DIR || 'release-assets';
if (!existsSync(artifactsDir)) {
  console.error(`Папка артефактов ${artifactsDir} не найдена.`);
  process.exit(1);
}

function walk(dir) {
  const result = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) result.push(...walk(full));
    else result.push(full);
  }
  return result;
}

const files = walk(artifactsDir);
function findOne(pattern, label) {
  const matches = files.filter((file) => pattern.test(basename(file)));
  if (matches.length === 0) {
    console.error(`В артефактах нет файла: ${label} (${pattern}). Найдено: ${files.map((f) => basename(f)).join(', ') || 'ничего'}.`);
    process.exit(1);
  }
  if (matches.length > 1) {
    // Несколько версий одного формата в артефактах недопустимы: latest.json должен ссылаться на один файл.
    console.error(`Найдено несколько файлов для «${label}»: ${matches.map((f) => basename(f)).join(', ')}.`);
    process.exit(1);
  }
  return matches[0];
}

function signatureFor(file) {
  const sigPath = `${file}.sig`;
  if (!existsSync(sigPath)) {
    console.error(`Нет подписи ${basename(sigPath)} для ${basename(file)}. Проверьте секреты TAURI_SIGNING_PRIVATE_KEY и TAURI_SIGNING_PRIVATE_KEY_PASSWORD.`);
    process.exit(1);
  }
  const signature = readFileSync(sigPath, 'utf8').trim();
  if (!signature) {
    console.error(`Пустая подпись ${basename(sigPath)}.`);
    process.exit(1);
  }
  return { path: sigPath, signature };
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function stage(file) {
  const name = basename(file).replace(/\s+/g, '-');
  copyFileSync(file, join(outDir, name));
  return name;
}
function stageSig(sigPath, assetName) {
  const name = `${assetName}.sig`;
  copyFileSync(sigPath, join(outDir, name));
  return name;
}

const formats = {
  appimage: { file: findOne(/\.AppImage$/i, 'Linux AppImage'), label: 'AppImage' },
  deb: { file: findOne(/\.deb$/i, 'Linux .deb'), label: 'deb' },
  rpm: { file: findOne(/\.rpm$/i, 'Linux .rpm'), label: 'rpm' },
  nsis: { file: findOne(/-setup\.exe$/i, 'Windows NSIS установщик'), label: 'NSIS' },
  msi: { file: findOne(/\.msi$/i, 'Windows .msi'), label: 'MSI' },
};

const downloadBase = `https://github.com/${repo}/releases/download/${tag}`;
const urlFor = (name) => `${downloadBase}/${encodeURIComponent(name)}`;
const platforms = {};
for (const [key, entry] of Object.entries(formats)) {
  const sig = signatureFor(entry.file);
  const assetName = stage(entry.file);
  stageSig(sig.path, assetName);
  const update = { signature: sig.signature, url: urlFor(assetName) };
  if (key === 'appimage') {
    platforms['linux-x86_64'] = update;
    platforms['linux-x86_64-appimage'] = update;
  } else if (key === 'deb') {
    platforms['linux-x86_64-deb'] = update;
  } else if (key === 'rpm') {
    platforms['linux-x86_64-rpm'] = update;
  } else if (key === 'nsis') {
    platforms['windows-x86_64'] = update;
    platforms['windows-x86_64-nsis'] = update;
  } else if (key === 'msi') {
    platforms['windows-x86_64-msi'] = update;
  }
}

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms,
};
writeFileSync(join(outDir, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const assets = readdirSync(outDir).sort().map((name) => join(outDir, name));
if (process.env.DRY_RUN === '1') {
  console.log(`DRY_RUN: ${join(outDir, 'latest.json')} готов для тега ${tag}.`);
  console.log(JSON.stringify({ version, platforms: Object.keys(platforms), assets: assets.map((file) => basename(file)) }, null, 2));
  process.exit(0);
}

const env = { ...process.env, GH_TOKEN: process.env.GH_TOKEN || process.env.GITHUB_TOKEN };
if (!env.GH_TOKEN) {
  console.error('Не задан GH_TOKEN (или GITHUB_TOKEN).');
  process.exit(1);
}
const gh = (args) => execFileSync('gh', args, { stdio: 'inherit', env });

let exists = false;
try {
  execFileSync('gh', ['release', 'view', tag, '--repo', repo], { stdio: 'ignore', env });
  exists = true;
} catch {
  exists = false;
}

const title = `Tauri Studio ${version}`;
if (exists) {
  gh(['release', 'edit', tag, '--repo', repo, '--title', title, '--notes-file', notesPath, '--latest']);
  gh(['release', 'upload', tag, ...assets, '--repo', repo, '--clobber']);
} else {
  gh(['release', 'create', tag, ...assets, '--repo', repo, '--title', title, '--notes-file', notesPath, '--latest', '--verify-tag']);
}
console.log(`Опубликован релиз ${title}: ${assets.length} файлов (включая latest.json).`);
