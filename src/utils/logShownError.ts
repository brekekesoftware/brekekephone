let logging = false

// write an error that an alert or a toast already shows to the debug log:
// release builds raise an alert for each console.error, and that alert logs its
// error again, so without this one error made a new alert every 500 ms for ever
export const logShownError = (...args: unknown[]) => {
  logging = true
  try {
    console.error(...args)
  } finally {
    logging = false
  }
}

export const isLoggingShownError = () => logging
