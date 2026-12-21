import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import * as vscode from 'vscode';
import { SonarClient, SonarCodePeriod, SonarDetailItem, SonarRuleDoc } from './SonarClient.js';
import { FileNavigator } from './FileNavigator.js';
import { ProjectDetector } from './ProjectDetector.js';
import { DemoData } from './DemoData.js';
import { TestFrameworkDetector } from './TestFrameworkDetector.js';
import { Logger } from './Logger.js';

export interface CodeSnippetContext {
  snippet: string;
  startLine: number;
  endLine: number;
  language: string;
}

export interface DispatchOptions {
  targetAgentId?: string;
  codePeriod?: SonarCodePeriod;
}

export interface AgentDispatcherOptions {
  fileNavigator?: FileNavigator;
  projectDetector?: ProjectDetector;
  sonarClientFactory?: (config: { serverUrl: string; token: string }) => SonarClient;
  fetchRuleFn?: (ruleKey: string) => Promise<SonarRuleDoc>;
  readCodeSnippetFn?: (filePath: string, line?: number) => Promise<CodeSnippetContext | null>;
  isExtensionInstalledFn?: (extensionId: string) => boolean;
  getExtensionFn?: (extensionId: string) => vscode.Extension<unknown> | undefined;
  isAntigravityEnvFn?: () => boolean;
  executeCommandFn?: (command: string, ...args: unknown[]) => Thenable<unknown> | Promise<unknown>;
  clipboardWriteFn?: (text: string) => Thenable<void> | Promise<void>;
  sendToAgentPanelFn?: (options: SendToAgentPanelOptions) => Thenable<unknown> | Promise<unknown>;
  getDefaultAgentFn?: () => string;
  testFrameworkDetector?: TestFrameworkDetector;
}

export interface SendToAgentPanelOptions {
  message?: string;
  files?: Array<{ uri: vscode.Uri; startLine?: number; endLine?: number }>;
  autoSend?: boolean;
}

export interface TargetAgent {
  id: string;
  name: string;
  description: string;
  focusCommand?: string;
}

function formatPromptHeader(
  title: string,
  item: SonarDetailItem,
  rule: SonarRuleDoc,
  options?: { isNewCode?: boolean; ruleHeading?: string; includeType?: boolean },
): string {
  let prompt = `${title}\n\n`;
  prompt += `### 📍 Location\n`;
  prompt += `- File: \`${item.filePath}\`\n`;
  prompt += `- Line: ${item.line || 'File level'}\n\n`;

  prompt += `### ⚠️ Issue Details\n`;
  prompt += `- Message: "${item.message}"\n`;
  if (options?.includeType) {
    prompt += `- Type: ${item.type} | Severity: ${item.severity}\n`;
  } else {
    prompt += `- Severity: ${item.severity}\n`;
  }
  if (options?.isNewCode) {
    prompt += `- Scope: New Code Period (Clean as You Code)\n`;
  }
  prompt += `- Sonar Rule: \`${rule.key}\` - ${rule.name}\n\n`;

  prompt += `### 📖 ${options?.ruleHeading ?? 'SonarQube Rule Details'}\n`;
  prompt += `${rule.cleanDesc}\n`;
  if (rule.recommendation) {
    prompt += `> Sonar Recommendation: ${rule.recommendation}\n`;
  }
  prompt += `\n`;

  return prompt;
}

function formatLocalSnippet(filePath: string, snippetContext: CodeSnippetContext | null): string {
  if (!snippetContext) {
    return '';
  }
  return `### 💻 Local Code Snippet (\`${filePath}\` L${snippetContext.startLine}-L${snippetContext.endLine})\n\`\`\`${snippetContext.language}\n${snippetContext.snippet}\n\`\`\`\n\n`;
}

export class AgentDispatcher {
  private readonly ruleCache = new Map<string, SonarRuleDoc>();
  private readonly fileNavigator: FileNavigator;
  private readonly projectDetector?: ProjectDetector;
  private readonly sonarClientFactory: (config: {
    serverUrl: string;
    token: string;
  }) => SonarClient;
  private readonly getDefaultAgentFn: () => string;
  private readonly fetchRuleFn?: (ruleKey: string) => Promise<SonarRuleDoc>;
  private readonly readCodeSnippetFn?: (
    filePath: string,
    line?: number,
  ) => Promise<CodeSnippetContext | null>;
  private readonly isExtensionInstalledFn: (extensionId: string) => boolean;
  private readonly getExtensionFn: (extensionId: string) => vscode.Extension<unknown> | undefined;
  private readonly isAntigravityEnvFn: () => boolean;
  private readonly executeCommandFn: (
    command: string,
    ...args: unknown[]
  ) => Thenable<unknown> | Promise<unknown>;
  private readonly clipboardWriteFn: (text: string) => Thenable<void> | Promise<void>;
  private readonly sendToAgentPanelFn: (
    options: SendToAgentPanelOptions,
  ) => Thenable<unknown> | Promise<unknown>;
  private readonly hasCustomSendToAgentPanel: boolean;
  private readonly testFrameworkDetector: TestFrameworkDetector;

