import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {radarVariables} from '../lib/itradar.js';
import {linkedinSearchURL} from '../lib/linkedin.js';

test('new installation has a blank chat and saves suggested and custom titles across reloads', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'jobboost-onboarding-'));
  const base = 'http://127.0.0.1:14363';
  const server = spawn(process.execPath, ['server.js'], {
    env: {...process.env, PORT: '14363', JOB_BOOST_DATA: dir}, stdio: 'ignore'
  });
  const exited = once(server, 'exit');
  let browser;
  try {
    let state;
    for (let attempt = 0; attempt < 80 && !state; attempt++) {
      try { state = await (await fetch(base + '/api/state')).json(); }
      catch { await delay(100); }
    }
    assert.equal(state.profile.name, '');
    assert.equal(state.profile.email, '');
    assert.equal(state.cv, null);
    assert.deepEqual(state.jobs, []);
    assert.deepEqual((await (await fetch(base + '/api/career')).json()).chat.messages, []);
    browser = await chromium.launch({channel:'chrome'});
    const page = await browser.newPage();
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('#connection-state').textContent === 'Connected' || document.querySelector('#coverage').textContent.includes('Just Join'));
    assert.equal(await page.locator('#keywords').inputValue(), '');
    assert.ok(await page.locator('#role-suggestions option[value="Data Analyst"]').count());
    // Exercise the real form and settings endpoint while keeping job boards offline.
    await page.route('**/api/scan', route => route.fulfill({json:{ok:true}}));
    for (const title of ['Data Analyst', 'Accessibility Specialist']) {
      await page.locator('#keywords').fill(title);
      await Promise.all([page.waitForResponse(base + '/api/scan'),page.locator('#search').click()]);
      const {settings} = await (await fetch(base + '/api/state')).json();
      assert.equal(settings.keywords, title);
      assert.equal(settings.category, 'all');
      assert.equal(radarVariables(settings).where.roles, undefined);
      assert.equal(new URL(linkedinSearchURL(settings)).searchParams.get('keywords'), title);
      await page.reload();
      await page.waitForFunction(expected => document.querySelector('#keywords').value === expected, title);
    }
  } finally {
    await browser?.close();
    server.kill();
    await exited;
    await rm(dir, {recursive:true,force:true});
  }
});
