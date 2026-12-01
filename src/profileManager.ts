import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AuthInspectResult, CodexProfile, ProfilesStore, RateLimitSnapshot } from './types';

/**
 * Manages Codex auth profiles stored under ~/.codex/profiles and safely
 * switches ~/.codex/auth.json while preserving refreshed tokens.
 */
export class ProfileManager {
  public readonly codexDir: string;
  public readonly authFilePath: string;
  public readonly profilesDir: string;
  private readonly metaFilePath: string;

  constructor(customCodexDir?: string) {
    this.codexDir = customCodexDir ?? path.join(os.homedir(), '.codex');
    this.authFilePath = path.join(this.codexDir, 'auth.json');
    this.profilesDir = path.join(this.codexDir, 'profiles');
    this.metaFilePath = path.join(this.profilesDir, 'profiles.json');
  }

  public ensureProfilesDir(): void {
    if (!fs.existsSync(this.profilesDir)) {
      fs.mkdirSync(this.profilesDir, { recursive: true });
    }
  }

  public inspectCurrentAuth(): AuthInspectResult {
    if (!fs.existsSync(this.authFilePath)) {
      return { exists: false, valid: false };
    }

    try {
      const rawContent = fs.readFileSync(this.authFilePath, 'utf8');
      const parsed = JSON.parse(rawContent) as Record<string, unknown>;
      const accountHint = this.extractAccountHint(parsed);
      const planType = this.extractPlanType(parsed);
      return {
        exists: true,
        valid: true,
        accountHint,
        planType,
        rawContent
      };
    } catch {
      return { exists: true, valid: false };
    }
  }

  public loadStore(): ProfilesStore {
    this.ensureProfilesDir();
    if (!fs.existsSync(this.metaFilePath)) {
      return { activeProfileId: null, profiles: [] };
    }

    try {
      const raw = fs.readFileSync(this.metaFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ProfilesStore>;
      return {
        activeProfileId: typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : null,
        activatedAt: typeof parsed.activatedAt === 'string' ? parsed.activatedAt : undefined,
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : []
      };
    } catch {
      return { activeProfileId: null, profiles: [] };
    }
  }

  public saveStore(store: ProfilesStore): void {
    this.ensureProfilesDir();
    this.atomicWrite(this.metaFilePath, JSON.stringify(store, null, 2));
  }

  public getActiveProfile(): CodexProfile | undefined {
    const store = this.loadStore();
    if (!store.activeProfileId) {
      return undefined;
    }
    return store.profiles.find((p) => p.id === store.activeProfileId);
  }

  public saveCurrentAccount(name: string): CodexProfile {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new Error('Account name cannot be empty.');
    }

    const auth = this.inspectCurrentAuth();
    if (!auth.exists || !auth.valid || !auth.rawContent) {
      throw new Error(
        `No valid Codex auth.json found at ${this.authFilePath}. Please log in to Codex first.`
      );
    }

    const store = this.loadStore();
    const existing = store.profiles.find(
      (p) => p.name.toLowerCase() === trimmedName.toLowerCase()
    );

    const id = existing ? existing.id : this.createUniqueId(trimmedName, store.profiles);
    const profileFilePath = this.getProfileFilePath(id);
    this.atomicWrite(profileFilePath, auth.rawContent);

    const now = new Date().toISOString();
    const profile: CodexProfile = {
      id,
      name: trimmedName,
      accountHint: auth.accountHint,
      planType: auth.planType ?? existing?.planType,
      rateLimit: existing?.rateLimit,
      updatedAt: now
    };

    if (existing) {
      const idx = store.profiles.findIndex((p) => p.id === existing.id);
      store.profiles[idx] = profile;
    } else {
      store.profiles.push(profile);
    }

    store.activeProfileId = id;
    store.activatedAt = now;
    this.saveStore(store);
    return profile;
  }

