import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const AgentIdSchema = z.enum([
  'forecast',
  'sourcing',
  'po_negotiation',
  'auditor',
  'three_way_match',
  'director_assistant',
]);
export type AgentId = z.infer<typeof AgentIdSchema>;

export const SkillFrontmatterSchema = z.object({
  name: z.string().regex(/^[a-z0-9-]+$/, 'Tên skill chỉ được chứa chữ thường, số và dấu gạch ngang'),
  description: z.string().min(10, 'description phải có ít nhất 10 ký tự'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'version phải đúng định dạng semver x.y.z'),
  agents: z.array(AgentIdSchema).min(1, 'agents phải có ít nhất 1 agent được phép dùng'),
});

export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>;

export interface LoadedSkill {
  name: string;
  description: string;
  version: string;
  agents: AgentId[];
  content: string;
  body: string;
  lineCount: number;
}

export interface SkillUsageRecord {
  skillName: string;
  version: string;
  loadedAt: string;
}

export class SkillNotFoundError extends Error {
  constructor(skillName: string) {
    super(`Không tìm thấy skill "${skillName}".`);
    this.name = 'SkillNotFoundError';
  }
}

export class SkillFormatError extends Error {
  constructor(skillName: string, detail: string) {
    super(`Skill "${skillName}" sai định dạng: ${detail}`);
    this.name = 'SkillFormatError';
  }
}

export class SkillAccessDeniedError extends Error {
  constructor(agentId: AgentId, skillName: string) {
    super(`Agent "${agentId}" không có quyền nạp skill "${skillName}".`);
    this.name = 'SkillAccessDeniedError';
  }
}

export function getDefaultSkillsRoot(): string {
  return path.resolve(process.cwd(), 'skills');
}

/**
 * Parse YAML frontmatter chuẩn của SKILL.md (hỗ trợ trường string và mảng YAML `- item`).
 */
export function parseSkillMarkdown(raw: string, expectedDirName: string): LoadedSkill {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 300) {
    throw new SkillFormatError(
      expectedDirName,
      `Vượt quá giới hạn 300 dòng (hiện có ${lines.length} dòng).`
    );
  }

  if (lines[0]?.trim() !== '---') {
    throw new SkillFormatError(expectedDirName, 'Thiếu phần đầu frontmatter "---".');
  }

  const endIdx = lines.slice(1).findIndex((l) => l.trim() === '---');
  if (endIdx === -1) {
    throw new SkillFormatError(expectedDirName, 'Thiếu dấu đóng frontmatter "---".');
  }

  const frontLines = lines.slice(1, endIdx + 1);
  const body = lines.slice(endIdx + 2).join('\n').trim();
  if (!body) {
    throw new SkillFormatError(expectedDirName, 'Nội dung hướng dẫn trong SKILL.md đang trống.');
  }

  const data: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;

  for (const line of frontLines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && currentListKey) {
      const arr = (data[currentListKey] as string[]) ?? [];
      arr.push(listMatch[1].trim().replace(/^['"]|['"]$/g, ''));
      data[currentListKey] = arr;
      continue;
    }

    const kvMatch = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      throw new SkillFormatError(expectedDirName, `Dòng frontmatter không hợp lệ: "${line}"`);
    }
    const [, key, rawVal] = kvMatch;
    const val = rawVal.trim();
    if (val === '') {
      data[key] = [];
      currentListKey = key;
    } else if (val.startsWith('[') && val.endsWith(']')) {
      data[key] = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
      currentListKey = null;
    } else {
      data[key] = val.replace(/^['"]|['"]$/g, '');
      currentListKey = null;
    }
  }

  const parsed = SkillFrontmatterSchema.safeParse(data);
  if (!parsed.success) {
    const issueMsg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new SkillFormatError(expectedDirName, issueMsg);
  }

  if (parsed.data.name !== expectedDirName) {
    throw new SkillFormatError(
      expectedDirName,
      `Tên skill trong frontmatter ("${parsed.data.name}") không khớp tên thư mục ("${expectedDirName}").`
    );
  }

  return {
    ...parsed.data,
    content: raw,
    body,
    lineCount: lines.length,
  };
}

/**
 * Đọc một skill theo tên (chặn path traversal và kiểm tra chặt định dạng).
 */
export function readSkillByName(
  skillName: string,
  skillsRoot: string = getDefaultSkillsRoot()
): LoadedSkill {
  if (!/^[a-z0-9-]+$/.test(skillName)) {
    throw new SkillFormatError(
      skillName,
      'Tên skill không hợp lệ (chỉ chấp nhận chữ thường, số và dấu gạch ngang).'
    );
  }

  const skillPath = path.join(/*turbopackIgnore: true*/ skillsRoot, skillName, 'SKILL.md');
  if (!fs.existsSync(/*turbopackIgnore: true*/ skillPath)) {
    throw new SkillNotFoundError(skillName);
  }

  const raw = fs.readFileSync(/*turbopackIgnore: true*/ skillPath, 'utf8');
  return parseSkillMarkdown(raw, skillName);
}

/**
 * Liệt kê toàn bộ skill trong thư mục /skills (dùng cho trang Thư viện skill).
 */
export function listAllSkills(skillsRoot: string = getDefaultSkillsRoot()): LoadedSkill[] {
  if (!fs.existsSync(/*turbopackIgnore: true*/ skillsRoot)) return [];
  const entries = fs.readdirSync(/*turbopackIgnore: true*/ skillsRoot, { withFileTypes: true });
  const skills: LoadedSkill[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(/*turbopackIgnore: true*/ skillsRoot, entry.name, 'SKILL.md');
    if (!fs.existsSync(/*turbopackIgnore: true*/ skillFile)) continue;
    skills.push(readSkillByName(entry.name, skillsRoot));
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Chỉ trả về name + description của các skill mà agent được phép dùng
 * để đưa vào system prompt ban đầu (chưa nạp nội dung chi tiết).
 */
export function getAgentSkillCatalog(
  agentId: AgentId,
  skillsRoot: string = getDefaultSkillsRoot()
): { name: string; description: string; version: string }[] {
  return listAllSkills(skillsRoot)
    .filter((s) => s.agents.includes(agentId))
    .map((s) => ({
      name: s.name,
      description: s.description,
      version: s.version,
    }));
}

/**
 * Công cụ `loadSkill(name)` cho agent: chỉ trả nội dung nếu agent có quyền,
 * ngược lại báo lỗi rõ ràng. Trả kèm bản ghi usage để lưu vào agent_runs.
 */
export function loadSkillForAgent(
  agentId: AgentId,
  skillName: string,
  skillsRoot: string = getDefaultSkillsRoot(),
  nowIso: string = new Date().toISOString()
): { skill: LoadedSkill; usage: SkillUsageRecord } {
  const skill = readSkillByName(skillName, skillsRoot);
  if (!skill.agents.includes(agentId)) {
    throw new SkillAccessDeniedError(agentId, skillName);
  }

  return {
    skill,
    usage: {
      skillName: skill.name,
      version: skill.version,
      loadedAt: nowIso,
    },
  };
}
