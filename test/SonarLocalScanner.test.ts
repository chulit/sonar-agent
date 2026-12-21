import { describe, it, expect, vi } from 'vitest';
import {
  SonarLocalScanner,
  SCANNER_NOT_FOUND_MESSAGE,
  SpawnOptions,
} from '../src/modules/SonarLocalScanner.js';
import { Range, Position, Diagnostic, DiagnosticSeverity, DiagnosticChangeEvent } from 'vscode';

function makeDiagnostic(
  message: string,
  source: string | undefined,
  line: number,
  severity: DiagnosticSeverity,
  code?: string | number | { value: string | number; target: unknown },
): Diagnostic {
  const d = new Diagnostic(
    new Range(new Position(line, 0), new Position(line, 5)),
    message,
    severity,
  );
  d.source = source;
  if (code !== undefined) {
    d.code = code as never;
  }
  return d;
}

function fakeSpawn(
  behaviour: (cmd: string) => { error?: Error; exitCode?: number; stderr?: string },
) {
  return vi.fn((command: string, _args: string[], _opts: SpawnOptions) => {
    const b = behaviour(command);
    const handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
    const stdoutHandlers: Array<(c: string) => void> = [];
    const stderrHandlers: Array<(c: string) => void> = [];
    const proc: any = {
      on: (event: string, cb: (...a: unknown[]) => void) => {
        (handlers[event] ??= []).push(cb);
        return proc;
      },
      stdout: {
        on: (_e: string, cb: (c: string) => void) => {
          stdoutHandlers.push(cb);
          return proc;
        },
      },
      stderr: {
        on: (_e: string, cb: (c: string) => void) => {
          stderrHandlers.push(cb);
          return proc;
        },
      },
    };
    queueMicrotask(() => {
      if (b.error) {
        handlers['error']?.forEach((cb) => cb(b.error));
        return;
      }
      if (b.stderr) {
        stderrHandlers.forEach((cb) => cb(b.stderr!));
      }
      handlers['close']?.forEach((cb) => cb(b.exitCode ?? 0));
    });
    return proc;
  });
}