  /**
   * Syncs the active profile (if any) and removes ~/.codex/auth.json locally
   * without calling Codex logout, so the previous account's refresh token
   * is NOT revoked on OpenAI's server before logging into a new account.
   */
  public prepareFreshLogin(): void {
    const store = this.loadStore();
    if (store.activeProfileId) {
      const currentAuth = this.inspectCurrentAuth();
      const activeIdx = store.profiles.findIndex((p) => p.id === store.activeProfileId);
      if (currentAuth.exists && currentAuth.valid && currentAuth.rawContent && activeIdx !== -1) {
        this.atomicWrite(
          this.getProfileFilePath(store.activeProfileId),
          currentAuth.rawContent
        );
        store.profiles[activeIdx] = {
          ...store.profiles[activeIdx],
          accountHint: currentAuth.accountHint ?? store.profiles[activeIdx].accountHint,
          updatedAt: new Date().toISOString()
        };
      }
    }

    if (fs.existsSync(this.authFilePath)) {
      fs.unlinkSync(this.authFilePath);
    }

    store.activeProfileId = null;
    this.saveStore(store);
  }

  public switchAccount(targetId: string): CodexProfile {
    const store = this.loadStore();
    const target = store.profiles.find((p) => p.id === targetId);
    if (!target) {
      throw new Error('Selected profile was not found.');
    }

    const targetFilePath = this.getProfileFilePath(target.id);
    if (!fs.existsSync(targetFilePath)) {
      throw new Error(`Profile credentials file is missing: ${targetFilePath}`);
    }

    const targetContent = fs.readFileSync(targetFilePath, 'utf8');
    // Validate target JSON before touching active auth.json
    const parsedTarget = JSON.parse(targetContent) as Record<string, unknown>;

    // Sync active auth.json back to its profile first so refreshed tokens are preserved
    if (store.activeProfileId && store.activeProfileId !== target.id) {
      const currentAuth = this.inspectCurrentAuth();
      const activeIdx = store.profiles.findIndex((p) => p.id === store.activeProfileId);
      if (currentAuth.exists && currentAuth.valid && currentAuth.rawContent && activeIdx !== -1) {
        this.atomicWrite(
          this.getProfileFilePath(store.activeProfileId),
          currentAuth.rawContent
        );
        store.profiles[activeIdx] = {
          ...store.profiles[activeIdx],
          accountHint: currentAuth.accountHint ?? store.profiles[activeIdx].accountHint,
          updatedAt: new Date().toISOString()
        };
      }
    }

    if (!fs.existsSync(this.codexDir)) {
      fs.mkdirSync(this.codexDir, { recursive: true });
    }
    this.atomicWrite(this.authFilePath, targetContent);

    const now = new Date().toISOString();
    const targetIdx = store.profiles.findIndex((p) => p.id === target.id);
    const updatedTarget: CodexProfile = {
      ...target,
      accountHint: this.extractAccountHint(parsedTarget) ?? target.accountHint,
      planType: this.extractPlanType(parsedTarget) ?? target.planType,
      updatedAt: now
    };
    store.profiles[targetIdx] = updatedTarget;
    store.activeProfileId = target.id;
    store.activatedAt = now;
    this.saveStore(store);

    return updatedTarget;
  }

  public getProfileFilePathForId(id: string): string {
    return this.getProfileFilePath(id);
  }

  /**
   * Associates a session or live rate-limit snapshot with the given profile.
   */
  public saveProfileRateLimit(profileId: string, rateLimit: RateLimitSnapshot): CodexProfile | undefined {
    const store = this.loadStore();
    const idx = store.profiles.findIndex((p) => p.id === profileId);
    if (idx === -1) {
      return undefined;
    }
    const updated: CodexProfile = {
      ...store.profiles[idx],
      planType: rateLimit.planType ?? store.profiles[idx].planType,
      rateLimit
    };
    store.profiles[idx] = updated;
    this.saveStore(store);
    return updated;
  }

  /**
   * Associates a session rate-limit snapshot with the currently active profile
   * only when it was captured after the profile became active.
   */
  public syncActiveProfileRateLimit(rateLimit?: RateLimitSnapshot): CodexProfile | undefined {
    const store = this.loadStore();
    if (!store.activeProfileId) {
      return undefined;
    }

    const idx = store.profiles.findIndex((p) => p.id === store.activeProfileId);
    if (idx === -1) {
      return undefined;
    }

    const profile = store.profiles[idx];
    if (!rateLimit || !rateLimit.capturedAt) {
      return profile;
    }

    const capturedMs = new Date(rateLimit.capturedAt).getTime();
    const activatedMs = store.activatedAt ? new Date(store.activatedAt).getTime() : 0;
    const prevCapturedMs = profile.rateLimit?.capturedAt
      ? new Date(profile.rateLimit.capturedAt).getTime()
      : 0;

    const isNewerThanActivation = !activatedMs || capturedMs >= activatedMs;
    const isNewerThanProfile = capturedMs > prevCapturedMs;

    if (isNewerThanActivation && isNewerThanProfile) {
      const updated: CodexProfile = {
        ...profile,
        planType: rateLimit.planType ?? profile.planType,
        rateLimit
      };
      store.profiles[idx] = updated;
      this.saveStore(store);
      return updated;
    }

    return profile;
  }

