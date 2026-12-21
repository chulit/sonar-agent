import { describe, it, expect, vi } from 'vitest';
import * as vscode from 'vscode';
import { AgentDispatcher } from '../src/modules/AgentDispatcher.js';
import { SonarDetailItem } from '../src/modules/SonarClient.js';
import { FileNavigator } from '../src/modules/FileNavigator.js';
import { ProjectDetector } from '../src/modules/ProjectDetector.js';

describe('AgentDispatcher - Enriched Fix Prompt Assembly', () => {
  const sampleItem: SonarDetailItem = {
    id: 'ISSUE-1',
    ruleKey: 'vue:S123',
    message:
      'Elements with ARIA roles must use a valid, non-abstract ARIA role. "toolbar" is not a valid role.',
    component: 'my-project:resources/survey/components/widgets/TugasCardGrid.vue',
    filePath: 'resources/survey/components/widgets/TugasCardGrid.vue',
    line: 168,
    type: 'BUG',
    severity: 'MAJOR',
    status: 'OPEN',
    effort: '5min',
    tags: ['accessibility', 'react'],
    creationDate: '2026-09-13T10:00:00+0000',
  };

  const sampleRule = {
    key: 'vue:S123',
    name: 'ARIA roles validity',
    cleanDesc:
      'Elements with ARIA roles must use a valid, non-abstract ARIA role to ensure accessibility.',
    recommendation: "Replace 'toolbar' with a valid ARIA role or remove the role attribute.",
  };

  it('should assemble a rich structured prompt including rule explanation and local code window', async () => {
    const fetchRuleFn = vi.fn().mockResolvedValue(sampleRule);
    const readCodeSnippetFn = vi.fn().mockResolvedValue({
      snippet: '167: line 167\n168: ---> line 168\n169: line 169',
      startLine: 167,
      endLine: 169,
      language: 'vue',
    });

    const dispatcher = new AgentDispatcher({
      fetchRuleFn,
      readCodeSnippetFn,
    });

    const prompt = await dispatcher.assemblePrompt(sampleItem);

    expect(prompt).toContain('### 📍 Location');
    expect(prompt).toContain('resources/survey/components/widgets/TugasCardGrid.vue');
    expect(prompt).toContain('Line: 168');
    expect(prompt).toContain(
      'Elements with ARIA roles must use a valid, non-abstract ARIA role. "toolbar" is not a valid role.',
    );
    expect(prompt).toContain('vue:S123');
    expect(prompt).toContain('ARIA roles validity');
    expect(prompt).toContain(
      'Elements with ARIA roles must use a valid, non-abstract ARIA role to ensure accessibility.',
    );
    expect(prompt).toContain('168: ---> line 168');
    expect(prompt).toContain('### 🎯 Instructions for Agent');
  });

  it('should cache rule documentation to avoid duplicate API requests', async () => {
    const fetchRuleFn = vi.fn().mockResolvedValue(sampleRule);
    const readCodeSnippetFn = vi.fn().mockResolvedValue({
      snippet: 'code',
      startLine: 1,
      endLine: 10,
      language: 'vue',
    });

    const dispatcher = new AgentDispatcher({
      fetchRuleFn,
      readCodeSnippetFn,
    });

    await dispatcher.assemblePrompt(sampleItem);
    await dispatcher.assemblePrompt(sampleItem);

    // fetchRuleFn should only be called once because of in-memory caching
    expect(fetchRuleFn).toHaveBeenCalledTimes(1);
  });
});

describe('AgentDispatcher - Dynamic Target Agent Discovery', () => {
  it('should discover installed agents and include Clipboard Only at the end', () => {
    const installed = new Set(['github.copilot-chat', 'saoudrizwan.claude-dev']);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['copilot', 'cline', 'clipboard']);
    expect(agents[agents.length - 1].id).toBe('clipboard');
  });

  it('should detect Antigravity when running in Antigravity environment', () => {
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['antigravity', 'clipboard']);
    expect(agents[0].name).toBe('Antigravity Agent');
  });

  it('should detect Antigravity when google.google-antigravity extension is installed in regular VS Code environment', () => {
    const installed = new Set(['google.google-antigravity']);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['antigravity', 'clipboard']);
    expect(agents[0].name).toBe('Antigravity Agent');
    expect(agents[0].focusCommand).toBe('antigravity.panel.focus');
  });

  it('should prioritize google.google-antigravity directly after copilot in regular VS Code', () => {
    const installed = new Set([
      'google.google-antigravity',
      'github.copilot',
      'saoudrizwan.claude-dev',
    ]);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['copilot', 'antigravity', 'cline', 'clipboard']);
  });

  it('should discover Claude Code when anthropic.claude-code is installed', () => {
    const installed = new Set(['anthropic.claude-code']);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['claude-code', 'clipboard']);
    expect(agents[0].name).toBe('Claude Code');
    expect(agents[0].focusCommand).toBe('claude-vscode.editor.openLast');
  });

  it('should preserve priority ordering: copilot > antigravity > others > clipboard', () => {
    const installed = new Set([
      'github.copilot',
      'anthropic.claude-code',
      'continue.continue',
      'rooveterinaryinc.roo-cline',
      'saoudrizwan.claude-dev',
    ]);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => true,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual([
      'copilot',
      'antigravity',
      'claude-code',
      'cline',
      'roo-code',
      'continue',
      'clipboard',
    ]);
  });

  it('should fallback to only Clipboard Only when no AI agents are installed or active', () => {
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents).toHaveLength(1);
    expect(agents[0].id).toBe('clipboard');
    expect(agents[0].name).toBe('Clipboard Only');
  });
});