  constructor(options?: AgentDispatcherOptions) {
    this.fileNavigator = options?.fileNavigator ?? new FileNavigator();
    this.projectDetector = options?.projectDetector;
    this.sonarClientFactory =
      options?.sonarClientFactory ??
      ((cfg) => new SonarClient({ serverUrl: cfg.serverUrl, token: cfg.token }));
    this.getDefaultAgentFn =
      options?.getDefaultAgentFn ??
      (() =>
        vscode.workspace.getConfiguration('sonarAgent').get<string>('defaultAgent', 'copilot'));
    this.fetchRuleFn = options?.fetchRuleFn;
    this.readCodeSnippetFn = options?.readCodeSnippetFn;
    this.testFrameworkDetector = options?.testFrameworkDetector ?? new TestFrameworkDetector();
    this.executeCommandFn =
      options?.executeCommandFn ??
      ((cmd: string, ...args: unknown[]) => vscode.commands.executeCommand(cmd, ...args));
    this.clipboardWriteFn =
      options?.clipboardWriteFn ?? ((text: string) => vscode.env.clipboard.writeText(text));
    this.hasCustomSendToAgentPanel = Boolean(options?.sendToAgentPanelFn);
    this.sendToAgentPanelFn =
      options?.sendToAgentPanelFn ??
      ((opts) => {
        const ext = (vscode as unknown as Record<string, unknown>).antigravityExtensibility as
          | { sendToAgentPanel?: (opts: SendToAgentPanelOptions) => Thenable<unknown> }
          | undefined;
        if (ext && typeof ext.sendToAgentPanel === 'function') {
          return ext.sendToAgentPanel(opts);
        }
        return Promise.reject(new Error('antigravityExtensibility.sendToAgentPanel not available'));
      });
    this.isExtensionInstalledFn =
      options?.isExtensionInstalledFn ??
      ((id: string) => {
        try {
          return !!vscode.extensions.getExtension(id);
        } catch {
          return false;
        }
      });
    this.getExtensionFn =
      options?.getExtensionFn ??
      ((id: string) => {
        try {
          return vscode.extensions.getExtension(id);
        } catch {
          return undefined;
        }
      });
    this.isAntigravityEnvFn =
      options?.isAntigravityEnvFn ??
      (() => {
        try {
          const appName = vscode.env.appName || '';
          if (appName.toLowerCase().includes('antigravity')) {
            return true;
          }
          if (
            process.env.GEMINI_CLI ||
            process.env.ANTIGRAVITY_IDE ||
            process.env.ANTIGRAVITY_AGENT
          ) {
            return true;
          }
          return false;
        } catch {
          return false;
        }
      });
  }

  getAvailableAgents(): TargetAgent[] {
    const agents: TargetAgent[] = [];

    // 1. GitHub Copilot
    if (
      this.isExtensionInstalledFn('github.copilot') ||
      this.isExtensionInstalledFn('github.copilot-chat')
    ) {
      agents.push({
        id: 'copilot',
        name: 'GitHub Copilot',
        description: 'VS Code Copilot Chat',
        focusCommand: 'workbench.action.chat.open',
      });
    }

    // 2. Antigravity Agent
    if (
      this.isAntigravityEnvFn() ||
      this.isExtensionInstalledFn('google.google-antigravity') ||
      this.isExtensionInstalledFn('google.antigravity') ||
      this.isExtensionInstalledFn('google.gemini')
    ) {
      agents.push({
        id: 'antigravity',
        name: 'Antigravity Agent',
        description: 'DeepMind Antigravity Agent',
        focusCommand: 'antigravity.panel.focus',
      });
    }

    // 3. Extensions with direct single-extension detection
    const extensionAgents: Array<{ extensionId: string; agent: TargetAgent }> = [
      {
        extensionId: 'anthropic.claude-code',
        agent: {
          id: 'claude-code',
          name: 'Claude Code',
          description: 'Anthropic Claude Code for VS Code',
          focusCommand: 'claude-vscode.editor.openLast',
        },
      },
      {
        extensionId: 'saoudrizwan.claude-dev',
        agent: {
          id: 'cline',
          name: 'Cline',
          description: 'Autonomous AI coding agent',
          focusCommand: 'claude-dev.focus',
        },
      },
      {
        extensionId: 'rooveterinaryinc.roo-cline',
        agent: {
          id: 'roo-code',
          name: 'Roo Code',
          description: 'Roo Code coding agent',
          focusCommand: 'roo-cline.focus',
        },
      },
      {
        extensionId: 'continue.continue',
        agent: {
          id: 'continue',
          name: 'Continue',
          description: 'Continue open-source AI assistant',
          focusCommand: 'continue.focusContinueInputView',
        },
      },
    ];

    for (const { extensionId, agent } of extensionAgents) {
      if (this.isExtensionInstalledFn(extensionId)) {
        agents.push(agent);
      }
    }

    // 6. Codex
    if (
      this.isExtensionInstalledFn('openai.chatgpt') ||
      this.isExtensionInstalledFn('openai.openai-chatgpt') ||
      this.isExtensionInstalledFn('codex.codex')
    ) {
      agents.push({
        id: 'codex',
        name: 'Codex Agent',
        description: 'OpenAI Codex AI Assistant',
        focusCommand: 'chatgpt.openSidebar',
      });
    }

    // Universal Fallback: Clipboard Only
    agents.push({
      id: 'clipboard',
      name: 'Clipboard Only',
      description: 'Copy prompt to clipboard',
    });

    return agents;
  }

