import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { listAllSkills } from '@/lib/skills/loader';

export async function GET() {
  await cookies();
  try {
    await requireUserWithPermission('view_skills');
    const skills = listAllSkills().map((s) => ({
      name: s.name,
      description: s.description,
      version: s.version,
      agents: s.agents,
      lineCount: s.lineCount,
      body: s.body,
    }));
    return NextResponse.json({ skills });
  } catch (err) {
    return handleApiError(err);
  }
}