describe('AgentDispatcher - Interactive Dispatching', () => {
  const sampleItem: SonarDetailItem = {
    id: 'ISSUE-1',
    ruleKey: 'vue:S123',
    message: 'Fix this',
    component: 'my-project:src/App.vue',
    filePath: 'src/App.vue',
    line: 42,
    type: 'BUG',
    severity: 'MAJOR',
    status: 'OPEN',
    tags: ['bug'],
    creationDate: '2026-09-13T10:00:00+0000',
  };

  it('should open Claude Code chat and leave the prompt in the clipboard (no prompt-injection API exists)', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'anthropic.claude-code',
      clipboardWriteFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'claude-code', sampleItem);
    expect(res.ok).toBe(true);
    // focuses/opens the Claude Code chat — never pretends to inject the prompt
    expect(executedCommands[0]).toBe('claude-vscode.focus');
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
    expect(res.message).toBe('Prompt ready in clipboard for Claude Code.');
  });

  it('should degrade gracefully when no Claude Code open command is registered', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      clipboardWriteFn,
      executeCommandFn: async () => {
        throw new Error('command not found');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'claude-code', sampleItem);
    expect(res.ok).toBe(true);
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(res.message).toBe('Prompt ready in clipboard for Claude Code.');
  });

  it('should trigger focus command when dispatching to Cline', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'saoudrizwan.claude-dev',
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'cline', sampleItem);
    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('claude-dev.focus');
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
    expect(res.message).toContain('Cline');
  });

  it('should discover Codex Agent when openai.chatgpt is installed', () => {
    const installed = new Set(['openai.chatgpt']);
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: (id) => installed.has(id),
      isAntigravityEnvFn: () => false,
    });

    const agents = dispatcher.getAvailableAgents();
    expect(agents.map((a) => a.id)).toEqual(['codex', 'clipboard']);
    expect(agents[0].name).toBe('Codex Agent');
    expect(agents[0].focusCommand).toBe('chatgpt.openSidebar');
  });

  it('should open Codex Agent when dispatching a prompt', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'openai.chatgpt',
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'codex', sampleItem);
    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('chatgpt.openSidebar');
    expect(executedCommands).not.toContain('chatgpt.addToThread');
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
    expect(res.message).toContain('Codex Agent');
  });

  it('should dispatch to Codex via API when sendMessage is exported by extension', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;
    const sendMessageMock = vi.fn().mockResolvedValue(undefined);
    const activateMock = vi.fn().mockResolvedValue(undefined);

    const mockExtension = {
      isActive: false,
      activate: activateMock,
      exports: {
        sendMessage: sendMessageMock,
      },
    } as unknown as vscode.Extension<unknown>;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'openai.chatgpt',
      getExtensionFn: (id) => (id === 'openai.chatgpt' ? mockExtension : undefined),
    });

    const res = await dispatcher.dispatch('prompt content', 'codex', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Dispatched to Codex via API.');
    expect(activateMock).toHaveBeenCalledTimes(1);
    expect(sendMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'prompt content',
      }),
    );
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
  });

  it('should dispatch to Codex via API when sendPrompt is exported by extension', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;
    const sendPromptMock = vi.fn().mockResolvedValue(undefined);

    const mockExtension = {
      isActive: true,
      activate: vi.fn(),
      exports: {
        sendPrompt: sendPromptMock,
      },
    } as unknown as vscode.Extension<unknown>;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'openai.chatgpt',
      getExtensionFn: (id) => (id === 'openai.chatgpt' ? mockExtension : undefined),
    });

    const res = await dispatcher.dispatch('prompt content', 'codex', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Dispatched to Codex via API.');
    expect(sendPromptMock).toHaveBeenCalledWith('prompt content');
  });

  it('should fall back to sidebar commands if Codex API call fails', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const mockExtension = {
      isActive: true,
      activate: vi.fn(),
      exports: {
        sendMessage: vi.fn().mockRejectedValue(new Error('API failed')),
      },
    } as unknown as vscode.Extension<unknown>;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'openai.chatgpt',
      getExtensionFn: (id) => (id === 'openai.chatgpt' ? mockExtension : undefined),
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'codex', sampleItem);
    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('chatgpt.openSidebar');
    expect(executedCommands).not.toContain('chatgpt.addToThread');
    expect(res.message).toBe('Prompt ready in clipboard for Codex Agent.');
  });

  it('should attach active file via antigravity.addFileToChat, focus panel, and keep prompt in clipboard', async () => {
    const executedCommands: string[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      clipboardWriteFn,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('File attached to Antigravity Chat and prompt ready in clipboard.');
    expect(executedCommands).toEqual([
      'antigravity.addFileToChat',
      'antigravity.addContext',
      'antigravity.panel.focus',
    ]);
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
  });

  it('should open Antigravity chat view with clipboard fallback if addFileToChat fails', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        if (cmd === 'antigravity.openChatView') {
          return undefined;
        }
        throw new Error('Command not found');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Chat opened and prompt ready in clipboard.');
    expect(executedCommands).toContain('antigravity.openChatView');
    expect(openFileAtLine).toHaveBeenCalledWith('src/App.vue', 42);
  });

  it('should try alternative Antigravity view commands when primary view command throws', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'google.google-antigravity',
      isAntigravityEnvFn: () => false,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        if (cmd === 'google-antigravity.openChatView') {
          return undefined;
        }
        throw new Error('Command not found');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Chat opened and prompt ready in clipboard.');
    expect(executedCommands).toContain('antigravity.openChatView');
    expect(executedCommands).toContain('google-antigravity.openChatView');
  });

  it('should never invoke workbench.action.chat.open when dispatching to Antigravity in regular VS Code', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'google.google-antigravity' || id === 'github.copilot',
      isAntigravityEnvFn: () => false,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('File attached to Antigravity Chat and prompt ready in clipboard.');
    expect(executedCommands).toContain('antigravity.addFileToChat');
    expect(executedCommands).toContain('antigravity.panel.focus');
    expect(executedCommands).not.toContain('workbench.action.chat.open');
  });

  it('should fall back to clipboard-only message when all Antigravity commands fail', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: (id) => id === 'google.google-antigravity',
      isAntigravityEnvFn: () => false,
      executeCommandFn: async () => {
        throw new Error('Command failed');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Prompt ready in clipboard for Antigravity Agent.');
  });

  it('should call sendToAgentPanelFn directly with file mentions and prompt when available', async () => {
    let capturedOptions: unknown = null;
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const resolveFilePath = vi.fn().mockResolvedValue('/abs/path/src/App.vue');
    const mockNavigator = { openFileAtLine, resolveFilePath } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      sendToAgentPanelFn: async (opts) => {
        capturedOptions = opts;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Dispatched to Antigravity Chat.');
    expect(capturedOptions).not.toBeNull();
    const opts = capturedOptions as {
      message: string;
      autoSend: boolean;
      files: Array<{ startLine: number; endLine: number }>;
    };
    expect(opts.message).toBe('prompt content');
    expect(opts.autoSend).toBe(false);
    expect(opts.files).toHaveLength(1);
    expect(opts.files[0].startLine).toBe(41); // 0-indexed line 42
    expect(opts.files[0].endLine).toBe(41);
  });

  it('should skip antigravity.addFileToChat when no item is provided', async () => {
    const executedCommands: string[] = [];
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return { attached: true };
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity');
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Chat opened and prompt ready in clipboard.');
    expect(executedCommands).not.toContain('antigravity.addFileToChat');
    expect(executedCommands).toContain('antigravity.addContext');
    expect(executedCommands).toContain('antigravity.panel.focus');
  });

  it('should pass allItems files to sendToAgentPanelFn and fall back to commands when it throws', async () => {
    const executedCommands: string[] = [];
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const resolveFilePath = vi.fn().mockResolvedValue('/abs/path/src/App.vue');
    const mockNavigator = { openFileAtLine, resolveFilePath } as unknown as FileNavigator;
    const sendToAgentPanelFn = vi.fn().mockRejectedValue(new Error('panel unavailable'));

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      sendToAgentPanelFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        if (cmd === 'antigravity.addContext') {
          throw 'context unavailable';
        }
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem, [
      sampleItem,
    ]);
    expect(sendToAgentPanelFn).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('File attached to Antigravity Chat and prompt ready in clipboard.');
    expect(executedCommands).toContain('antigravity.addFileToChat');
    expect(executedCommands).toContain('antigravity.panel.focus');
  });

  it('should fall back when sendToAgentPanelFn returns false', async () => {
    const executedCommands: string[] = [];
    const dispatcher = new AgentDispatcher({
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      sendToAgentPanelFn: async () => false,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('antigravity.panel.focus');
  });

  it('should return file-attached message when addFileToChat succeeds even if all view commands fail', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      executeCommandFn: async (cmd) => {
        if (cmd === 'antigravity.addFileToChat') {
          return undefined;
        }
        throw 'command failed';
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('File attached to Antigravity Chat and prompt ready in clipboard.');
  });

  it('should handle non-Error thrown by antigravity.addFileToChat gracefully', async () => {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;

    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isExtensionInstalledFn: () => false,
      isAntigravityEnvFn: () => true,
      executeCommandFn: async (cmd) => {
        if (cmd === 'antigravity.addFileToChat') {
          throw 'addFileToChat failed';
        }
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('Chat opened and prompt ready in clipboard.');
  });
});

describe('AgentDispatcher - Deep Dispatch Seam', () => {
  const sampleItem: SonarDetailItem = {
    id: 'ISSUE-1',
    ruleKey: 'typescript:S123',
    message: 'Remove this unused variable.',
    component: 'my-project:src/index.ts',
    filePath: 'src/index.ts',
    line: 10,
    type: 'CODE_SMELL',
    severity: 'MAJOR',
    status: 'OPEN',
    tags: ['clean-code'],
    creationDate: '2026-09-13T10:00:00+0000',
  };

  describe('resolveTargetAgent', () => {
    it('should return requested agent if installed and available', async () => {
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: (id) => id === 'github.copilot',
      });
      const resolved = await dispatcher.resolveTargetAgent('copilot');
      expect(resolved).toBe('copilot');
    });

    it('should return clipboard if requested is clipboard', async () => {
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: () => false,
      });
      const resolved = await dispatcher.resolveTargetAgent('clipboard');
      expect(resolved).toBe('clipboard');
    });

    it('should fallback to defaultAgent setting if available and no valid agent requested', async () => {
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: (id) => id === 'anthropic.claude-code',
        getDefaultAgentFn: () => 'claude-code',
      });
      const resolved = await dispatcher.resolveTargetAgent();
      expect(resolved).toBe('claude-code');
    });

    it('should fallback to first available agent if default agent not installed', async () => {
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: (id) => id === 'github.copilot',
        getDefaultAgentFn: () => 'roo-code',
      });
      const resolved = await dispatcher.resolveTargetAgent();
      expect(resolved).toBe('copilot');
    });

    it('should fallback to clipboard if no agent extensions installed', async () => {
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: () => false,
        isAntigravityEnvFn: () => false,
      });
      const resolved = await dispatcher.resolveTargetAgent();
      expect(resolved).toBe('clipboard');
    });
  });

  describe('getRule with dynamic ProjectDetector', () => {
    it('should dynamically query ProjectDetector and enrich rule via SonarClient', async () => {
      const mockProjectDetector = {
        getConfig: vi.fn().mockResolvedValue({
          serverUrl: 'http://sonar.internal:9000',
          projectKey: 'proj-1',
        }),
        getToken: vi.fn().mockResolvedValue('sqp_token123'),
      } as unknown as ProjectDetector;

      const mockGetEnrichedRule = vi.fn().mockResolvedValue({
        key: 'typescript:S123',
        name: 'Unused local variable',
        cleanDesc: 'Unused local variables should be removed.',
      });

      const mockClientFactory = vi.fn().mockReturnValue({
        getEnrichedRule: mockGetEnrichedRule,
      });

      const dispatcher = new AgentDispatcher({
        projectDetector: mockProjectDetector,
        sonarClientFactory: mockClientFactory,
      });

      const doc1 = await dispatcher.getRule('typescript:S123');
      expect(doc1.name).toBe('Unused local variable');
      expect(mockProjectDetector.getConfig).toHaveBeenCalled();
      expect(mockProjectDetector.getToken).toHaveBeenCalled();
      expect(mockClientFactory).toHaveBeenCalledWith({
        serverUrl: 'http://sonar.internal:9000',
        token: 'sqp_token123',
      });
      expect(mockGetEnrichedRule).toHaveBeenCalledWith('typescript:S123');

      // Subsequent call should hit cache without re-querying client
      const doc2 = await dispatcher.getRule('typescript:S123');
      expect(doc2).toBe(doc1);
      expect(mockGetEnrichedRule).toHaveBeenCalledTimes(1);
    });

    it('should fall back gracefully to placeholder rule if client fails', async () => {
      const mockProjectDetector = {
        getConfig: vi.fn().mockRejectedValue(new Error('Network error')),
        getToken: vi.fn().mockResolvedValue(undefined),
      } as unknown as ProjectDetector;

      const dispatcher = new AgentDispatcher({
        projectDetector: mockProjectDetector,
      });

      const doc = await dispatcher.getRule('typescript:S999');
      expect(doc.key).toBe('typescript:S999');
      expect(doc.cleanDesc).toBe('Adhere to SonarQube quality standard for this rule.');
    });
  });

  describe('dispatchIssue', () => {
    it('should resolve agent, assemble prompt, and dispatch single issue', async () => {
      let dispatchedPrompt = '';
      let dispatchedAgent = '';
      const dispatcher = new AgentDispatcher({
        isExtensionInstalledFn: () => false,
        fetchRuleFn: async (key) => ({
          key,
          name: 'Rule Name',
          cleanDesc: 'Rule Clean Description',
        }),
      });
      vi.spyOn(dispatcher, 'dispatch').mockImplementation(async (prompt, targetAgentId) => {
        dispatchedPrompt = prompt;
        dispatchedAgent = targetAgentId;
        return { ok: true, message: 'Dispatched' };
      });

      const result = await dispatcher.dispatchIssue(sampleItem, { targetAgentId: 'clipboard' });
      expect(result.ok).toBe(true);
      expect(dispatchedAgent).toBe('clipboard');
      expect(dispatchedPrompt).toContain('### 📍 Location');
      expect(dispatchedPrompt).toContain('Rule Clean Description');
    });
  });

  describe('dispatchBatch', () => {
    it('should return ok: false if items list is empty', async () => {
      const dispatcher = new AgentDispatcher();
      const result = await dispatcher.dispatchBatch([]);
      expect(result.ok).toBe(false);
      expect(result.message).toBe('No items to dispatch.');
    });

    it('should assemble batch prompt and dispatch multiple issues', async () => {
      let dispatchedPrompt = '';
      const dispatcher = new AgentDispatcher({
        fetchRuleFn: async (key) => ({
          key,
          name: 'Sample Rule',
          cleanDesc: 'Guidance',
        }),
      });
      vi.spyOn(dispatcher, 'dispatch').mockImplementation(async (prompt) => {
        dispatchedPrompt = prompt;
        return { ok: true, message: 'Batch dispatched' };
      });

      const items: SonarDetailItem[] = [
        sampleItem,
        { ...sampleItem, id: 'ISSUE-2', line: 20, message: 'Second issue' },
      ];

      const result = await dispatcher.dispatchBatch(items, { targetAgentId: 'clipboard' });
      expect(result.ok).toBe(true);
      expect(dispatchedPrompt).toContain('Please fix the following 2 SonarQube issues');
      expect(dispatchedPrompt).toContain('Issue #1: Line 10');
      expect(dispatchedPrompt).toContain('Issue #2: Line 20');
    });

    it('scopes single issue prompt to New Code period when inNewCodePeriod or codePeriod option is set', async () => {
      const dispatcher = new AgentDispatcher({
        fetchRuleFn: async (key) => ({
          key,
          name: 'Sample Rule',
          cleanDesc: 'Guidance',
        }),
      });

      const newItem: SonarDetailItem = {
        ...sampleItem,
        inNewCodePeriod: true,
      };

      const promptFromItem = await dispatcher.assemblePrompt(newItem);
      expect(promptFromItem).toContain('- Scope: New Code Period (Clean as You Code)');

      const promptFromOption = await dispatcher.assemblePrompt(sampleItem, { codePeriod: 'new' });
      expect(promptFromOption).toContain('- Scope: New Code Period (Clean as You Code)');
    });

    it('scopes batch prompt header and items to New Code period when codePeriod is new', async () => {
      const dispatcher = new AgentDispatcher({
        fetchRuleFn: async (key) => ({
          key,
          name: 'Sample Rule',
          cleanDesc: 'Guidance',
        }),
      });

      const items: SonarDetailItem[] = [
        sampleItem,
        { ...sampleItem, id: 'ISSUE-2', line: 20, message: 'Second issue' },
      ];

      const batchPrompt = await dispatcher.assembleBatchPrompt(items, { codePeriod: 'new' });
      expect(batchPrompt).toContain(
        'Please fix the following 2 SonarQube issues (New Code Period - Clean as You Code)',
      );
      expect(batchPrompt).toContain('- Scope: New Code Period');
    });
  });

  describe('dispatchDiagnostic', () => {
    it('should map diagnostic properties correctly and dispatch issue', async () => {
      let capturedItem: SonarDetailItem | undefined;
      const dispatcher = new AgentDispatcher();
      vi.spyOn(dispatcher, 'dispatchIssue').mockImplementation(async (item) => {
        capturedItem = item;
        return { ok: true, message: 'Diagnostic dispatched' };
      });

      const diag = new vscode.Diagnostic(
        new vscode.Range(14, 0, 14, 25),
        'Consider reducing cyclomatic complexity',
        vscode.DiagnosticSeverity.Error,
      );
      diag.code = 'typescript:S3776';

      const doc = {
        fileName: '/Users/dev/my-project/src/app.ts',
        uri: vscode.Uri.file('/Users/dev/my-project/src/app.ts'),
      } as vscode.TextDocument;

      const result = await dispatcher.dispatchDiagnostic(diag, doc);
      expect(result.ok).toBe(true);
      expect(capturedItem).toBeDefined();
      expect(capturedItem?.ruleKey).toBe('typescript:S3776');
      expect(capturedItem?.message).toBe('Consider reducing cyclomatic complexity');
      expect(capturedItem?.line).toBe(15); // 1-indexed
      expect(capturedItem?.severity).toBe('CRITICAL'); // Error -> CRITICAL
    });

    it('should map Information and Hint severities correctly', async () => {
      const items: SonarDetailItem[] = [];
      const dispatcher = new AgentDispatcher();
      vi.spyOn(dispatcher, 'dispatchIssue').mockImplementation(async (item) => {
        items.push(item);
        return { ok: true, message: 'ok' };
      });

      const doc = {
        fileName: '/Users/dev/my-project/src/app.ts',
        uri: vscode.Uri.file('/Users/dev/my-project/src/app.ts'),
      } as vscode.TextDocument;

      const infoDiag = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Info message',
        vscode.DiagnosticSeverity.Information,
      );
      await dispatcher.dispatchDiagnostic(infoDiag, doc);

      const hintDiag = new vscode.Diagnostic(
        new vscode.Range(1, 0, 1, 10),
        'Hint message',
        vscode.DiagnosticSeverity.Hint,
      );
      await dispatcher.dispatchDiagnostic(hintDiag, doc);

      expect(items[0].severity).toBe('MINOR');
      expect(items[1].severity).toBe('INFO');
    });

    it('should extract ruleKey correctly when diagnostic.code is an object, number, or undefined', async () => {
      const items: SonarDetailItem[] = [];
      const dispatcher = new AgentDispatcher();
      vi.spyOn(dispatcher, 'dispatchIssue').mockImplementation(async (item) => {
        items.push(item);
        return { ok: true, message: 'ok' };
      });

      const doc = {
        fileName: '/Users/dev/my-project/src/app.ts',
        uri: vscode.Uri.file('/Users/dev/my-project/src/app.ts'),
      } as vscode.TextDocument;

      const objDiag = new vscode.Diagnostic(new vscode.Range(0, 0, 0, 5), 'Object code issue');
      objDiag.code = {
        value: 'typescript:S1234',
        target: vscode.Uri.file('/rules/typescript/S1234'),
      };

      const numDiag = new vscode.Diagnostic(new vscode.Range(1, 0, 1, 5), 'Number code issue');
      numDiag.code = 404;

      const undefDiag = new vscode.Diagnostic(new vscode.Range(2, 0, 2, 5), 'No code issue');

      await dispatcher.dispatchDiagnostic(objDiag, doc);
      await dispatcher.dispatchDiagnostic(numDiag, doc);
      await dispatcher.dispatchDiagnostic(undefDiag, doc);

      expect(items[0].ruleKey).toBe('typescript:S1234');
      expect(items[0].id).toBe('typescript:S1234');
      expect(items[1].ruleKey).toBe('404');
      expect(items[1].id).toBe('404');
      expect(items[2].ruleKey).toBe('');
      expect(items[2].id).toBe('sonar-issue');
    });
  });
});