  async getRule(ruleKey: string): Promise<SonarRuleDoc> {
    if (this.ruleCache.has(ruleKey)) {
      return this.ruleCache.get(ruleKey)!;
    }

    let doc: SonarRuleDoc | undefined;
    if (this.fetchRuleFn) {
      doc = await this.fetchRuleFn(ruleKey);
    } else if (this.projectDetector) {
      try {
        const config = await this.projectDetector.getConfig();
        const token = await this.projectDetector.getToken();
        if (config.serverUrl && token) {
          const client = this.sonarClientFactory({ serverUrl: config.serverUrl, token });
          doc = await client.getEnrichedRule(ruleKey);
        }
      } catch {
        // Fall back to basic placeholder if rule enrichment fails
      }
    }

    doc ??= DemoData.getRuleDoc(ruleKey);
    doc ??= {
      key: ruleKey,
      name: ruleKey,
      cleanDesc: 'Adhere to SonarQube quality standard for this rule.',
    };

    this.ruleCache.set(ruleKey, doc);
    return doc;
  }

  private detectLanguage(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    switch (ext) {
      case '.ts':
      case '.tsx':
        return 'typescript';
      case '.js':
      case '.jsx':
        return 'javascript';
      case '.vue':
        return 'vue';
      case '.html':
        return 'html';
      case '.css':
        return 'css';
      case '.py':
        return 'python';
      case '.java':
        return 'java';
      case '.go':
        return 'go';
      case '.rs':
        return 'rust';
      default:
        return '';
    }
  }

  async readCodeSnippet(filePath: string, line?: number): Promise<CodeSnippetContext | null> {
    if (this.readCodeSnippetFn) {
      return this.readCodeSnippetFn(filePath, line);
    }

    const resolvedPath = await this.fileNavigator.resolveFilePath(filePath);
    if (!resolvedPath) {
      return null;
    }

    try {
      const content = await fs.readFile(resolvedPath, 'utf-8');
      const lines = content.split(/\r?\n/);
      const total = lines.length;

      const targetLine = line !== undefined && line > 0 ? line : 1;
      const startLine = Math.max(1, targetLine - 10);
      const endLine = Math.min(total, targetLine + 10);

      const snippetLines: string[] = [];
      for (let i = startLine; i <= endLine; i++) {
        const lineContent = lines[i - 1];
        const marker = i === targetLine ? ' ---> [ISSUE HERE] ' : '      ';
        snippetLines.push(`${i.toString().padStart(4, ' ')} |${marker}${lineContent}`);
      }

      return {
        snippet: snippetLines.join('\n'),
        startLine,
        endLine,
        language: this.detectLanguage(filePath),
      };
    } catch {
      return null;
    }
  }

