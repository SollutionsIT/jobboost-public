const completed = new Set(['sent', 'sent_manual', 'smtp_accepted']);
const pending = new Set(['review', 'ready', 'uncertain', 'sending']);

export function isCompleted(job) {
 return !!job.alreadyApplied || completed.has(job.status);
}

export function jobsForView(jobs, view) {
 if (view === 'history') return jobs.filter(isCompleted);
 const scoped = jobs.filter(job => job.matchesSource && !isCompleted(job));
 if (view === 'review') return scoped.filter(job => pending.has(job.status));
 if (view === 'jobs') return scoped.filter(job => job.matchesFilter && !pending.has(job.status));
 return scoped;
}