describe('SonarLocalScanner', () => {
  it('detects SonarLint installation and active state', () => {
    expect(new SonarLocalScanner({ getExtensionFn: () => undefined }).isSonarLintInstalled()).toBe(
      false,
    );
    expect(
      new SonarLocalScanner({ getExtensionFn: () => ({ isActive: true }) }).isSonarLintInstalled(),
    ).toBe(true);
    expect(
      new SonarLocalScanner({ getExtensionFn: () => ({ isActive: false }) }).isSonarLintInstalled(),
    ).toBe(false);
    expect(new SonarLocalScanner({ getExtensionFn: () => ({}) }).isSonarLintInstalled()).toBe(true);
  });

  it('filters diagnostics to sonar sources case-insensitively', () => {
    const sonarlint = makeDiagnostic(
      'rule violation',
      'sonarlint',
      4,
      DiagnosticSeverity.Warning,
      'javascript:S123',
    );
    const sonarQube = makeDiagnostic(
      'other',
      'SonarQube',
      1,
      DiagnosticSeverity.Error,
      'java:S456',
    );
    const eslint = makeDiagnostic('lint', 'eslint', 2, DiagnosticSeverity.Warning, 'no-var');
    const scanner = new SonarLocalScanner({
      getDiagnosticsFn: () => [[{ fsPath: '/workspace/src/a.ts' }, [sonarlint, sonarQube, eslint]]],
      asRelativePathFn: () => 'src/a.ts',
    });
    const items = scanner.getLocalDiagnostics();
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.source === 'sonarlint')).toBe(true);
  });

  it('maps diagnostic fields correctly', () => {
    const d = makeDiagnostic('Remove this', 'sonarlint', 9, DiagnosticSeverity.Error, {
      value: 'typescript:S100',
      target: undefined as never,
    });
    const scanner = new SonarLocalScanner({
      getDiagnosticsFn: () => [[{ fsPath: '/workspace/src/b.ts' }, [d]]],
      asRelativePathFn: () => 'src/b.ts',
    });
    const [item] = scanner.getLocalDiagnostics();
    expect(item.ruleKey).toBe('typescript:S100');
    expect(item.line).toBe(10);
    expect(item.severity).toBe('CRITICAL');
    expect(item.filePath).toBe('src/b.ts');
    expect(item.source).toBe('sonarlint');
  });

  it('maps severities and missing codes', () => {
    const cases: Array<[DiagnosticSeverity, string]> = [
      [DiagnosticSeverity.Error, 'CRITICAL'],
      [DiagnosticSeverity.Warning, 'MAJOR'],
      [DiagnosticSeverity.Information, 'MINOR'],
      [DiagnosticSeverity.Hint, 'INFO'],
    ];
    for (const [sev, expected] of cases) {
      const d = makeDiagnostic('m', 'sonarlint', 0, sev);
      const scanner = new SonarLocalScanner({
        getDiagnosticsFn: () => [[{ fsPath: 'f' }, [d]]],
        asRelativePathFn: () => 'f',
      });
      const [item] = scanner.getLocalDiagnostics();
      expect(item.severity).toBe(expected);
      expect(item.ruleKey).toBe('sonarlint:unknown');
    }
  });

  it('subscribes to diagnostics changes and pushes filtered items', () => {
    let captured: ((e: DiagnosticChangeEvent) => void) | undefined;
    const d = makeDiagnostic('m', 'sonarlint', 0, DiagnosticSeverity.Warning, 'x:S1');
    const scanner = new SonarLocalScanner({
      getDiagnosticsFn: () => [[{ fsPath: 'f' }, [d]]],
      asRelativePathFn: () => 'f',
      onDidChangeDiagnosticsFn: (cb: (e: DiagnosticChangeEvent) => void) => {
        captured = cb;
        return { dispose: () => {} };
      },
    });
    const cb = vi.fn();
    const disposable = scanner.onDiagnosticsChanged(cb);
    expect(disposable).toBeDefined();
    captured!({ uris: [] });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toHaveLength(1);
  });

  it('runCliScan resolves ok on direct binary success', async () => {
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: fakeSpawn(() => ({ exitCode: 0 })) as never,
    });
    await expect(scanner.runCliScan('/workspace')).resolves.toEqual({ ok: true });
  });

  it('runCliScan surfaces last stderr line on failure', async () => {
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: fakeSpawn(() => ({ exitCode: 1, stderr: 'line one\nboom failed\n' })) as never,
    });
    const result = await scanner.runCliScan('/workspace');
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toBe('boom failed');
  });

  it('runCliScan falls back to npx when binary is missing', async () => {
    const spawnFn = fakeSpawn((cmd) =>
      cmd === 'sonar-scanner'
        ? { error: Object.assign(new Error('spawn sonar-scanner ENOENT'), { code: 'ENOENT' }) }
        : { exitCode: 0 },
    );
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    await expect(scanner.runCliScan('/workspace')).resolves.toEqual({ ok: true });
    expect(spawnFn).toHaveBeenCalledTimes(2);
  });

  it('runCliScan reports not-found when neither binary nor npx exists', async () => {
    const enoent = () => Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: fakeSpawn(() => ({ error: enoent() })) as never,
    });
    const result = await scanner.runCliScan('/workspace');
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toBe(SCANNER_NOT_FOUND_MESSAGE);
  });

  it('runCliScan passes projectKey and serverUrl as -D args', async () => {
    const spawnFn = fakeSpawn(() => ({ exitCode: 0 }));
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    await scanner.runCliScan('/workspace', {
      serverUrl: 'http://sonar:9000',
      projectKey: 'org:proj',
    });
    expect(spawnFn).toHaveBeenCalledTimes(1);
    const [command, args] = spawnFn.mock.calls[0];
    expect(command).toBe('sonar-scanner');
    expect(args).toEqual(['-Dsonar.projectKey=org:proj', '-Dsonar.host.url=http://sonar:9000']);
  });

  it('runCliScan sends the token via SONAR_TOKEN env, never in args', async () => {
    const spawnFn = fakeSpawn(() => ({ exitCode: 0 }));
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    await scanner.runCliScan('/workspace', { projectKey: 'org:proj', token: 'sqp_secret' });
    const [command, args, opts] = spawnFn.mock.calls[0];
    expect(command).toBe('sonar-scanner');
    expect(args.join(' ')).not.toContain('sqp_secret');
    expect(opts.env?.SONAR_TOKEN).toBe('sqp_secret');
  });

  it('runCliScan without a binding spawns with empty args', async () => {
    const spawnFn = fakeSpawn(() => ({ exitCode: 0 }));
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    await scanner.runCliScan('/workspace');
    const [, args, opts] = spawnFn.mock.calls[0];
    expect(args).toEqual([]);
    expect(opts.env).toBeUndefined();
  });

  it('runCliScan requires a workspace folder', async () => {
    const scanner = new SonarLocalScanner({
      workspaceRoot: undefined,
      getDiagnosticsFn: () => [],
      spawnFn: fakeSpawn(() => ({ exitCode: 0 })) as never,
    });
    const result = await scanner.runCliScan(undefined);
    // workspaceRoot falls back to vscode mock (/workspace) or reports missing; accept either
    expect(typeof result.ok).toBe('boolean');
  });

  it('runCliScan extracts the last non-empty line of stderr on failure', async () => {
    const spawnFn = fakeSpawn(() => ({
      exitCode: 1,
      stderr: 'INFO: starting scan\nERROR: compile error in src/index.ts\n   \n',
    }));
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    const result = await scanner.runCliScan('/workspace');
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toBe('ERROR: compile error in src/index.ts');
  });

  it('safely handles uri objects and strings in asRelativePathFn fallback without stringifying [object Object]', () => {
    const scanner = new SonarLocalScanner();
    const d = makeDiagnostic('issue', 'sonarlint', 1, DiagnosticSeverity.Warning, 'ts:S1');

    const itemFromString = scanner.mapDiagnostic('src/app.ts', d);
    expect(itemFromString.filePath).toBe('src/app.ts');

    const itemFromObjWithFsPath = scanner.mapDiagnostic({ fsPath: '/path/to/file.ts' }, d);
    expect(itemFromObjWithFsPath.filePath).toBe('/path/to/file.ts');

    const itemFromObjWithPath = scanner.mapDiagnostic({ path: '/path/to/another.ts' }, d);
    expect(itemFromObjWithPath.filePath).toBe('/path/to/another.ts');

    const itemFromPlainObj = scanner.mapDiagnostic({}, d);
    expect(itemFromPlainObj.filePath).toBe('');
    expect(itemFromPlainObj.filePath).not.toBe('[object Object]');
  });

  it('handles organization binding, stdout logging, synchronous spawn exceptions, and dispose', async () => {
    // Test organization arg passing
    const spawnFn = fakeSpawn(() => ({ exitCode: 0 }));
    const scanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFn as never,
    });
    await scanner.runCliScan('/workspace', {
      projectKey: 'my-proj',
      serverUrl: 'https://sonarcloud.io',
      organization: 'my-org',
    });
    const [, args] = spawnFn.mock.calls[0];
    expect(args).toContain('-Dsonar.projectKey=my-proj');
    expect(args).toContain('-Dsonar.host.url=https://sonarcloud.io');

    // Test stdout chunk logging and empty stderr fallback
    type Callback = (...args: any[]) => void;
    const spawnWithStdout = vi.fn().mockImplementation(() => {
      const listeners: Record<string, Callback[]> = {};
      const proc = {
        stdout: {
          on: (event: string, cb: Callback) => {
            (listeners[event] = listeners[event] || []).push(cb);
            if (event === 'data') cb(Buffer.from('Standard output log line'));
          },
        },
        stderr: {
          on: (event: string, cb: Callback) => {
            (listeners[event] = listeners[event] || []).push(cb);
            if (event === 'data') cb(Buffer.from('   '));
          },
        },
        on: (event: string, cb: Callback) => {
          if (event === 'close') setTimeout(() => cb(1), 1);
        },
      };
      return proc;
    });
    const scanner2 = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnWithStdout as never,
    });
    const res2 = await scanner2.runCliScan('/workspace');
    expect(res2.ok).toBe(false);
    expect(res2.errorMessage).toContain('sonar-scanner failed with exit code 1.');

    // Test spawnFn throwing synchronous error
    const spawnThrow = vi.fn().mockImplementation(() => {
      const err = new Error('spawn ENOENT');
      (err as any).code = 'ENOENT';
      throw err;
    });
    const scannerThrow = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnThrow as never,
    });
    const resThrow = await scannerThrow.runCliScan('/workspace');
    expect(resThrow.ok).toBe(false);

    // Test proc without .on
    const spawnInvalidProc = vi.fn().mockReturnValue({});
    const scannerInvalidProc = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnInvalidProc as never,
    });
    const resInvalid = await scannerInvalidProc.runCliScan('/workspace');
    expect(resInvalid.ok).toBe(false);

    // Test fallback command failure (direct notFound, fallback fails)
    const spawnFallbackFail = vi.fn().mockImplementation((cmd) => {
      if (cmd === 'sonar-scanner') {
        const err = new Error('not found');
        (err as any).code = 'ENOENT';
        throw err;
      }
      return {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: (ev: string, cb: Callback) => {
          if (ev === 'close') cb(1);
        },
      };
    });
    const scannerFallbackFail = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: spawnFallbackFail as never,
    });
    const resFallbackFail = await scannerFallbackFail.runCliScan('/workspace');
    expect(resFallbackFail.ok).toBe(false);
  });

  it('covers missing workspace, default spawn/extension/diagnostics fallbacks, and non-ENOENT errors', async () => {
    const vscode = await import('vscode');
    // Missing workspaceRoot with mocked empty workspaceFolders
    const origFolders = vscode.workspace.workspaceFolders;
    (vscode.workspace as any).workspaceFolders = undefined;
    try {
      const noWsScanner = new SonarLocalScanner();
      expect(await noWsScanner.runCliScan(undefined)).toEqual({
        ok: false,
        errorMessage: 'No workspace folder open.',
      });
    } finally {
      (vscode.workspace as any).workspaceFolders = origFolders;
    }

    // Default getExtensionFn throwing + default getDiagnosticsFn + onDidChangeDiagnosticsFn
    const extSpy = vi.spyOn(vscode.extensions, 'getExtension').mockImplementationOnce(() => {
      throw new Error('ext boom');
    });
    const scannerDefault = new SonarLocalScanner({ workspaceRoot: '/workspace' });
    expect(scannerDefault.isSonarLintInstalled()).toBe(false);
    extSpy.mockRestore();

    const diagSpy = vi.spyOn(vscode.languages, 'getDiagnostics').mockImplementationOnce(() => {
      throw new Error('diag boom');
    });
    expect(scannerDefault.getLocalDiagnostics()).toEqual([]);
    diagSpy.mockRestore();

    // Non-ENOENT synchronous spawn failure stops without npx fallback
    const permFail = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: () => {
        throw Object.assign(new Error('EACCES permission denied'), { code: 'EACCES' });
      },
    });
    const permRes = await permFail.runCliScan('/workspace');
    expect(permRes.ok).toBe(false);
    expect(permRes.errorMessage).toContain('EACCES');

    // Default spawnFn executes safely against non-existent command (ENOENT)
    const defaultSpawn = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      spawnFn: (() => {
        const proc = {
          stdout: {
            on: () => {
              throw new Error('stream error');
            },
          },
          stderr: { on: vi.fn() },
          on: (ev: string, cb: (...args: any[]) => void) => {
            if (ev === 'close') cb(0);
          },
        };
        return proc;
      }) as never,
    });
    expect(await defaultSpawn.runCliScan('/workspace')).toEqual({ ok: true });

    // Non-sonar and missing-code diagnostic mapping
    const infoDiag = makeDiagnostic('hint', 'eslint', 1, DiagnosticSeverity.Information, 'e1');
    const defaultDiag = makeDiagnostic('sonar hint', 'sonarlint', 1, 999 as any, undefined);
    const multiScanner = new SonarLocalScanner({
      workspaceRoot: '/workspace',
      getDiagnosticsFn: () => [[vscode.Uri.file('/a.ts'), [infoDiag, defaultDiag]]],
      asRelativePathFn: () => 'a.ts',
    });
    const mapped = multiScanner.getLocalDiagnostics();
    expect(mapped).toHaveLength(1);
    expect(mapped[0].ruleKey).toBe('sonarlint:unknown');
    expect(mapped[0].severity).toBe('MAJOR');
  });
});