  /**
   * Assembles an enriched Fix Prompt for a single issue.
   */
  async assemblePrompt(item: SonarDetailItem, options?: DispatchOptions): Promise<string> {
    const isNewCode = options?.codePeriod === 'new' || item.inNewCodePeriod === true;
    const snippetContext = await this.readCodeSnippet(item.filePath, item.line);

    if (item.type === 'COVERAGE') {
      const framework = await this.testFrameworkDetector.detectFramework(item.filePath);
      let prompt = `@workspace Please generate unit tests to improve test coverage for the following file:\n\n`;
      prompt += `### 📍 Target File\n`;
      prompt += `- File: \`${item.filePath}\`\n`;
      prompt += `- Coverage Status: ${item.message}\n`;
      if (isNewCode) {
        prompt += `- Scope: New Code Period (Clean as You Code)\n`;
      }
      prompt += `\n`;

      prompt += `### 🛠️ Detected Test Framework\n`;
      prompt += `- Framework: ${framework.name}\n`;
      prompt += `- Runner Command: \`${framework.runnerCommand}\`\n`;
      prompt += `- File Convention: \`${framework.fileNamingConvention}\`\n`;
      prompt += `- Mocking: ${framework.mockingConventions}\n`;
      prompt += `- Assertions: ${framework.assertionSyntax}\n\n`;

      if (snippetContext) {
        prompt += `### 💻 Target Code Snippet (\`${item.filePath}\`)\n`;
        prompt += `\`\`\`${snippetContext.language}\n${snippetContext.snippet}\n\`\`\`\n\n`;
      }

      prompt += `### 🎯 Instructions for Agent\n`;
      prompt += `1. Analyze the uncovered functions, branches, and edge cases in \`${item.filePath}\`.\n`;
      prompt += `2. Generate a comprehensive unit test suite adhering to ${framework.name} idioms.\n`;
      prompt += `3. ${framework.mockingConventions}\n`;
      prompt += `4. Target at least 80%+ branch and statement coverage.\n`;
      prompt += `5. Provide the complete runnable test file code with clear descriptions.\n`;
      return prompt;
    }

    if (item.type === 'DUPLICATION') {
      let prompt = `@workspace Please refactor duplicated code in the following file:\n\n`;
      prompt += `### 📍 Target File\n`;
      prompt += `- File: \`${item.filePath}\`\n`;
      prompt += `- Status: ${item.message}\n`;
      if (isNewCode) {
        prompt += `- Scope: New Code Period (Clean as You Code)\n`;
      }
      prompt += `\n`;

      if (snippetContext) {
        prompt += `### 💻 Local Code Snippet (\`${item.filePath}\`)\n`;
        prompt += `\`\`\`${snippetContext.language}\n${snippetContext.snippet}\n\`\`\`\n\n`;
      }

      prompt += `### 🎯 Instructions for Agent\n`;
      prompt += `1. Identify repeated/duplicated code blocks in \`${item.filePath}\`.\n`;
      prompt += `2. Extract repeated logic into a helper function, shared method, or reusable module.\n`;
      prompt += `3. Ensure existing behavior, inputs, and outputs remain intact without regressions.\n`;
      return prompt;
    }

    const rule = await this.getRule(item.ruleKey);
    let prompt = formatPromptHeader(
      '@workspace Please fix the following SonarQube issue:',
      item,
      rule,
      {
        isNewCode,
        includeType: true,
        ruleHeading: 'SonarQube Rule Details',
      },
    );
    prompt += formatLocalSnippet(item.filePath, snippetContext);

    prompt += `### 🎯 Instructions for Agent\n`;
    prompt += `1. Fix the issue according to the SonarQube rule without breaking existing functionality.\n`;
    prompt += `2. Maintain consistent code style with the existing codebase.\n`;
    prompt += `3. Provide the complete fixed code and concisely explain the changes.\n`;

    return prompt;
  }

  /**
   * Assembles a batch Fix Prompt grouping multiple issues by file.
   */
  async assembleBatchPrompt(items: SonarDetailItem[], options?: DispatchOptions): Promise<string> {
    if (items.length === 1) {
      return options ? this.assemblePrompt(items[0], options) : this.assemblePrompt(items[0]);
    }

    const isNewCode =
      options?.codePeriod === 'new' ||
      (items.length > 0 && items.every((i) => i.inNewCodePeriod === true));

    let prompt = isNewCode
      ? `@workspace Please fix the following ${items.length} SonarQube issues (New Code Period - Clean as You Code):\n\n`
      : `@workspace Please fix the following ${items.length} SonarQube issues:\n\n`;

    const fileGroups = new Map<string, SonarDetailItem[]>();
    for (const item of items) {
      const group = fileGroups.get(item.filePath) || [];
      group.push(item);
      fileGroups.set(item.filePath, group);
    }

    const enrichedGroups = await Promise.all(
      Array.from(fileGroups.entries()).map(async ([filePath, fileItems]) => {
        const enrichedItems = await Promise.all(
          fileItems.map(async (item) => {
            const rule = await this.getRule(item.ruleKey);
            const snippetContext = await this.readCodeSnippet(item.filePath, item.line);
            return { item, rule, snippetContext };
          }),
        );
        return { filePath, enrichedItems };
      }),
    );

    for (const { filePath, enrichedItems } of enrichedGroups) {
      prompt += `## 📁 File: \`${filePath}\` (${enrichedItems.length} issues)\n\n`;

      for (let idx = 0; idx < enrichedItems.length; idx++) {
        const { item, rule, snippetContext } = enrichedItems[idx];

        prompt += `### Issue #${idx + 1}: Line ${item.line || 'File level'} [${item.severity}] ${rule.name}\n`;
        prompt += `- Message: "${item.message}"\n`;
        if (item.inNewCodePeriod === true || options?.codePeriod === 'new') {
          prompt += `- Scope: New Code Period\n`;
        }
        prompt += `- Rule: \`${rule.key}\`\n`;
        prompt += `- Guidance: ${rule.cleanDesc}\n`;

        if (snippetContext) {
          prompt += `\`\`\`${snippetContext.language}\n${snippetContext.snippet}\n\`\`\`\n`;
        }
        prompt += `\n`;
      }
    }

    prompt += `### 🎯 Instructions for Agent\n`;
    prompt += `1. Fix all listed issues sequentially per file.\n`;
    prompt += `2. Preserve existing behavior and do not break other functionality.\n`;
    prompt += `3. Explain the applied fixes concisely.\n`;

    return prompt;
  }

