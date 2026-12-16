import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import { getCurrentUser } from '@/lib/auth/session';
import { listAllSkills } from '@/lib/skills/loader';

async function SkillsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/skills');

  const skills = listAllSkills();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Thư viện Skill nghiệp vụ ({skills.length} skill — Chỉ đọc)
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Mỗi agent chỉ thấy tên & mô tả của các skill được cấp quyền, và chỉ nạp nội dung khi cần
          thông qua công cụ <code>loadSkill(name)</code>.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {skills.map((skill) => (
          <article
            key={skill.name}
            className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-espresso">{skill.name}</h2>
              <span className="rounded-full bg-forest px-2.5 py-0.5 text-xs font-semibold text-white">
                v{skill.version} • {skill.lineCount} dòng
              </span>
            </div>
            <p className="mt-2 text-sm text-espresso-soft">{skill.description}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {skill.agents.map((ag) => (
                <span
                  key={ag}
                  className="rounded-md border border-caramel/40 bg-caramel/10 px-2 py-0.5 text-xs font-medium text-espresso"
                >
                  Agent: {ag}
                </span>
              ))}
            </div>
            <details className="mt-4 rounded-xl border border-border-warm bg-white p-3">
              <summary className="cursor-pointer text-xs font-semibold text-forest">
                Xem nội dung quy trình SKILL.md
              </summary>
              <pre className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-espresso-soft">
                {skill.body}
              </pre>
            </details>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function SkillsLibraryPage() {
  return (
    <AppShell activeHref="/skills">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải thư viện skill...</div>}>
        <SkillsContent />
      </Suspense>
    </AppShell>
  );
}
