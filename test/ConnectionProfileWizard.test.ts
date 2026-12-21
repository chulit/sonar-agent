import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { ConnectionProfileWizard } from '../src/modules/ConnectionProfileWizard.js';
import { ProjectDetector } from '../src/modules/ProjectDetector.js';
import { Logger } from '../src/modules/Logger.js';

describe('ConnectionProfileWizard', () => {
  let mockProjectDetector: any;
  let mockConfig: any;
  let mockToken: string | undefined;
  let onConfigChangedMock: any;
  let wizard: ConnectionProfileWizard;

  beforeEach(() => {
    vi.clearAllMocks();

    mockConfig = {
      serverUrl: 'http://localhost:9000',
      projectKey: 'org.sample:project',
      hasToken: true,
    };
    mockToken = 'sqp_valid_token_123';
    onConfigChangedMock = vi.fn();

    mockProjectDetector = {
      getConfig: vi.fn(async () => ({ ...mockConfig })),
      getToken: vi.fn(async () => mockToken),
      setServerUrl: vi.fn(async (url: string) => {
        mockConfig.serverUrl = url;
      }),
      setToken: vi.fn(async (token: string) => {
        mockToken = token;
        mockConfig.hasToken = true;
      }),
      deleteToken: vi.fn(async () => {
        mockToken = undefined;
        mockConfig.hasToken = false;
      }),
      setProjectKey: vi.fn(async (key: string) => {
        mockConfig.projectKey = key;
      }),
      listProfiles: vi.fn(async () => [
        { id: 'p1', name: 'Profile 1', serverUrl: 'http://sonar1:9000', projectKey: 'proj-1' },
        { id: 'p2', name: 'Profile 2', serverUrl: 'http://sonar2:9000', projectKey: 'proj-2' },
      ]),
      activateProfile: vi.fn(async (_id: string) => {}),
      renameProfile: vi.fn(async (_id: string, _name: string) => {}),
      deleteProfile: vi.fn(async (_id: string) => {}),
      createProfile: vi.fn(async (profile: any) => ({ ...profile, id: 'new-profile-id' })),
      getCreationSuggestion: vi.fn(async () => ({
        serverUrl: 'http://localhost:9000',
        projectKey: 'suggested-project',
        hasPlaintextCredentials: true,
      })),
    };

    wizard = new ConnectionProfileWizard({
      projectDetector: mockProjectDetector as unknown as ProjectDetector,
      onConfigChanged: onConfigChangedMock,
    });
  });

  describe('validateServerUrlInput', () => {
    it('should validate URLs properly', () => {
      expect(wizard.validateServerUrlInput('')).toBe('Server URL is required');
      expect(wizard.validateServerUrlInput('ftp://sonar.com')).toBe(
        'Server URL must start with http:// or https://',
      );
      expect(wizard.validateServerUrlInput('http://')).toBe('Please enter a valid URL');
      expect(wizard.validateServerUrlInput('http://localhost:9000')).toBeNull();
      expect(wizard.validateServerUrlInput('https://sonarcloud.io')).toBeNull();
    });
  });

  describe('promptConfigureConnection', () => {
    it('should show quickpick with configuration options', async () => {
      let capturedItems: any[] = [];
      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => {
        capturedItems = items;
        return undefined;
      });

      await wizard.promptConfigureConnection();

      expect(vscode.window.showQuickPick).toHaveBeenCalled();
      expect(capturedItems.length).toBeGreaterThanOrEqual(5);
      expect(capturedItems[0].label).toContain('Update Server URL & Token');
      expect(capturedItems[0].description).toBe('Connected');
    });

    it('should execute disconnect command on disconnect action', async () => {
      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => {
        return items.find((i: any) => i.action === 'disconnect');
      });
      const executeCommandSpy = vi
        .spyOn(vscode.commands, 'executeCommand')
        .mockResolvedValue(undefined);

      await wizard.promptConfigureConnection();

      expect(executeCommandSpy).toHaveBeenCalledWith('sonarAgent.resetConnection');
    });

    it('should execute openSettings on openSettings action', async () => {
      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => {
        return items.find((i: any) => i.action === 'openSettings');
      });
      const executeCommandSpy = vi
        .spyOn(vscode.commands, 'executeCommand')
        .mockResolvedValue(undefined);

      await wizard.promptConfigureConnection();

      expect(executeCommandSpy).toHaveBeenCalledWith(
        'workbench.action.openSettings',
        '@ext:chulit.sonar-agent',
      );
    });
  });

  describe('promptProjectSelection', () => {
    it('should warn if serverUrl or token is not configured', async () => {
      mockConfig.serverUrl = undefined;
      const warnSpy = vi.spyOn(vscode.window, 'showWarningMessage').mockResolvedValue(undefined);

      await wizard.promptProjectSelection();

      expect(warnSpy).toHaveBeenCalledWith('Please connect to SonarQube first.');
    });

    it('should show projects list and update selected projectKey', async () => {
      const mockFetchProjects = vi.fn().mockResolvedValue([
        { key: 'proj-alpha', name: 'Alpha Project' },
        { key: 'proj-beta', name: 'Beta Project' },
      ]);
      const clientFactory = vi.fn().mockReturnValue({
        fetchProjects: mockFetchProjects,
      });

      const customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
        onConfigChanged: onConfigChangedMock,
      });

      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => {
        return items.find((i: any) => i.description === 'proj-beta');
      });

      await customWizard.promptProjectSelection();

      expect(mockProjectDetector.setProjectKey).toHaveBeenCalledWith('proj-beta');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should allow manual project key input', async () => {
      const clientFactory = vi.fn().mockReturnValue({
        fetchProjects: vi.fn().mockResolvedValue([]),
      });

      const customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
        onConfigChanged: onConfigChangedMock,
      });

      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => {
        return items[0]; // manual option
      });
      vi.spyOn(vscode.window, 'showInputBox').mockResolvedValue('manual:custom-key');

      await customWizard.promptProjectSelection();

      expect(mockProjectDetector.setProjectKey).toHaveBeenCalledWith('manual:custom-key');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });
  });

  describe('promptUpdateCredentials', () => {
    it('should update server url and token after successful verification', async () => {
      const clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn().mockResolvedValue({ ok: true }),
      });

      const customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
        onConfigChanged: onConfigChangedMock,
      });

      vi.spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('https://sonar.company.com') // Server URL
        .mockResolvedValueOnce('sqp_new_secret_token'); // User Token

      await customWizard.promptUpdateCredentials();

      expect(mockProjectDetector.setServerUrl).toHaveBeenCalledWith('https://sonar.company.com');
      expect(mockProjectDetector.setToken).toHaveBeenCalledWith('sqp_new_secret_token');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should handle cancel during server url input', async () => {
      vi.spyOn(vscode.window, 'showInputBox').mockResolvedValueOnce(undefined);

      await wizard.promptUpdateCredentials();

      expect(mockProjectDetector.setServerUrl).not.toHaveBeenCalled();
      expect(onConfigChangedMock).not.toHaveBeenCalled();
    });
  });

  describe('promptManageProfiles & profile actions', () => {
    it('should switch active profile when selected', async () => {
      vi.spyOn(vscode.window, 'showQuickPick')
        .mockResolvedValueOnce({ action: 'switchProfile' } as any)
        .mockResolvedValueOnce({ description: 'p2', label: 'Profile 2' } as any);

      await wizard.promptManageProfiles();

      expect(mockProjectDetector.activateProfile).toHaveBeenCalledWith('p2');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should rename profile', async () => {
      vi.spyOn(vscode.window, 'showQuickPick').mockResolvedValueOnce({
        description: 'p1',
        label: 'Profile 1',
      } as any);
      vi.spyOn(vscode.window, 'showInputBox').mockResolvedValueOnce('Renamed Profile');

      await wizard.runProfileAction('renameProfile');

      expect(mockProjectDetector.renameProfile).toHaveBeenCalledWith('p1', 'Renamed Profile');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should delete profile after confirmation', async () => {
      vi.spyOn(vscode.window, 'showQuickPick').mockResolvedValueOnce({
        description: 'p1',
        label: 'Profile 1',
      } as any);
      vi.spyOn(vscode.window, 'showWarningMessage').mockResolvedValueOnce('Delete' as any);

      await wizard.runProfileAction('deleteProfile');

      expect(mockProjectDetector.deleteProfile).toHaveBeenCalledWith('p1');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should verify connection profile', async () => {
      const clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn().mockResolvedValue({ ok: true }),
      });
      const customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
      });

      const infoSpy = vi.spyOn(vscode.window, 'showInformationMessage');
      await customWizard.runProfileAction('verifyConnection');

      expect(infoSpy).toHaveBeenCalledWith('SonarQube connection verified.');
    });
  });

  describe('promptCreateProfile', () => {
    it('should create new profile and notify config changed', async () => {
      const clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn().mockResolvedValue({ ok: true }),
      });

      const customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
        onConfigChanged: onConfigChangedMock,
      });

      vi.spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('my-profile')
        .mockResolvedValueOnce('https://sonar.internal:9000')
        .mockResolvedValueOnce('sqp_profile_token')
        .mockResolvedValueOnce('proj-key-123');

      await customWizard.promptCreateProfile();

      expect(mockProjectDetector.createProfile).toHaveBeenCalledWith({
        name: 'my-profile',
        serverUrl: 'https://sonar.internal:9000',
        projectKey: 'proj-key-123',
        token: 'sqp_profile_token',
      });
      expect(onConfigChangedMock).toHaveBeenCalled();
    });
  });

  describe('SonarQube Cloud organization', () => {
    let clientFactory: ReturnType<typeof vi.fn>;
    let customWizard: ConnectionProfileWizard;

    beforeEach(() => {
      mockProjectDetector.setOrganization = vi.fn(async (org: string) => {
        mockConfig.organization = org;
      });
      mockConfig.organization = undefined;

      clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn().mockResolvedValue({ ok: true }),
      });
      customWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector,
        sonarClientFactory: clientFactory,
        onConfigChanged: onConfigChangedMock,
      });
    });

    it('should prompt for organization on sonarcloud.io and pass it to the client factory', async () => {
      vi.spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('https://sonarcloud.io') // Server URL
        .mockResolvedValueOnce('sqp_cloud_token') // User Token
        .mockResolvedValueOnce('my-org'); // Organization key

      await customWizard.promptUpdateCredentials();

      expect(clientFactory).toHaveBeenCalledWith({
        serverUrl: 'https://sonarcloud.io',
        token: 'sqp_cloud_token',
        organization: 'my-org',
      });
      expect(mockProjectDetector.setOrganization).toHaveBeenCalledWith('my-org');
      expect(onConfigChangedMock).toHaveBeenCalled();
    });

    it('should keep the existing organization when the input is left empty', async () => {
      mockConfig.organization = 'existing-org';

      vi.spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('https://sonarcloud.io')
        .mockResolvedValueOnce('sqp_cloud_token')
        .mockResolvedValueOnce('   '); // empty -> keep existing

      await customWizard.promptUpdateCredentials();

      expect(clientFactory).toHaveBeenCalledWith({
        serverUrl: 'https://sonarcloud.io',
        token: 'sqp_cloud_token',
        organization: 'existing-org',
      });
      expect(mockProjectDetector.setOrganization).toHaveBeenCalledWith('existing-org');
    });

    it('should not prompt for organization on self-hosted SonarQube', async () => {
      const inputSpy = vi
        .spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('https://sonarcompany.com')
        .mockResolvedValueOnce('sqp_new_secret_token');

      await customWizard.promptUpdateCredentials();

      expect(inputSpy).toHaveBeenCalledTimes(2);
      expect(clientFactory).toHaveBeenCalledWith({
        serverUrl: 'https://sonarcompany.com',
        token: 'sqp_new_secret_token',
        organization: undefined,
      });
      expect(mockProjectDetector.setOrganization).not.toHaveBeenCalled();
    });

    it('should include organization when creating a profile on sonarcloud.io', async () => {
      vi.spyOn(vscode.window, 'showInputBox')
        .mockResolvedValueOnce('cloud-profile') // name
        .mockResolvedValueOnce('https://sonarcloud.io') // server URL
        .mockResolvedValueOnce('sqp_profile_token') // token
        .mockResolvedValueOnce('my-org_my-app') // project key
        .mockResolvedValueOnce('my-org'); // organization key

      await customWizard.promptCreateProfile();

      expect(mockProjectDetector.createProfile).toHaveBeenCalledWith({
        name: 'cloud-profile',
        serverUrl: 'https://sonarcloud.io',
        projectKey: 'my-org_my-app',
        token: 'sqp_profile_token',
        organization: 'my-org',
      });
      expect(clientFactory).toHaveBeenCalledWith({
        serverUrl: 'https://sonarcloud.io',
        token: 'sqp_profile_token',
        organization: 'my-org',
      });
    });

    it('should pass organization to fetchProjects for project discovery', async () => {
      mockConfig.organization = 'my-org';
      const mockFetchProjects = vi.fn().mockResolvedValue([]);
      clientFactory.mockReturnValue({ fetchProjects: mockFetchProjects });

      vi.spyOn(vscode.window, 'showQuickPick').mockImplementation(async (items: any) => items[0]);
      vi.spyOn(vscode.window, 'showInputBox').mockResolvedValue('my-org_my-app');

      await customWizard.promptProjectSelection();

      expect(clientFactory).toHaveBeenCalledWith({
        serverUrl: mockConfig.serverUrl,
        token: mockToken,
        organization: 'my-org',
      });
    });

    it('handles verification failure and retry/cancel in profile creation', async () => {
      let errorAction = 'Retry';
      const showErrorMessageFn = vi.fn().mockImplementation(async () => errorAction);
      let verifyOk = false;
      const clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn(async () => ({ ok: verifyOk, message: 'Invalid token' })),
      });

      const inputs = [
        'Custom Server', // name
        'http://localhost:9000', // url
        'bad-token', // token
        'PROJ', // project
        // on retry:
        'Custom Server 2',
        'http://localhost:9000',
        'good-token',
        'PROJ',
      ];
      const showInputBoxFn = vi.fn().mockImplementation(async () => inputs.shift());

      const wizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn,
        showErrorMessageFn,
        showInformationMessageFn: vi.fn(),
        sonarClientFactory: clientFactory,
      });

      // First run: Retry, then succeed
      verifyOk = false;
      setTimeout(() => {
        verifyOk = true;
      }, 10);
      await wizard.promptCreateProfile();
      expect(showErrorMessageFn).toHaveBeenCalled();

      // Second run: Cancel on verification error
      errorAction = 'Cancel';
      verifyOk = false;
      const failInputs = ['Fail Profile', 'http://localhost:9000', 'token', 'PROJ'];
      const showInputBoxFn2 = vi.fn().mockImplementation(async () => failInputs.shift());
      const wizard2 = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn: showInputBoxFn2,
        showErrorMessageFn,
        showInformationMessageFn: vi.fn(),
        sonarClientFactory: clientFactory,
      });
      await wizard2.promptCreateProfile();
    });

    it('validates empty token input in promptToken and handles showLogs in configure menu', async () => {
      const showLogsSpy = vi.spyOn(Logger, 'show');
      const showQuickPickFn = vi.fn().mockResolvedValue({ action: 'showLogs' });
      const wizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn,
      });
      await wizard.promptConfigureConnection();
      expect(showLogsSpy).toHaveBeenCalled();

      // Test token validation function
      let validateFn: any;
      let callNum = 0;
      const showInputBoxFn = vi.fn().mockImplementation(async (opts: any) => {
        callNum++;
        if (callNum === 1) {
          return 'http://localhost:9000';
        }
        validateFn = opts.validateInput;
        return undefined; // user cancels token
      });
      const wizard2 = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn,
      });
      await wizard2.promptUpdateCredentials('http://localhost:9000');
      expect(validateFn).toBeDefined();
      expect(validateFn('   ')).toBe('User Token is required');
      expect(validateFn('valid_token')).toBeNull();
    });

    it('triggers promptProjectSelection if newly created profile has no projectKey', async () => {
      mockProjectDetector.getCreationSuggestion = vi.fn().mockResolvedValue(null);
      mockProjectDetector.createProfile = vi.fn().mockResolvedValue({
        id: 'p-new',
        name: 'No Proj Profile',
        serverUrl: 'http://localhost:9000',
        projectKey: '',
      });
      const clientFactory = vi.fn().mockReturnValue({
        verifyConnection: vi.fn(async () => ({ ok: true })),
        fetchProjects: vi.fn(async () => [{ key: 'p1', name: 'Project 1' }]),
      });
      const inputs = [
        'No Proj Profile',
        'http://localhost:9000',
        'tok',
        '', // empty projectKey
      ];
      const showInputBoxFn = vi.fn().mockImplementation(async () => inputs.shift());
      const showQuickPickFn = vi.fn().mockResolvedValue({ projectKey: 'p1' });

      const wizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn,
        showQuickPickFn,
        showInformationMessageFn: vi.fn(),
        showWarningMessageFn: vi.fn(),
        sonarClientFactory: clientFactory,
      });
      await wizard.promptCreateProfile();
      expect(showQuickPickFn).toHaveBeenCalled();
    });

    it('covers profile management cancel/error paths, empty profiles, and verify failure', async () => {
      // Cancel at each step of promptProfileInputs
      const cancelWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn: vi.fn().mockResolvedValueOnce('Name').mockResolvedValueOnce(undefined),
        showErrorMessageFn: vi.fn(),
        showInformationMessageFn: vi.fn(),
        showWarningMessageFn: vi.fn(),
      });
      await cancelWizard.promptCreateProfile();

      const cancelWizard2 = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn: vi
          .fn()
          .mockResolvedValueOnce('Name')
          .mockResolvedValueOnce('http://localhost:9000')
          .mockResolvedValueOnce(undefined),
      });
      await cancelWizard2.promptCreateProfile();

      const cancelWizard3 = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInputBoxFn: vi
          .fn()
          .mockResolvedValueOnce('Name')
          .mockResolvedValueOnce('http://localhost:9000')
          .mockResolvedValueOnce('tok')
          .mockResolvedValueOnce(undefined),
      });
      await cancelWizard3.promptCreateProfile();

      // Empty profiles list in pickProfile
      mockProjectDetector.listProfiles = vi.fn().mockResolvedValue([]);
      const infoSpy = vi.fn();
      const emptyWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showInformationMessageFn: infoSpy,
      });
      expect(await emptyWizard.pickProfile('Pick')).toBeUndefined();
      expect(infoSpy).toHaveBeenCalledWith('No connection profiles yet. Create one first.');

      // manageProfiles -> switchProfile failure, rename cancel, delete cancel, verify missing/fail
      mockProjectDetector.listProfiles = vi
        .fn()
        .mockResolvedValue([
          { id: 'p1', name: 'Prod', serverUrl: 'http://sonar', projectKey: 'k1' },
        ]);
      mockProjectDetector.activateProfile = vi.fn().mockRejectedValue(new Error('not found'));
      const errSpy = vi.fn();
      const switchErrWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn: vi
          .fn()
          .mockResolvedValueOnce({ action: 'switchProfile' })
          .mockResolvedValueOnce({ description: 'p1' }),
        showErrorMessageFn: errSpy,
      });
      await switchErrWizard.promptManageProfiles();
      expect(errSpy).toHaveBeenCalledWith('not found');

      // renameProfile cancelled at inputBox
      const renameCancelWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn: vi
          .fn()
          .mockResolvedValueOnce({ action: 'renameProfile' })
          .mockResolvedValueOnce({ description: 'p1' }),
        showInputBoxFn: vi.fn().mockImplementation(async (opts: any) => {
          expect(opts.validateInput('   ')).toBe('Profile name is required');
          expect(opts.validateInput('Valid')).toBeNull();
          return undefined;
        }),
      });
      await renameCancelWizard.promptManageProfiles();

      // deleteProfile cancelled
      const deleteCancelWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn: vi
          .fn()
          .mockResolvedValueOnce({ action: 'deleteProfile' })
          .mockResolvedValueOnce({ description: 'p1' }),
        showWarningMessageFn: vi.fn().mockResolvedValue(undefined),
      });
      await deleteCancelWizard.promptManageProfiles();

      // verifyConnection with missing token & with failed verification
      mockProjectDetector.getConfig = vi.fn().mockResolvedValue({ serverUrl: '', projectKey: '' });
      mockProjectDetector.getToken = vi.fn().mockResolvedValue(undefined);
      const warnSpy = vi.fn();
      const verifyMissingWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn: vi.fn().mockResolvedValueOnce({ action: 'verifyConnection' }),
        showWarningMessageFn: warnSpy,
      });
      await verifyMissingWizard.promptManageProfiles();
      expect(warnSpy).toHaveBeenCalledWith('No active connection profile to verify.');

      mockProjectDetector.getConfig = vi
        .fn()
        .mockResolvedValue({ serverUrl: 'http://sonar', projectKey: 'k1' });
      mockProjectDetector.getToken = vi.fn().mockResolvedValue('bad');
      const verifyFailErr = vi.fn();
      const verifyFailWizard = new ConnectionProfileWizard({
        projectDetector: mockProjectDetector as unknown as ProjectDetector,
        showQuickPickFn: vi.fn().mockResolvedValueOnce({ action: 'verifyConnection' }),
        showErrorMessageFn: verifyFailErr,
        sonarClientFactory: vi.fn().mockReturnValue({
          verifyConnection: vi.fn().mockResolvedValue({ ok: false, message: 'Bad token' }),
        }),
      });
      await verifyFailWizard.promptManageProfiles();
      expect(verifyFailErr).toHaveBeenCalledWith(
        'SonarQube connection verification failed: Bad token',
      );
    });
  });
});