  private async dispatchCopilot(prompt: string): Promise<{ ok: boolean; message: string }> {
    try {
      await this.executeCommandFn('workbench.action.chat.open', {
        query: prompt,
      });
      vscode.window.showInformationMessage('Dispatched Fix Prompt to GitHub Copilot Chat!');
      return { ok: true, message: 'Dispatched to GitHub Copilot Chat.' };
    } catch {
      // Copilot Chat command unavailable — fall through to the clipboard fallback.
    }

    try {
      await this.clipboardWriteFn(prompt);
    } catch {
      vscode.window.showErrorMessage(
        'Could not open Copilot Chat and failed to copy the prompt to the clipboard.',
      );
      return { ok: false, message: 'Copilot chat unavailable and clipboard copy failed.' };
    }

    vscode.window.showInformationMessage(
      'Copilot Chat unavailable — prompt copied to clipboard. Paste it into GitHub Copilot Chat.',
    );
    return { ok: true, message: 'Prompt copied to clipboard (Copilot chat command unavailable).' };
  }

  private async collectAntigravityFiles(
    items: SonarDetailItem[],
  ): Promise<Array<{ uri: vscode.Uri; startLine?: number; endLine?: number }>> {
    const files: Array<{ uri: vscode.Uri; startLine?: number; endLine?: number }> = [];
    const seenUris = new Set<string>();

    const resolvedEntries = await Promise.all(
      items.map(async (it) => {
        if (!it.filePath) {
          return null;
        }
        const resolvedPath = await this.fileNavigator.resolveFilePath(it.filePath);
        return resolvedPath ? { it, resolvedPath } : null;
      }),
    );

    for (const entry of resolvedEntries) {
      if (!entry) {
        continue;
      }
      const { it, resolvedPath } = entry;
      if (!seenUris.has(resolvedPath)) {
        seenUris.add(resolvedPath);
        const line = it.line && it.line > 0 ? it.line - 1 : 0;
        files.push({
          uri: vscode.Uri.file(resolvedPath),
          startLine: line,
          endLine: line,
        });
      }
    }
    return files;
  }

