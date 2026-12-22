import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { history, detail, difference, diffRows, clean } from '../git.ts';

test('historial real: vacío, inicial, renombrados, binarios, merge y lectura sin modificar el árbol', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opencode-git-test-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, windowsHide: true, encoding: 'utf8' }).trim();
  try {
    git('init', '-b', 'main');
    assert.deepEqual((await history(dir)).commits, []);
    await writeFile(join(dir, 'espacio ñ.txt'), 'uno\ndos\n');
    git('add', '.'); git('commit', '-m', 'Inicial');
    const initial = git('rev-parse', 'HEAD');
    const first = await detail(dir, initial);
    assert.equal(first.parents.length, 0); assert.equal(first.files[0].path, 'espacio ñ.txt');
    assert.equal(first.files[0].additions, 2);
    assert.match(await difference(dir, first, first.files[0]), /\+uno/);
    await rename(join(dir, 'espacio ñ.txt'), join(dir, 'nuevo nombre.txt'));
    await writeFile(join(dir, 'imagen.bin'), Buffer.from([0, 1, 2, 0]));
    git('add', '.'); git('commit', '-m', 'Renombrar y binario');
    const renamed = await detail(dir, git('rev-parse', 'HEAD'));
    const file = renamed.files.find(file => file.status.startsWith('R'))!;
    assert.equal(file.previousPath, 'espacio ñ.txt'); assert.equal(file.path, 'nuevo nombre.txt');
    assert.match(await difference(dir, renamed, file), /rename to nuevo nombre.txt/);
    const binary = renamed.files.find(file => file.binary)!;
    assert.equal(binary.path, 'imagen.bin'); assert.match(await difference(dir, renamed, binary), /Binary files/);
    git('checkout', '-b', 'ui');
    await writeFile(join(dir, 'rama.txt'), 'rama\n'); git('add', '.'); git('commit', '-m', 'Rama UI');
    git('checkout', 'main');
    await writeFile(join(dir, 'main.txt'), 'main\n'); git('add', '.'); git('commit', '-m', 'Rama principal');
    git('merge', '--no-ff', 'ui', '-m', 'Integrar interfaz');
    const before = git('status', '--porcelain=v1');
    const log = await history(dir, 2);
    assert.equal(log.branch, 'main'); assert.equal(log.commits.length, 2); assert.equal(log.more, true);
    assert.equal(log.commits[0].parents.length, 2); assert.match(log.commits[0].graph.join(''), /[|\\/]/);
    const merge = await detail(dir, log.commits[0].hash);
    assert.equal(merge.files[0].path, 'rama.txt');
    assert.match(await difference(dir, merge, merge.files[0]), /\+rama/);
    await mkdir(join(dir, 'subcarpeta'));
    const nested = await detail(join(dir, 'subcarpeta'), merge.hash);
    assert.match(await difference(join(dir, 'subcarpeta'), nested, nested.files[0]), /\+rama/);
    assert.equal(git('status', '--porcelain=v1'), before);
    await assert.rejects(() => detail(dir, '--help'), /no válido/);
    git('checkout', '--detach', initial);
    assert.equal((await history(dir)).branch, 'HEAD separado');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('sin repositorio devuelve un error; números de línea y controles se muestran sin secuencias de terminal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opencode-nongit-test-'));
  try { await assert.rejects(() => history(dir), /git repository|repositorio/i); }
  finally { await rm(dir, { recursive: true, force: true }); }
  const rows = diffRows('@@ -2,2 +2,2 @@\n viejo\n-borrar\n+añadir');
  assert.deepEqual(rows.map(row => [row.kind, row.old, row.next]), [['hunk', '', ''], ['context', '2', '2'], ['remove', '3', ''], ['add', '', '3']]);
  assert.equal(clean('\x1b[31mtexto\x07'), '�[31mtexto�');
  assert.equal(clean('+línea Windows\r\n+otra\r\n'), '+línea Windows\n+otra\n');
});
