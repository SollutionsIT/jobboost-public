import test from 'node:test';
import assert from 'node:assert/strict';
import {jobsForView} from '../public/job-views.js';
import {upsertJob} from '../lib/search.js';

test('job, review and sent sections are mutually exclusive with matching counters',()=>{
 const jobs=['new','review','ready','uncertain','sending','sent','sent_manual','smtp_accepted','skipped','expired'].map(status=>({id:status,status,matchesSource:true,matchesFilter:true}));
 jobs.push({id:'account-review',status:'review',alreadyApplied:true,matchesSource:true,matchesFilter:true});
 jobs.push({id:'other-source-sent',status:'sent',matchesSource:false,matchesFilter:false});
 jobs.push({id:'other-source-review',status:'review',matchesSource:false,matchesFilter:true});
 jobs.push({id:'filtered-new',status:'new',matchesSource:true,matchesFilter:false});
 const ids=view=>jobsForView(jobs,view).map(j=>j.id);
 assert.deepEqual(ids('jobs'),['new','skipped','expired']);
 assert.deepEqual(ids('review'),['review','ready','uncertain','sending']);
 assert.deepEqual(ids('history'),['sent','sent_manual','smtp_accepted','account-review','other-source-sent']);
 const sections=['jobs','review','history'].flatMap(ids);
 assert.equal(new Set(sections).size,sections.length);
});

test('manual confirmation removes a review entry and repeat searches retain the sent state',()=>{
 const jobs=[{id:'fixture',title:'QA',company:'Local',city:'Warsaw',url:'https://example.invalid/job',status:'ready',matchesSource:true,matchesFilter:true}];
 assert.equal(jobsForView(jobs,'review').length,1);
 Object.assign(jobs[0],{status:'sent',sentAt:'2026-10-03T10:00:00.000Z',confirmationSource:'user',confirmedAt:'2026-10-03T10:00:00.000Z'});
 upsertJob(jobs,{...jobs[0],status:'new',confirmationSource:undefined,confirmedAt:undefined},'later');
 assert.equal(jobsForView(jobs,'jobs').length,0);
 assert.equal(jobsForView(jobs,'review').length,0);
 assert.equal(jobsForView(jobs,'history').length,1);
 assert.equal(jobs[0].confirmationSource,'user');
 assert.equal(jobs[0].confirmedAt,'2026-10-03T10:00:00.000Z');
});