  private async tryAttachActiveFileToAntigravity(hasItem: boolean): Promise<boolean> {
    if (!hasItem) {
      return false;
    }
    try {
      await this.executeCommandFn('antigravity.addFileToChat');
      Logger.info('[AgentDispatcher] Attached active file via antigravity.addFileToChat.');
      return true;
    } catch (err) {
      Logger.debug(
        `[AgentDispatcher] antigravity.addFileToChat failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  private async dispatchAntigravity(
    prompt: string,
    item?: SonarDetailItem,
    allItems?: SonarDetailItem[],
  ): Promise<{ ok: boolean; message: string }> {
    let itemsToProcess: SonarDetailItem[] = [];
    if (allItems && allItems.length > 0) {
      itemsToProcess = allItems;
    } else if (item) {
      itemsToProcess = [item];
    }

    // Preserve explicit sendToAgentPanelFn seam (e.g. injected integrations/tests).
    if (this.hasCustomSendToAgentPanel) {
      try {
        const files = await this.collectAntigravityFiles(itemsToProcess);
        const result = await this.sendToAgentPanelFn({
          message: prompt,
          files: files.length > 0 ? files : undefined,
          autoSend: false,
        });
        if (result !== false) {
          vscode.window.showInformationMessage('Dispatched Fix Prompt to Antigravity Chat!');
          return { ok: true, message: 'Dispatched to Antigravity Chat.' };
        }
      } catch (err) {
        Logger.warn(
          `[AgentDispatcher] sendToAgentPanelFn failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Antigravity 1.14.0's internal sendToAgentPanel/sendPromptToAgentPanel APIs
    // resolve silently without attaching the prompt to chat. Attach the active file
    // when available, focus the panel, and try antigravity.addContext(prompt) which
    // was previously shadowed by sendToAgentPanel returning early.
    const fileAttached = await this.tryAttachActiveFileToAntigravity(Boolean(item?.filePath));

    let contextAdded = false;
    try {
      const ctxResult = await this.executeCommandFn('antigravity.addContext', prompt);
      contextAdded = true;
      Logger.info(
        `[AgentDispatcher] antigravity.addContext resolved (result=${ctxResult === undefined ? 'undefined' : JSON.stringify(ctxResult)}).`,
      );
    } catch (err) {
      Logger.warn(
        `[AgentDispatcher] antigravity.addContext failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const antigravityViewCommands = [
      'antigravity.panel.focus',
      'antigravity.toggleChatFocus',
      'antigravity.openChatView',
      'workbench.view.extension.antigravity-sidebar',
      'google-antigravity.openChatView',
      'antigravity.focus',
    ];
    for (const cmd of antigravityViewCommands) {
      try {
        await this.executeCommandFn(cmd);
        Logger.info(`[AgentDispatcher] Opened Antigravity view via "${cmd}".`);
        if (fileAttached && contextAdded) {
          vscode.window.showInformationMessage(
            'File & Fix Prompt sent to Antigravity Chat! (Also copied to clipboard.)',
          );
          return {
            ok: true,
            message: 'File attached to Antigravity Chat and prompt ready in clipboard.',
          };
        }
        if (fileAttached) {
          vscode.window.showInformationMessage(
            'File attached to Antigravity Chat & Fix Prompt copied to clipboard! Press Cmd+V / Ctrl+V to paste.',
          );
          return {
            ok: true,
            message: 'File attached to Antigravity Chat and prompt ready in clipboard.',
          };
        }
        vscode.window.showInformationMessage(
          'Antigravity Chat opened & prompt copied to clipboard! Press Cmd+V / Ctrl+V to paste.',
        );
        return { ok: true, message: 'Chat opened and prompt ready in clipboard.' };
      } catch (err) {
        Logger.debug(
          `[AgentDispatcher] View command "${cmd}" failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (fileAttached) {
      vscode.window.showInformationMessage(
        'File attached to Antigravity Chat & Fix Prompt copied to clipboard! Press Cmd+V / Ctrl+V to paste.',
      );
      return {
        ok: true,
        message: 'File attached to Antigravity Chat and prompt ready in clipboard.',
      };
    }

    Logger.warn('[AgentDispatcher] All Antigravity commands failed; clipboard fallback only.');
    vscode.window.showInformationMessage(
      'Fix Prompt copied to clipboard for Antigravity Agent! Paste it into your agent chat.',
    );
    return { ok: true, message: 'Prompt ready in clipboard for Antigravity Agent.' };
  }

  private async dispatchCodex(prompt: string): Promise<{ ok: boolean; message: string }> {
    const codexExt = this.findCodexExtension();
    if (codexExt) {
      await this.activateExtension(codexExt);
      const dispatched = await this.tryCodexApiDispatch(codexExt, prompt);
      if (dispatched) {
        return dispatched;
      }
    }

    await this.focusCodexChat();

    // Tier 3: Clipboard fallback
    vscode.window.showInformationMessage(
      'Fix Prompt copied to clipboard for Codex Agent! Press Cmd+V / Ctrl+V to paste.',
    );
    return { ok: true, message: 'Prompt ready in clipboard for Codex Agent.' };
  }

  private findCodexExtension(): vscode.Extension<unknown> | undefined {
    const candidateExtensionIds = ['openai.chatgpt', 'openai.openai-chatgpt', 'codex.codex'];
    for (const id of candidateExtensionIds) {
      const ext = this.getExtensionFn(id);
      if (ext) {
        return ext;
      }
    }
    return undefined;
  }

  private async activateExtension(ext: vscode.Extension<unknown>): Promise<void> {
    if (!ext.isActive) {
      try {
        await ext.activate();
      } catch {
        // Continue if activation fails
      }
    }
  }

  private async tryExecuteFirstCommand(commands: string[]): Promise<boolean> {
    for (const cmd of commands) {
      try {
        await this.executeCommandFn(cmd);
        return true;
      } catch {
        // continue trying next command
      }
    }
    return false;
  }

  private async tryCodexApiDispatch(
    codexExt: vscode.Extension<unknown>,
    prompt: string,
  ): Promise<{ ok: boolean; message: string } | undefined> {
    const api = codexExt.exports as
      | {
          sendMessage?: (options: { text: string; prompt?: string }) => unknown;
          sendPrompt?: (prompt: string) => unknown;
        }
      | undefined;

    if (!api) {
      return undefined;
    }

    try {
      if (typeof api.sendMessage === 'function') {
        await api.sendMessage({ text: prompt, prompt });
      } else if (typeof api.sendPrompt === 'function') {
        await api.sendPrompt(prompt);
      } else {
        return undefined;
      }
      vscode.window.showInformationMessage('Dispatched Fix Prompt to Codex!');
      return { ok: true, message: 'Dispatched to Codex via API.' };
    } catch {
      return undefined;
    }
  }

  private async focusCodexChat(): Promise<void> {
    await this.tryExecuteFirstCommand(['chatgpt.openSidebar', 'chatgpt.focus', 'codex.chat.focus']);
  }

  /**
   * Best-effort dispatch to Claude Code. The Claude Code extension exposes no
   * public API for injecting a prompt (its contributed commands only open or
   * focus the chat), so this opens/focuses the chat and relies on the prompt
   * already copied to the clipboard. The toast is explicit about the manual
   * paste step.
   */
  private async dispatchClaudeCode(): Promise<{ ok: boolean; message: string }> {
    await this.tryExecuteFirstCommand([
      'claude-vscode.focus',
      'claude-vscode.editor.open',
      'claude-vscode.sidebar.open',
      'claude-vscode.editor.openLast',
    ]);

    vscode.window.showInformationMessage(
      'Fix Prompt copied to clipboard for Claude Code! Press Cmd+V / Ctrl+V to paste it into the Claude Code chat.',
    );
    return { ok: true, message: 'Prompt ready in clipboard for Claude Code.' };
  }

  private async focusTargetAgent(targetAgentId: string, matchedAgent?: TargetAgent): Promise<void> {
    if (targetAgentId === 'codex') {
      await this.tryExecuteFirstCommand(['chatgpt.openSidebar', 'chatgpt.focus']);
    } else if (matchedAgent?.focusCommand) {
      try {
        await this.executeCommandFn(matchedAgent.focusCommand);
      } catch {
        // focus command failed or not registered, proceed to clipboard notice
      }
    }
  }

  /**
   * Dispatches the assembled prompt to the specified Target Agent or clipboard.
   */
  async dispatch(
    prompt: string,
    targetAgentId: string,
    item?: SonarDetailItem,
    allItems?: SonarDetailItem[],
  ): Promise<{ ok: boolean; message: string }> {
    try {
      await this.clipboardWriteFn(prompt);
    } catch {
      // ignore clipboard error in headless test environments
    }

    if (item?.line) {
      await this.fileNavigator.openFileAtLine(item.filePath, item.line);
    }

    if (targetAgentId === 'copilot') {
      return this.dispatchCopilot(prompt);
    }

    if (targetAgentId === 'antigravity') {
      return this.dispatchAntigravity(prompt, item, allItems);
    }

    if (targetAgentId === 'claude-code') {
      return this.dispatchClaudeCode();
    }

    if (targetAgentId === 'codex') {
      return this.dispatchCodex(prompt);
    }

    const matchedAgent = this.getAvailableAgents().find((a) => a.id === targetAgentId);
    const fallbackNames: Record<string, string> = {
      'claude-code': 'Claude Code',
      cline: 'Cline',
      'roo-code': 'Roo Code',
      continue: 'Continue',
      codex: 'Codex Agent',
    };
    const agentName = matchedAgent?.name ?? fallbackNames[targetAgentId] ?? 'Clipboard';

    await this.focusTargetAgent(targetAgentId, matchedAgent);

    if (targetAgentId === 'clipboard') {
      vscode.window.showInformationMessage('Fix Prompt copied to clipboard!');
      return { ok: true, message: 'Prompt ready in clipboard.' };
    }

    vscode.window.showInformationMessage(
      `Fix Prompt copied to clipboard for ${agentName}! Paste it into your agent chat.`,
    );

    return { ok: true, message: `Prompt ready in clipboard for ${agentName}.` };
  }

  /**
   * Resolves target agent using requested ID or active configuration fallback.
   */
  resolveTargetAgent(requestedAgentId?: string): Promise<string> {
    const available = this.getAvailableAgents();
    if (requestedAgentId && available.some((a) => a.id === requestedAgentId)) {
      return Promise.resolve(requestedAgentId);
    }
    if (requestedAgentId === 'clipboard') {
      return Promise.resolve('clipboard');
    }
    const defaultAgent = this.getDefaultAgentFn();
    if (defaultAgent && available.some((a) => a.id === defaultAgent)) {
      return Promise.resolve(defaultAgent);
    }
    return Promise.resolve(available[0]?.id || 'clipboard');
  }

  /**
   * Dispatches a single SonarQube issue to the resolved or specified Target Agent.
   */
  async dispatchIssue(
    item: SonarDetailItem,
    options?: DispatchOptions,
  ): Promise<{ ok: boolean; message: string }> {
    const targetAgentId = await this.resolveTargetAgent(options?.targetAgentId);
    const prompt = await this.assemblePrompt(item, options);
    return this.dispatch(prompt, targetAgentId, item);
  }

  /**
   * Dispatches a batch of SonarQube issues to the resolved or specified Target Agent.
   */
  async dispatchBatch(
    items: SonarDetailItem[],
    options?: DispatchOptions,
  ): Promise<{ ok: boolean; message: string }> {
    if (!items || items.length === 0) {
      return { ok: false, message: 'No items to dispatch.' };
    }
    const targetAgentId = await this.resolveTargetAgent(options?.targetAgentId);
    const prompt = await this.assembleBatchPrompt(items, options);
    return this.dispatch(prompt, targetAgentId, items[0], items);
  }

  /**
   * Maps an editor diagnostic to a SonarDetailItem representation.
   */
  mapDiagnosticToItem(
    diagnostic: vscode.Diagnostic,
    document: vscode.TextDocument,
  ): SonarDetailItem {
    let severity: SonarDetailItem['severity'] = 'MAJOR';
    if (diagnostic.severity === vscode.DiagnosticSeverity.Error) {
      severity = 'CRITICAL';
    } else if (diagnostic.severity === vscode.DiagnosticSeverity.Information) {
      severity = 'MINOR';
    } else if (diagnostic.severity === vscode.DiagnosticSeverity.Hint) {
      severity = 'INFO';
    }

    const relativePath = vscode.workspace.asRelativePath
      ? vscode.workspace.asRelativePath(document.uri)
      : document.fileName;

    let codeVal = '';
    const code = diagnostic.code;
    if (typeof code === 'string') {
      codeVal = code;
    } else if (typeof code === 'number') {
      codeVal = String(code);
    } else if (typeof code === 'object' && code !== null) {
      codeVal = code.value !== undefined && code.value !== null ? String(code.value) : '';
    }

    return {
      id: codeVal || 'sonar-issue',
      ruleKey: codeVal,
      message: diagnostic.message,
      component: relativePath,
      filePath: relativePath,
      line: diagnostic.range.start.line + 1,
      severity,
      type: 'CODE_SMELL',
      status: 'OPEN',
      tags: [],
      creationDate: new Date().toISOString(),
    };
  }

  /**
   * Assembles an educational Sonar Explain Prompt for an issue.
   */
  async assembleExplainPrompt(item: SonarDetailItem): Promise<string> {
    const snippetContext = await this.readCodeSnippet(item.filePath, item.line);
    const rule = await this.getRule(item.ruleKey);

    let prompt = formatPromptHeader(
      '@workspace Please explain the following SonarQube rule and issue in simple, beginner-friendly terms:',
      item,
      rule,
      { ruleHeading: 'SonarQube Rule Context' },
    );
    prompt += formatLocalSnippet(item.filePath, snippetContext);

    prompt += `### 🎯 Instructions for Agent\n`;
    prompt += `1. Explain why this pattern is problematic and what risks or bugs it can cause in plain, beginner-friendly terms.\n`;
    prompt += `2. Break down why Sonar flagged this specific line.\n`;
    prompt += `3. Provide clean refactoring patterns with before-and-after code examples.\n`;
    prompt += `4. Suggest best practices to avoid similar issues in the future.\n`;

    return prompt;
  }

  /**
   * Dispatches an educational Sonar Explain prompt for an issue.
   */
  async dispatchExplain(
    item: SonarDetailItem,
    options?: DispatchOptions,
  ): Promise<{ ok: boolean; message: string }> {
    const targetAgentId = await this.resolveTargetAgent(options?.targetAgentId);
    const prompt = await this.assembleExplainPrompt(item);
    return this.dispatch(prompt, targetAgentId, item);
  }

  /**
   * Dispatches an educational Sonar Explain prompt for an editor diagnostic.
   */
  async dispatchDiagnosticExplain(
    diagnostic: vscode.Diagnostic,
    document: vscode.TextDocument,
    options?: DispatchOptions,
  ): Promise<{ ok: boolean; message: string }> {
    const item = this.mapDiagnosticToItem(diagnostic, document);
    return this.dispatchExplain(item, options);
  }

  /**
   * Dispatches an editor diagnostic (e.g. from SonarLint / CodeAction) to the Target Agent.
   */
  async dispatchDiagnostic(
    diagnostic: vscode.Diagnostic,
    document: vscode.TextDocument,
    options?: DispatchOptions,
  ): Promise<{ ok: boolean; message: string }> {
    const item = this.mapDiagnosticToItem(diagnostic, document);
    return this.dispatchIssue(item, options);
  }
}
