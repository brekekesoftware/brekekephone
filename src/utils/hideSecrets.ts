// users send the debug log to other people: hide sign-in secrets, keep names, times, results and errors
// names of string values which are secrets, ex: device_token, x_auth, login_password_md5
const key =
  '(?:[\\w.]*(?:password|passwd|password_md5|passwordHash|token|credential|secret|sess_key|sipAuth)|device_id|device_id_voip|endpoint|_wn|x_auth|auth)'

// "name":"value"
const json = new RegExp(`("${key}"\\s*:\\s*")(?:\\\\.|[^"\\\\])+`, 'gi')
// \"name\":\"value\" (json inside a json string)
const nested = new RegExp(
  `(?<!\\\\)(\\\\+)("${key}\\1"\\s*:\\s*\\1")(?:(?!(?<!\\\\)\\1").)+`,
  'gi',
)
// ?name=value in a url
const query = new RegExp(
  `([?&](?:${key}|sess|Authorization)=)[^&\\s"'\\\\]+`,
  'gi',
)
// key=value in a java map: the log of an fcm push
// true, false and "no value" stay
const javaMap = new RegExp(
  `([{ ]${key}=)(?!(?:true|false|undefined|null)\\b)(?:btoken )?[^,}\\s]+`,
  'gi',
)
// the push token of an lpc message: "<token>$pn-gw@user"
const pnGw = /(?<![^\s"'\\=,{}])[^\s"'\\=,{}]+(?=\$pn-gw@)/g
// sip header
const header =
  /(Authorization:[ \t]*)(?:Digest (?:(?!\\[rn])[^\r\n])+|[^\r\n"'\\]+)/gi
// the sip token wherever it is
const btoken = /\b(btoken(?: |%20|\+))[^\s"'&\\,;]+/gi
// the 2-step code: "code" alone is also the number of an error
const mfaCode = /("code\\*"\s*:\s*\\*")[^"\\]+/g

export const hideSecrets = (msg: string) => {
  const m = msg
    .replace(json, '$1***')
    .replace(nested, '$1$2***')
    .replace(query, '$1***')
    .replace(javaMap, '$1***')
    .replace(header, '$1***')
    .replace(btoken, '$1***')
    .replace(pnGw, '***')
  return /mfa\/check|sess_key/.test(m) ? m.replace(mfaCode, '$1***') : m
}
