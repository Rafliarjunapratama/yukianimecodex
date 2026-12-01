import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

export interface HermesSkill {
  id: string;
  name: string;
  category: string;
  description: string;
  filePath: string;
}

/**
 * Discovers and loads SKILL.md definitions from workspace .agents/plugins and .agents/skills.
 */
export class HermesSkillManager {
  constructor(private readonly extensionPath?: string) {}

  public discoverSkills(): HermesSkill[] {
    const roots = this.getSearchRoots();
    const seenPaths = new Set<string>();
    const seenIds = new Set<string>();
    const skills: HermesSkill[] = [];

    for (const root of roots) {
      const pluginsDir = path.join(root, '.agents', 'plugins');
      if (fs.existsSync(pluginsDir) && fs.statSync(pluginsDir).isDirectory()) {
        this.scanPluginsDir(pluginsDir, seenPaths, seenIds, skills);
      }

      for (const directRel of [
        path.join('.agents', 'skills'),
        path.join('.agent', 'skills'),
      ]) {
        const directDir = path.join(root, directRel);
        if (fs.existsSync(directDir) && fs.statSync(directDir).isDirectory()) {
          this.scanSkillsDir(directDir, 'workspace', seenPaths, seenIds, skills);
        }
      }
    }

    if (this.extensionPath) {
      const builtinPluginsDir = path.join(this.extensionPath, 'skills', 'plugins');
      if (fs.existsSync(builtinPluginsDir) && fs.statSync(builtinPluginsDir).isDirectory()) {
        this.scanPluginsDir(builtinPluginsDir, seenPaths, seenIds, skills);
      }
    }

    return skills.sort((a, b) => {
      const catCmp = a.category.localeCompare(b.category);
      return catCmp !== 0 ? catCmp : a.name.localeCompare(b.name);
    });
  }

  public readSkillContent(skill: HermesSkill, maxChars = 6500): string {
    try {
      const raw = fs.readFileSync(skill.filePath, 'utf8');
      const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
      if (body.length <= maxChars) {
        return body;
      }
      return `${body.slice(0, maxChars)}\n\n...[truncated; full file at ${skill.filePath}]`;
    } catch {
      return '';
    }
  }

  private getSearchRoots(): string[] {
    const set = new Set<string>();
    const folders = vscode.workspace.workspaceFolders ?? [];
    for (const folder of folders) {
      const p = folder.uri.fsPath;
      set.add(p);
      const parent = path.dirname(p);
      if (parent && parent !== p) {
        set.add(parent);
      }
    }
    return Array.from(set);
  }

  private scanPluginsDir(
    pluginsDir: string,
    seenPaths: Set<string>,
    seenIds: Set<string>,
    out: HermesSkill[]
  ): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillsDir = path.join(pluginsDir, entry.name, 'skills');
      if (fs.existsSync(skillsDir) && fs.statSync(skillsDir).isDirectory()) {
        this.scanSkillsDir(skillsDir, entry.name, seenPaths, seenIds, out);
      }
    }
  }

  private scanSkillsDir(
    skillsDir: string,
    category: string,
    seenPaths: Set<string>,
    seenIds: Set<string>,
    out: HermesSkill[]
  ): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillFile = path.join(skillsDir, entry.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;
      const resolved = path.resolve(skillFile);
      if (seenPaths.has(resolved)) continue;
      seenPaths.add(resolved);

      const meta = this.parseFrontmatter(resolved, entry.name);
      const id = `${category}/${meta.name}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      out.push({
        id,
        name: meta.name,
        category,
        description: meta.description,
        filePath: resolved,
      });
    }
  }

  private parseFrontmatter(
    filePath: string,
    fallbackName: string
  ): { name: string; description: string } {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!fmMatch) {
        return { name: fallbackName, description: '' };
      }
      const fm = fmMatch[1];
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const name = nameMatch ? nameMatch[1].trim().replace(/^['"]|['"]$/g, '') : fallbackName;

      let description = '';
      const descMatch = fm.match(/^description:\s*(?:>-|\|)?\s*\r?\n((?:\s{2,}.+\r?\n?)+)/m);
      if (descMatch) {
        description = descMatch[1]
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .join(' ');
      } else {
        const inlineDesc = fm.match(/^description:\s*(.+)$/m);
        if (inlineDesc) {
          description = inlineDesc[1].trim().replace(/^['"]|['"]$/g, '');
        }
      }

      return { name, description };
    } catch {
      return { name: fallbackName, description: '' };
    }
  }
}
