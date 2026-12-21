import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { GitStageGuard } from '../src/modules/GitStageGuard.js';
import { SonarDetailItem } from '../src/modules/SonarClient.js';

describe('GitStageGuard', () => {
  const sampleIssues: SonarDetailItem[] = [
    {
      id: 'issue-1',
      ruleKey: 'typescript:S1234',
      message: 'Unused local variable',
      component: 'src/utils/math.ts',
      filePath: 'src/utils/math.ts',
      line: 12,
      type: 'CODE_SMELL',
      severity: 'MINOR',
      status: 'OPEN',
      tags: ['unused'],
      creationDate: '2026-10-09T00:00:00Z',
    },
    {
      id: 'issue-2',
      ruleKey: 'typescript:S5678',
      message: 'Potential null pointer dereference',
      component: 'src/services/api.ts',
      filePath: 'src/services/api.ts',
      line: 45,
      type: 'BUG',
      severity: 'BLOCKER',
      status: 'OPEN',
      tags: ['bug'],
      creationDate: '2026-10-09T00:00:00Z',
    },
  ];

  let mockGitApi: any;
  let mockStateListeners: Array<() => void>;
  let mockWarningMessageFn: any;
  let mockInformationMessageFn: any;
  let mockDispatchBatchFn: any;

  beforeEach(() => {
    mockStateListeners = [];
    mockGitApi = {
      repositories: [
        {
          state: {
            indexChanges: [{ uri: { fsPath: '/workspace/src/utils/math.ts' } }],
            onDidChange: vi.fn((listener) => {
              mockStateListeners.push(listener);
              return { dispose: vi.fn() };
            }),
          },
        },
      ],
    };

    mockWarningMessageFn = vi.fn().mockResolvedValue('Clean Staged Files with AI');
    mockInformationMessageFn = vi.fn().mockResolvedValue(undefined);
    mockDispatchBatchFn = vi.fn().mockResolvedValue({ ok: true, message: 'Batch dispatched' });
  });

  it('respects isEnabledFn and configuration', () => {
    const guardEnabled = new GitStageGuard({
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      isEnabledFn: () => true,
    });
    expect(guardEnabled.isEnabled()).toBe(true);

    const guardDisabled = new GitStageGuard({
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      isEnabledFn: () => false,
    });
    expect(guardDisabled.isEnabled()).toBe(false);
  });

  it('skips background check when disabled', async () => {
    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => false,
      showWarningMessageFn: mockWarningMessageFn,
    });

    const result = await guard.checkStagedFiles(false);
    expect(result.stagedFileCount).toBe(0);
    expect(mockWarningMessageFn).not.toHaveBeenCalled();
  });

  it('shows information message when manually checked with no staged files', async () => {
    mockGitApi.repositories[0].state.indexChanges = [];

    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showInformationMessageFn: mockInformationMessageFn,
    });

    const result = await guard.checkStagedFiles(true);
    expect(result.stagedFileCount).toBe(0);
    expect(mockInformationMessageFn).toHaveBeenCalledWith(
      expect.stringContaining('No staged git files detected'),
    );
  });

  it('shows information message when manually checked and all staged files are clean', async () => {
    mockGitApi.repositories[0].state.indexChanges = [
      { uri: { fsPath: '/workspace/src/clean/file.ts' } },
    ];

    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showInformationMessageFn: mockInformationMessageFn,
    });

    const result = await guard.checkStagedFiles(true);
    expect(result.stagedFileCount).toBe(1);
    expect(result.issueCount).toBe(0);
    expect(mockInformationMessageFn).toHaveBeenCalledWith(
      expect.stringContaining('clean of Sonar issues'),
    );
  });

  it('detects unresolved issues in staged files and prompts user with action buttons', async () => {
    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showWarningMessageFn: mockWarningMessageFn,
    });

    const result = await guard.checkStagedFiles(true);
    expect(result.issueCount).toBe(1);
    expect(result.issues[0].id).toBe('issue-1');
    expect(mockWarningMessageFn).toHaveBeenCalledWith(
      expect.stringContaining('Staged files contain 1 unresolved Sonar issue'),
      'Clean Staged Files with AI',
      'Ignore',
    );
    expect(mockDispatchBatchFn).toHaveBeenCalledWith([sampleIssues[0]]);
  });

  it('does not dispatch batch if user chooses Ignore', async () => {
    mockWarningMessageFn.mockResolvedValue('Ignore');

    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showWarningMessageFn: mockWarningMessageFn,
    });

    await guard.checkStagedFiles(true);
    expect(mockWarningMessageFn).toHaveBeenCalled();
    expect(mockDispatchBatchFn).not.toHaveBeenCalled();
  });

  it('deduplicates consecutive background checks for the exact same staged files', async () => {
    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => sampleIssues,
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showWarningMessageFn: mockWarningMessageFn,
    });

    await guard.checkStagedFiles(false);
    expect(mockWarningMessageFn).toHaveBeenCalledTimes(1);

    // Second check with unchanged staged files should not re-trigger warning
    await guard.checkStagedFiles(false);
    expect(mockWarningMessageFn).toHaveBeenCalledTimes(1);
  });

  it('initializes repository change listeners and handles state events', async () => {
    vi.useFakeTimers();
    try {
      const guard = new GitStageGuard({
        workspaceRoot: '/workspace',
        getCachedIssuesFn: () => sampleIssues,
        dispatchBatchFn: mockDispatchBatchFn,
        gitApiAccessor: async () => mockGitApi,
        isEnabledFn: () => true,
        showWarningMessageFn: mockWarningMessageFn,
      });

      await guard.initialize();
      expect(mockGitApi.repositories[0].state.onDidChange).toHaveBeenCalled();

      // Trigger listener
      mockStateListeners[0]();
      await vi.advanceTimersByTimeAsync(350);

      expect(mockWarningMessageFn).toHaveBeenCalled();
      guard.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not prompt warnings when all matching issues are marked as locally fixed (excluded from getCachedIssuesFn)', async () => {
    // When issues on staged files are fixed locally, getCachedIssuesFn returns empty array
    const guard = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => [],
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => mockGitApi,
      isEnabledFn: () => true,
      showWarningMessageFn: mockWarningMessageFn,
      showInformationMessageFn: mockInformationMessageFn,
    });

    const result = await guard.checkStagedFiles(false);
    expect(result.issues).toEqual([]);
    expect(mockWarningMessageFn).not.toHaveBeenCalled();
  });

  it('covers default gitApiAccessor, config/message fallbacks, open repository events, and edge guards', async () => {
    const vscode = await import('vscode');
    const guardDefault = new GitStageGuard({
      getCachedIssuesFn: () => [],
      dispatchBatchFn: mockDispatchBatchFn,
    });
    expect(typeof guardDefault.isEnabled()).toBe('boolean');

    // Default gitApiAccessor with missing extension, inactive extension, and throwing activate
    const extSpy = vi
      .spyOn(vscode.extensions, 'getExtension')
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce({
        isActive: false,
        activate: vi.fn().mockResolvedValue(undefined),
        exports: { getAPI: () => ({ repositories: [] }) },
      } as any)
      .mockImplementationOnce(() => {
        throw new Error('git ext boom');
      });
    expect(await (guardDefault as any).gitApiAccessor()).toBeUndefined();
    expect(await (guardDefault as any).gitApiAccessor()).toEqual({ repositories: [] });
    expect(await (guardDefault as any).gitApiAccessor()).toBeUndefined();
    extSpy.mockRestore();

    // Default message helpers
    vi.spyOn(vscode.window, 'showWarningMessage').mockResolvedValueOnce(undefined as any);
    vi.spyOn(vscode.window, 'showInformationMessage').mockResolvedValueOnce(undefined as any);
    await (guardDefault as any).showWarningMessageFn('warn', 'ok');
    await (guardDefault as any).showInformationMessageFn('info');

    // initialize with repo without state, onDidOpenRepository, and debounce clearTimeout
    let openRepoCb: ((r: any) => void) | undefined;
    let stateCb: (() => void) | undefined;
    let enabled = true;
    const guardInit = new GitStageGuard({
      workspaceRoot: '/workspace',
      getCachedIssuesFn: () => [
        { ...sampleIssues[0], filePath: undefined as any },
        sampleIssues[0],
      ],
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => ({
        repositories: [
          {},
          {
            state: {
              indexChanges: [],
              onDidChange: (cb: () => void) => {
                stateCb = cb;
                return { dispose: vi.fn() };
              },
            },
          },
        ],
        onDidOpenRepository: (cb: (r: any) => void) => {
          openRepoCb = cb;
          return { dispose: vi.fn() };
        },
      }),
      isEnabledFn: () => enabled,
    });
    vi.useFakeTimers();
    try {
      await guardInit.initialize();
      openRepoCb?.({ state: { indexChanges: [], onDidChange: () => ({ dispose: vi.fn() }) } });
      // Trigger twice to hit clearTimeout(this.debounceTimer)
      stateCb?.();
      stateCb?.();
      // Disabled listener path
      enabled = false;
      stateCb?.();
      await vi.advanceTimersByTimeAsync(350);
      guardInit.dispose();
    } finally {
      vi.useRealTimers();
    }

    // Re-entrant checkStagedFiles returns early while isChecking is true
    (guardDefault as any).isChecking = true;
    expect(await guardDefault.checkStagedFiles(true)).toEqual({
      stagedFileCount: 0,
      issueCount: 0,
      issues: [],
    });
    (guardDefault as any).isChecking = false;

    // interactive=true with no staged files
    const noFilesGuard = new GitStageGuard({
      getCachedIssuesFn: () => [],
      dispatchBatchFn: mockDispatchBatchFn,
      gitApiAccessor: async () => undefined,
      showInformationMessageFn: mockInformationMessageFn,
    });
    expect(await noFilesGuard.checkStagedFiles(true)).toEqual({
      stagedFileCount: 0,
      issueCount: 0,
      issues: [],
    });
    expect(mockInformationMessageFn).toHaveBeenCalledWith('No staged git files detected.');
  });
});
