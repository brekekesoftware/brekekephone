import Validator from 'validatorjs'
import en from 'validatorjs/src/lang/en'

/**
 * TODO: use a custom validator with our intl instead
 */
export const registerValidatorLabels = () => {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  Validator.useLang('en')

  Validator.setMessages('en', {
    ...en,
    required: 'This field is required',
  })

  Validator.register(
    'hostname',
    v => {
      if (typeof v !== 'string') {
        return false
      }
      return !(
        /[^\w-.]/.test(v) || // any special character except - . => invalid
        /^[-.]/.test(v) || // special character at the beginning => invalid
        /[-.]$/.test(v) || // special character at the end => invalid
        /\.{2,}/.test(v) || // two dots near to each other => invalid
        v.length > 255 || // too long => invalid
        false
      )
    },
    'Invalid host name',
  )

  Validator.register(
    'port',
    v => {
      if (typeof v !== 'string') {
        return false
      }
      return !(
        /\D/.test(v) || // non numeric character => invalid
        /^0/.test(v) || // starts with 0 => invalid
        parseInt(v) > 65535 || // greater than max => invalid
        false
      )
    },
    'Invalid port',
  )

  // host:port in one field (sign-in form)
  Validator.register(
    'server',
    v => {
      if (typeof v !== 'string') {
        return false
      }
      const m = /^([\w.-]+):(\d{1,5})$/.exec(v.trim())
      return (
        !!m &&
        !/^[-.]|[-.]$|\.{2,}/.test(m[1]) &&
        !/^0/.test(m[2]) &&
        parseInt(m[2]) <= 65535
      )
    },
    'Use server:port, for example pbx.example.com:8443',
  )
}