describe('AgentDispatcher - Copilot Dispatch Hardening', () => {
  const sampleItem: SonarDetailItem = {
    id: 'ISSUE-1',
    ruleKey: 'typescript:S123',
    message: 'Remove this unused variable.',
    component: 'my-project:src/index.ts',
    filePath: 'src/index.ts',
    line: 10,
    type: 'CODE_SMELL',
    severity: 'MAJOR',
    status: 'OPEN',
    tags: ['clean-code'],
    creationDate: '2026-09-13T10:00:00+0000',
  };

  function buildDispatcher(overrides?: ConstructorParameters<typeof AgentDispatcher>[0]) {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const mockNavigator = { openFileAtLine } as unknown as FileNavigator;
    const dispatcher = new AgentDispatcher({ fileNavigator: mockNavigator, ...overrides });
    return { dispatcher, openFileAtLine };
  }

  it('should prefill Copilot Chat via workbench.action.chat.open on the success path', async () => {
    const executedCommands: { cmd: string; args: unknown[] }[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      isExtensionInstalledFn: (id) => id === 'github.copilot-chat',
      clipboardWriteFn,
      executeCommandFn: async (cmd, ...args) => {
        executedCommands.push({ cmd, args });
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'copilot', sampleItem);

    expect(res.ok).toBe(true);
    expect(res.message).toBe('Dispatched to GitHub Copilot Chat.');
    expect(executedCommands).toContainEqual({
      cmd: 'workbench.action.chat.open',
      args: [{ query: 'prompt content' }],
    });
  });

  it('should actually write the prompt to the clipboard when the Copilot chat command fails', async () => {
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      clipboardWriteFn,
      executeCommandFn: async () => {
        throw new Error('command not found');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'copilot', sampleItem);

    expect(res.ok).toBe(true);
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(res.message).toBe('Prompt copied to clipboard (Copilot chat command unavailable).');
  });

  it('should report failure honestly when both Copilot chat and clipboard fail', async () => {
    const { dispatcher } = buildDispatcher({
      clipboardWriteFn: async () => {
        throw new Error('no clipboard in headless env');
      },
      executeCommandFn: async () => {
        throw new Error('command not found');
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'copilot', sampleItem);

    expect(res.ok).toBe(false);
    expect(res.message).toBe('Copilot chat unavailable and clipboard copy failed.');
  });
});

describe('AgentDispatcher - Five-Agent Routing Matrix', () => {
  const sampleItem: SonarDetailItem = {
    id: 'ISSUE-1',
    ruleKey: 'typescript:S123',
    message: 'Remove this unused variable.',
    component: 'my-project:src/index.ts',
    filePath: 'src/index.ts',
    line: 10,
    type: 'CODE_SMELL',
    severity: 'MAJOR',
    status: 'OPEN',
    tags: ['clean-code'],
    creationDate: '2026-09-13T10:00:00+0000',
  };

  function buildDispatcher(overrides?: ConstructorParameters<typeof AgentDispatcher>[0]) {
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const resolveFilePath = vi.fn().mockResolvedValue('/abs/path/src/index.ts');
    const mockNavigator = { openFileAtLine, resolveFilePath } as unknown as FileNavigator;
    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      readCodeSnippetFn: async () => null,
      fetchRuleFn: async (key) => ({ key, name: key, cleanDesc: 'clean rule desc' }),
      ...overrides,
    });
    return { dispatcher, openFileAtLine, resolveFilePath };
  }

  it('copilot: injects the prompt by prefilling Copilot Chat input', async () => {
    const executedCommands: { cmd: string; args: unknown[] }[] = [];
    const { dispatcher } = buildDispatcher({
      executeCommandFn: async (cmd, ...args) => {
        executedCommands.push({ cmd, args });
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'copilot', sampleItem);

    expect(res.ok).toBe(true);
    expect(executedCommands).toContainEqual({
      cmd: 'workbench.action.chat.open',
      args: [{ query: 'prompt content' }],
    });
  });

  it('antigravity: injects the prompt via sendToAgentPanelFn', async () => {
    let capturedOptions: unknown = null;
    const openFileAtLine = vi.fn().mockResolvedValue(true);
    const resolveFilePath = vi.fn().mockResolvedValue('/abs/path/src/index.ts');
    const mockNavigator = { openFileAtLine, resolveFilePath } as unknown as FileNavigator;
    const dispatcher = new AgentDispatcher({
      fileNavigator: mockNavigator,
      isAntigravityEnvFn: () => true,
      sendToAgentPanelFn: async (opts) => {
        capturedOptions = opts;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'antigravity', sampleItem);

    expect(res.ok).toBe(true);
    expect(res.message).toBe('Dispatched to Antigravity Chat.');
    expect((capturedOptions as { message: string }).message).toBe('prompt content');
    expect(openFileAtLine).toHaveBeenCalledWith('src/index.ts', 10);
  });

  it('codex: falls back to focus + clipboard when no extension API is exported', async () => {
    const executedCommands: string[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      isExtensionInstalledFn: (id) => id === 'openai.chatgpt',
      getExtensionFn: () => undefined,
      clipboardWriteFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'codex', sampleItem);

    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('chatgpt.openSidebar');
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(res.message).toBe('Prompt ready in clipboard for Codex Agent.');
  });

  it('claude-code: opens the chat and leaves the prompt in the clipboard', async () => {
    const executedCommands: string[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      isExtensionInstalledFn: (id) => id === 'anthropic.claude-code',
      clipboardWriteFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'claude-code', sampleItem);

    expect(res.ok).toBe(true);
    expect(executedCommands[0]).toBe('claude-vscode.focus');
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(res.message).toBe('Prompt ready in clipboard for Claude Code.');
  });

  it('cline: focuses the Cline view and leaves the prompt in the clipboard', async () => {
    const executedCommands: string[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      isExtensionInstalledFn: (id) => id === 'saoudrizwan.claude-dev',
      clipboardWriteFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const res = await dispatcher.dispatch('prompt content', 'cline', sampleItem);

    expect(res.ok).toBe(true);
    expect(executedCommands).toContain('claude-dev.focus');
    expect(clipboardWriteFn).toHaveBeenCalledWith('prompt content');
    expect(res.message).toContain('Cline');
  });

  it('assemblePrompt produces specialized prompts for COVERAGE and DUPLICATION', async () => {
    const { dispatcher } = buildDispatcher({
      readCodeSnippetFn: async () => ({
        snippet: '1 | console.log("hi");',
        startLine: 1,
        endLine: 1,
        language: 'javascript',
      }),
    });

    const coverageItem: SonarDetailItem = {
      id: 'c1',
      ruleKey: 'coverage:uncovered_lines',
      message: '10 uncovered lines (50% coverage)',
      component: 'comp:src/app.js',
      filePath: 'src/app.js',
      type: 'COVERAGE',
      severity: 'MAJOR',
      status: 'UNCOVERED',
    };
    const coveragePrompt = await dispatcher.assemblePrompt(coverageItem);
    expect(coveragePrompt).toContain('Please generate unit tests to improve test coverage');
    expect(coveragePrompt).toContain('10 uncovered lines (50% coverage)');

    const duplicationItem: SonarDetailItem = {
      id: 'd1',
      ruleKey: 'duplications:duplicated_code',
      message: '25% duplicated lines (3 duplicated blocks)',
      component: 'comp:src/app.js',
      filePath: 'src/app.js',
      type: 'DUPLICATION',
      severity: 'MAJOR',
      status: 'DUPLICATED',
    };
    const duplicationPrompt = await dispatcher.assemblePrompt(duplicationItem);
    expect(duplicationPrompt).toContain('Please refactor duplicated code in the following file');
    expect(duplicationPrompt).toContain('25% duplicated lines');
  });

  it('assembleBatchPrompt delegates to assemblePrompt when single item is provided', async () => {
    const { dispatcher } = buildDispatcher();
    const spy = vi.spyOn(dispatcher, 'assemblePrompt').mockResolvedValue('Single item prompt');
    const res = await dispatcher.assembleBatchPrompt([sampleItem]);
    expect(spy).toHaveBeenCalledWith(sampleItem);
    expect(res).toBe('Single item prompt');
  });

  it('detectLanguage maps various extensions accurately', () => {
    const { dispatcher } = buildDispatcher();
    const detect = (p: string) => (dispatcher as any).detectLanguage(p);
    expect(detect('file.ts')).toBe('typescript');
    expect(detect('file.tsx')).toBe('typescript');
    expect(detect('file.js')).toBe('javascript');
    expect(detect('file.jsx')).toBe('javascript');
    expect(detect('file.vue')).toBe('vue');
    expect(detect('file.html')).toBe('html');
    expect(detect('file.css')).toBe('css');
    expect(detect('file.py')).toBe('python');
    expect(detect('file.java')).toBe('java');
    expect(detect('file.go')).toBe('go');
    expect(detect('file.rs')).toBe('rust');
    expect(detect('file.unknown')).toBe('');
  });

  it('supports default options and environment variable detection for Antigravity', () => {
    const prevEnv = process.env.GEMINI_CLI;
    try {
      process.env.GEMINI_CLI = '1';
      const d = new AgentDispatcher();
      expect((d as any).isAntigravityEnvFn()).toBe(true);
    } finally {
      process.env.GEMINI_CLI = prevEnv;
    }
  });

  it('dispatchBatch routes to cline, continue, codex, and claude-code', async () => {
    const executedCommands: string[] = [];
    const clipboardWriteFn = vi.fn().mockResolvedValue(undefined);
    const { dispatcher } = buildDispatcher({
      isExtensionInstalledFn: () => true,
      clipboardWriteFn,
      executeCommandFn: async (cmd) => {
        executedCommands.push(cmd);
        return undefined;
      },
    });

    const resClaude = await dispatcher.dispatchBatch([sampleItem], {
      targetAgentId: 'claude-code',
    });
    expect(resClaude.ok).toBe(true);

    const resCline = await dispatcher.dispatchBatch([sampleItem], { targetAgentId: 'cline' });
    expect(resCline.ok).toBe(true);

    const resContinue = await dispatcher.dispatchBatch([sampleItem], { targetAgentId: 'continue' });
    expect(resContinue.ok).toBe(true);

    const resCodex = await dispatcher.dispatchBatch([sampleItem], { targetAgentId: 'codex' });
    expect(resCodex.ok).toBe(true);

    const resDefault = await dispatcher.dispatchBatch([sampleItem], { targetAgentId: 'clipboard' });
    expect(resDefault.ok).toBe(true);
  });

  it('reads local code snippets from disk and handles missing/erroring files and default env fallbacks', async () => {
    const fs = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const vscode = await import('vscode');

    const tmpFile = path.join(os.tmpdir(), `sonar-agent-snippet-${Date.now()}.ts`);
    await fs.writeFile(tmpFile, 'const a = 1;\nconst b = 2;\nconst c = 3;\n', 'utf-8');
    try {
      const dispatcher = new AgentDispatcher({
        fileNavigator: {
          resolveFilePath: async () => tmpFile,
        } as unknown as FileNavigator,
      });
      const snippet = await dispatcher.readCodeSnippet('src/tmp.ts', 2);
      expect(snippet).not.toBeNull();
      expect(snippet!.snippet).toContain('---> [ISSUE HERE] const b = 2;');
      expect(snippet!.language).toBe('typescript');

      // Missing file read throws -> returns null
      const badDispatcher = new AgentDispatcher({
        fileNavigator: {
          resolveFilePath: async () => `${tmpFile}.does-not-exist`,
        } as unknown as FileNavigator,
      });
      expect(await badDispatcher.readCodeSnippet('src/missing.ts', 1)).toBeNull();
    } finally {
      await fs.unlink(tmpFile).catch(() => {});
    }

    // Exercise default sendToAgentPanelFn, isExtensionInstalledFn, getExtensionFn, isAntigravityEnvFn
    const origExt = (vscode as any).antigravityExtensibility;
    const origGetExt = vscode.extensions.getExtension;
    const origAppName = vscode.env.appName;
    const prevEnv = {
      GEMINI_CLI: process.env.GEMINI_CLI,
      ANTIGRAVITY_IDE: process.env.ANTIGRAVITY_IDE,
      ANTIGRAVITY_AGENT: process.env.ANTIGRAVITY_AGENT,
    };
    try {
      const d = new AgentDispatcher();
      await expect((d as any).sendToAgentPanelFn({ message: 'hi' })).rejects.toThrow(
        /not available/,
      );
      (vscode as any).antigravityExtensibility = {
        sendToAgentPanel: vi.fn().mockResolvedValue(true),
      };
      expect(await (d as any).sendToAgentPanelFn({ message: 'hi' })).toBe(true);

      vi.spyOn(vscode.extensions, 'getExtension').mockImplementation(() => {
        throw new Error('ext fail');
      });
      expect((d as any).isExtensionInstalledFn('x.y')).toBe(false);
      expect((d as any).getExtensionFn('x.y')).toBeUndefined();

      delete process.env.GEMINI_CLI;
      delete process.env.ANTIGRAVITY_IDE;
      delete process.env.ANTIGRAVITY_AGENT;
      (vscode.env as any).appName = 'Visual Studio Code';
      expect((d as any).isAntigravityEnvFn()).toBe(false);

      (vscode.env as any).appName = 'Antigravity';
      expect((d as any).isAntigravityEnvFn()).toBe(true);
    } finally {
      (vscode as any).antigravityExtensibility = origExt;
      vscode.extensions.getExtension = origGetExt;
      (vscode.env as any).appName = origAppName;
      if (prevEnv.GEMINI_CLI !== undefined) process.env.GEMINI_CLI = prevEnv.GEMINI_CLI;
      if (prevEnv.ANTIGRAVITY_IDE !== undefined)
        process.env.ANTIGRAVITY_IDE = prevEnv.ANTIGRAVITY_IDE;
      if (prevEnv.ANTIGRAVITY_AGENT !== undefined)
        process.env.ANTIGRAVITY_AGENT = prevEnv.ANTIGRAVITY_AGENT;
    }
  });
});
