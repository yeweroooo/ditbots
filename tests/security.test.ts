import assert from 'node:assert/strict'
import test from 'node:test'
import {
   assertSafePublicUrl,
   compileWordListRegex,
   escapeRegex,
   isAuthorizedOwner,
   isPublicIp,
   sanitizeFilename,
   truncateOutput
} from '../src/lib/security.js'

test('isPublicIp rejects loopback, private, link-local, CGNAT, multicast, and IPv6 ULA/loopback', () => {
   assert.equal(isPublicIp('127.0.0.1'), false)
   assert.equal(isPublicIp('10.0.0.1'), false)
   assert.equal(isPublicIp('172.16.0.1'), false)
   assert.equal(isPublicIp('172.31.255.254'), false)
   assert.equal(isPublicIp('192.168.1.1'), false)
   assert.equal(isPublicIp('169.254.169.254'), false)
   assert.equal(isPublicIp('100.64.0.1'), false)
   assert.equal(isPublicIp('0.0.0.0'), false)
   assert.equal(isPublicIp('224.0.0.1'), false)
   assert.equal(isPublicIp('::1'), false)
   assert.equal(isPublicIp('::'), false)
   assert.equal(isPublicIp('fe80::1'), false)
   assert.equal(isPublicIp('fc00::1'), false)
   assert.equal(isPublicIp('::ffff:127.0.0.1'), false)
   assert.equal(isPublicIp('::ffff:7f00:1'), false)

   assert.equal(isPublicIp('8.8.8.8'), true)
   assert.equal(isPublicIp('1.1.1.1'), true)
   assert.equal(isPublicIp('2606:4700:4700::1111'), true)
   assert.equal(isPublicIp('not-an-ip'), false)
})

test('assertSafePublicUrl blocks SSRF vectors and accepts valid public IP/HTTPS URLs', async () => {
   const blocked = [
      'http://127.0.0.1:8080/secret',
      'http://localhost/admin',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal',
      'http://192.168.1.10/router',
      'http://[::1]:3000/',
      'file:///etc/passwd',
      'ftp://example.com/file.zip',
      'https://user:pass@1.1.1.1/',
      'not a url'
   ]

   for (const url of blocked) {
      await assert.rejects(() => assertSafePublicUrl(url), { name: 'Error' })
   }

   const okIp = await assertSafePublicUrl('https://1.1.1.1/dns-query')
   assert.equal(okIp.hostname, '1.1.1.1')
})

test('escapeRegex and compileWordListRegex handle metacharacters safely and reuse cache', () => {
   assert.equal(escapeRegex('(a+)+$.*?[foo]'), '\\(a\\+\\)\\+\\$\\.\\*\\?\\[foo\\]')
   assert.equal(compileWordListRegex([]), null)
   assert.equal(compileWordListRegex(['   ', '']), null)

   const words = ['badword', '(a+)+$', 'spam*test']
   const regex1 = compileWordListRegex(words)
   const regex2 = compileWordListRegex(['badword', '(a+)+$', 'spam*test'])

   assert.ok(regex1 instanceof RegExp)
   assert.equal(regex1, regex2)
   assert.equal(regex1.test('hello BADWORD world'), true)
   assert.equal(regex1.test('notabadwordhere'), false)
})

test('sanitizeFilename strips traversal, slashes, null bytes, and leading dots', () => {
   assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd')
   assert.equal(sanitizeFilename('..\\..\\secret\\db.json'), 'db.json')
   assert.equal(sanitizeFilename('.hidden\0file?.txt'), 'hiddenfile_.txt')
   assert.equal(sanitizeFilename('...'), 'file')
   assert.equal(sanitizeFilename('', 'fallback.bin'), 'fallback.bin')
})

test('isAuthorizedOwner checks exact JID/LID matches and rejects spoofs', () => {
   const isValidPhone = (p: string): boolean => /^628\d{7,12}$/.test(p)
   const owners = ['6281234567890', '98765432109876', '']

   assert.equal(
      isAuthorizedOwner('6281234567890@s.whatsapp.net', undefined, owners, isValidPhone),
      true
   )
   assert.equal(
      isAuthorizedOwner('1111@s.whatsapp.net', '98765432109876@lid', owners, isValidPhone),
      true
   )
   assert.equal(
      isAuthorizedOwner('62812345678901@s.whatsapp.net', undefined, owners, isValidPhone),
      false
   )
   assert.equal(
      isAuthorizedOwner('fake6281234567890@s.whatsapp.net', undefined, owners, isValidPhone),
      false
   )
   assert.equal(isAuthorizedOwner(undefined, undefined, owners, isValidPhone), false)
})

test('truncateOutput preserves short strings and truncates long strings', () => {
   assert.equal(truncateOutput('short', 10), 'short')
   const truncated = truncateOutput('0123456789abcdef', 10)
   assert.ok(truncated.startsWith('0123456789'))
   assert.ok(truncated.includes('[truncated]'))
})