  public renameAccount(id: string, newName: string): CodexProfile {
    const trimmedName = newName.trim();
    if (!trimmedName) {
      throw new Error('Account name cannot be empty.');
    }

    const store = this.loadStore();
    const idx = store.profiles.findIndex((p) => p.id === id);
    if (idx === -1) {
      throw new Error('Profile not found.');
    }

    const duplicate = store.profiles.find(
      (p) => p.id !== id && p.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Another profile named "${trimmedName}" already exists.`);
    }

    const updated: CodexProfile = {
      ...store.profiles[idx],
      name: trimmedName,
      updatedAt: new Date().toISOString()
    };
    store.profiles[idx] = updated;
    this.saveStore(store);
    return updated;
  }

  public removeAccount(id: string): void {
    const store = this.loadStore();
    const idx = store.profiles.findIndex((p) => p.id === id);
    if (idx === -1) {
      throw new Error('Profile not found.');
    }

    const profilePath = this.getProfileFilePath(id);
    if (fs.existsSync(profilePath)) {
      fs.unlinkSync(profilePath);
    }

    store.profiles.splice(idx, 1);
    if (store.activeProfileId === id) {
      store.activeProfileId = null;
    }
    this.saveStore(store);
  }

  private getProfileFilePath(id: string): string {
    return path.join(this.profilesDir, `${id}.json`);
  }

  private createUniqueId(name: string, existing: CodexProfile[]): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'account';

    let candidate = base;
    let counter = 2;
    const ids = new Set(existing.map((p) => p.id));
    while (ids.has(candidate)) {
      candidate = `${base}-${counter}`;
      counter += 1;
    }
    return candidate;
  }

  private atomicWrite(targetPath: string, content: string): void {
    const tempPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tempPath, content, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, targetPath);
  }

  private extractAccountHint(authJson: Record<string, unknown>): string | undefined {
    const tokens = authJson.tokens;
    if (tokens && typeof tokens === 'object') {
      const idToken = (tokens as Record<string, unknown>).id_token;
      if (typeof idToken === 'string') {
        const email = this.decodeJwtEmail(idToken);
        if (email) {
          return email;
        }
      }
    }

    if (typeof authJson.OPENAI_API_KEY === 'string' && authJson.OPENAI_API_KEY.length > 0) {
      return 'API Key';
    }

    return undefined;
  }

  private decodeJwtPayload(jwt: string): Record<string, unknown> | undefined {
    try {
      const parts = jwt.split('.');
      if (parts.length < 2) {
        return undefined;
      }
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      return JSON.parse(payloadJson) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }

  private decodeJwtEmail(jwt: string): string | undefined {
    const payload = this.decodeJwtPayload(jwt);
    if (!payload) {
      return undefined;
    }
    if (typeof payload.email === 'string') {
      return payload.email;
    }
    if (typeof payload.name === 'string') {
      return payload.name;
    }
    return undefined;
  }

  private extractPlanType(authJson: Record<string, unknown>): string | undefined {
    const tokens = authJson.tokens;
    if (!tokens || typeof tokens !== 'object') {
      return undefined;
    }
    const idToken = (tokens as Record<string, unknown>).id_token;
    if (typeof idToken !== 'string') {
      return undefined;
    }
    const payload = this.decodeJwtPayload(idToken);
    if (!payload) {
      return undefined;
    }
    const authClaim = payload['https://api.openai.com/auth'];
    if (authClaim && typeof authClaim === 'object') {
      const plan = (authClaim as Record<string, unknown>).chatgpt_plan_type;
      if (typeof plan === 'string' && plan.length > 0) {
        return plan;
      }
    }
    return undefined;
  }
}
