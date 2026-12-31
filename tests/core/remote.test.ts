import { expect, test } from 'vitest'
import { args } from '../../src/cli/args.js'
import { run } from '../../src/cli/run.js'
import { remoteTemplate } from '../../src/core/git/remote.js'
import { fixtureGit } from '../../src/core/git/runner.js'
import { withRepo } from '../fixtures/repository.js'

test.each([
  ['git@github.com:org/repo.git', 'https://github.com/org/repo/commit/'],
  ['ssh://git@gitlab.intra:2222/group/sub/repo.git', 'https://gitlab.intra/group/sub/repo/-/commit/'],
  ['http://10.0.0.1:8888/gitlab/org/repo/', 'http://10.0.0.1:8888/gitlab/org/repo/-/commit/'],
  ['https://gitlab.com/group/repo', 'https://gitlab.com/group/repo/-/commit/'],
  ['https://user:secret@gitee.com/o/r.git?token=private#test', 'https://gitee.com/o/r/commit/'],
  ['git@bitbucket.org:a/b.git', 'https://bitbucket.org/a/b/commits/'],
  ['ssh://git@gitea.local:22/a/b.git', 'https://gitea.local/a/b/commit/'],
  ['http://internal:81/a/b/-/commit/{sha}', 'http://internal:81/a/b/-/commit/']
])('规范化 %s', (value, prefix) => expect(remoteTemplate(value)).toBe(prefix + '{sha}'))

test.each(['javascript:alert(1)', 'file:///tmp/repo', 'data:text/html,x', 'ftp://host/x', '//host/x', 'https:///x', 'http://bad\\host/x'])('拦截 %s', value => {
  expect(remoteTemplate(value)).toBeUndefined()
  expect(() => args(['--remote-url',value])).toThrow('--remote-url')
})

test('同一缓存随 origin 和命令行覆盖更新', async () => {
  await withRepo([{ files: { a: 'ok' } }], async path => {
    const read = async (...flags: string[]) => (await run([path,'--json', ...flags]))!.report.repository.remoteUrl
    expect(await read()).toBeUndefined()
    await fixtureGit(path, ['remote','add','origin','git@gitlab.intra:a/b.git'])
    expect(await read()).toBe('https://gitlab.intra/a/b/-/commit/{sha}')
    expect(await read('--remote-url','http://gitlab.intra:8080/a/b')).toBe('http://gitlab.intra:8080/a/b/-/commit/{sha}')
  })
})
