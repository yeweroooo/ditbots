import dns from 'node:dns'
import fs from 'node:fs'
import { NeoxrApi, Utils } from '@neoxr/zapo'

// Cloudflare IPv6 routes for api.siputzx.my.id stall in some containers; prefer IPv4 first.
dns.setDefaultResultOrder('ipv4first')

const pkg = JSON.parse(
   fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')
) as { version?: string }

const apiEndpoint = process.env.API_ENDPOINT || 'https://api.neoxr.my.id/api'
globalThis.Api = new NeoxrApi(apiEndpoint, process.env.API_KEY)

globalThis.header = `© ditbots v${pkg.version ?? '1.0.0'}`
globalThis.footer = `ʟɪɢʜᴛᴡᴇɪɢʜᴛ ᴡᴀʙᴏᴛ ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴢᴀᴘᴏᴊs`
globalThis.status = Object.freeze({
   invalid: Utils.Styles('Invalid url'),
   wrong: Utils.Styles('Wrong format.'),
   fail: Utils.Styles("Can't get metadata"),
   error: Utils.Styles('Error occurred'),
   errorF: Utils.Styles('Sorry this feature is in error.'),
   premium: Utils.Styles('This feature only for premium user.'),
   auth: Utils.Styles('You do not have permission to use this feature, ask the owner first.'),
   owner: Utils.Styles('This command only for owner.'),
   group: Utils.Styles('This command will only work in groups.'),
   botAdmin: Utils.Styles('This command will work when I become an admin.'),
   admin: Utils.Styles('This command only for group admin.'),
   private: Utils.Styles('Use this command in private chat.')
})
