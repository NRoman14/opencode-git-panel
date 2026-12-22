import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export interface Commit { hash: string; short: string; parents: string[]; refs: string; subject: string; graph: string[] }
export interface ChangedFile { status: string; path: string; previousPath?: string; additions: number; deletions: number; binary: boolean }
export interface CommitDetail { hash: string; parents: string[]; author: string; date: string; message: string; files: ChangedFile[] }
export interface History { branch: string; commits: Commit[]; more: boolean }
const hashPattern = /^[a-f0-9]{40,64}$/;
function hash(value: string) { if (!hashPattern.test(value)) throw new Error('Identificador de commit no válido'); return value; }
export function clean(value: string) { return value.replace(/\r\n/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '�'); }
async function git(directory: string, args: string[], maxBuffer = 8 * 1024 * 1024) {
  try {
    const result = await exec('git', ['--no-pager', '-c', 'color.ui=false', '-c', 'core.quotepath=false', ...args], {
      cwd: directory, windowsHide: true, encoding: 'utf8', maxBuffer, timeout: 15000,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat' },
    });
    return result.stdout;
  } catch (error: any) {
    if (error.code === 'ENOENT') throw new Error('Git no está disponible en esta instalación.');
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('La diferencia supera el límite de 8 MiB. Abre el archivo en un editor externo.');
    throw new Error(clean(String(error.stderr || error.message)).trim());
  }
}
export function parseHistory(output: string): Commit[] {
  const result: Commit[] = [];
  for (const line of output.split('\n')) {
    const start = line.indexOf('\x1e');
    if (start < 0) { if (line.trim() && result.length) result.at(-1)!.graph.push(clean(line)); continue; }
    const [id, short, parents, refs, subject] = line.slice(start + 1).split('\x1f');
    if (!id || !hashPattern.test(id)) continue;
    result.push({ hash: id, short, parents: parents ? parents.split(' ') : [], refs: clean(refs), subject: clean(subject ?? ''), graph: [clean(line.slice(0, start))] });
  }
  return result;
}
export async function history(directory: string, limit = 100): Promise<History> {
  await git(directory, ['rev-parse', '--show-toplevel']);
  const branch = clean((await git(directory, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => 'HEAD separado')).trim());
  const exists = await git(directory, ['rev-parse', '--verify', 'HEAD']).then(() => true, () => false);
  if (!exists) return { branch, commits: [], more: false };
  const count = Math.min(2000, Math.max(1, limit));
  const output = await git(directory, ['log', '--no-show-signature', '--all', 'HEAD', '--topo-order', '--graph', `--max-count=${count + 1}`, '--format=%x1e%H%x1f%h%x1f%P%x1f%D%x1f%s']);
  const commits = parseHistory(output);
  return { branch, commits: commits.slice(0, count), more: commits.length > count };
}
/** NUL-delimited paths preserve whitespace, tabs, newlines and renames. */
export function parseFiles(names: string, stats: string): ChangedFile[] {
  const counts = new Map<string, { additions: number; deletions: number; binary: boolean }>();
  const numbers = stats.split('\0');
  for (let i = 0; i < numbers.length; i++) {
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(numbers[i]); if (!match) continue;
    let path = match[3]; if (!path) { i++; path = numbers[++i]; }
    counts.set(path, { additions: Number(match[1]) || 0, deletions: Number(match[2]) || 0, binary: match[1] === '-' });
  }
  const parts = names.split('\0'), files: ChangedFile[] = [];
  for (let i = 0; i < parts.length; i++) {
    const status = parts[i]; if (!status) continue;
    const first = parts[++i]; if (first === undefined) break;
    const renamed = /^[RC]/.test(status), path = renamed ? parts[++i] : first;
    if (path === undefined) break;
    files.push({ status, path, ...(renamed ? { previousPath: first } : {}), ...(counts.get(path) ?? { additions: 0, deletions: 0, binary: false }) });
  }
  return files;
}
export async function detail(directory: string, id: string): Promise<CommitDetail> {
  hash(id);
  const meta = await git(directory, ['show', '--no-show-signature', '-s', '--format=%H%x00%P%x00%an%x00%aI%x00%B', id, '--']);
  const [resolved, parents, author, date, ...message] = meta.split('\0');
  const parent = parents.split(' ').filter(Boolean);
  const base = parent.length ? [parent[0], id] : ['--root', id];
  const args = ['diff-tree', '--no-commit-id', '--no-relative', '--no-ext-diff', '--no-textconv', '-r', '-M', ...base];
  const [names, stats] = await Promise.all([git(directory, [...args, '--name-status', '-z', '--']), git(directory, [...args, '--numstat', '-z', '--'])]);
  return { hash: resolved, parents: parent, author: clean(author), date: clean(date), message: clean(message.join('\0').trim()), files: parseFiles(names, stats) };
}
export async function difference(directory: string, commit: CommitDetail, file: ChangedFile) {
  hash(commit.hash); commit.parents.forEach(hash);
  const base = commit.parents.length ? [commit.parents[0], commit.hash] : ['--root', commit.hash];
  const paths = [...(file.previousPath ? [file.previousPath] : []), file.path].map(path => ':(top,literal)' + path);
  const output = await git(directory, ['diff-tree', '--no-commit-id', '--no-relative', '-r', '-p', '-M', '--no-ext-diff', '--no-textconv', ...base, '--', ...paths]);
  return clean(output || (file.binary ? 'Archivo binario: no hay diferencia de texto.' : 'Sin diferencias de texto para este archivo.'));
}
export function diffRows(text: string) {
  let oldLine = 0, newLine = 0;
  return text.split('\n').map(text => {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (header) { oldLine = Number(header[1]); newLine = Number(header[2]); return { text, kind: 'hunk', old: '', next: '' }; }
    if (/^(diff |index |--- |\+\+\+ |Binary |new file|deleted file|similarity |rename |old mode|new mode)/.test(text) || !oldLine && !newLine || text.startsWith('\\')) return { text, kind: 'meta', old: '', next: '' };
    if (text.startsWith('+')) return { text, kind: 'add', old: '', next: String(newLine++) };
    if (text.startsWith('-')) return { text, kind: 'remove', old: String(oldLine++), next: '' };
    if (text.startsWith(' ')) return { text, kind: 'context', old: String(oldLine++), next: String(newLine++) };
    return { text, kind: 'meta', old: '', next: '' };
  });
}
